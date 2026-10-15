"""Student status is granted by a reviewer, never by an uploaded file alone."""

import logging
import uuid
from datetime import UTC, datetime

from fastapi import HTTPException
from sqlalchemy import select, update

from campus.models import Profile, User, VerificationRequest
from campus.verification.policy import APPROVAL_TTL, PENDING_TTL
from campus.verification.storage import LocalDocumentStore, sanitize_image


def latest(connection, user_id):
    return (
        connection.execute(
            select(VerificationRequest.__table__)
            .where(VerificationRequest.user_id == user_id)
            .order_by(VerificationRequest.created_at.desc(), VerificationRequest.id.desc())
            .limit(1)
        )
        .mappings()
        .first()
    )


def status_for(connection, user_id):
    row = latest(connection, user_id)
    if not row:
        return {"status": "not_submitted", "reason": "", "access_granted": False}
    status = row["status"]
    if status == "pending" and row["created_at"] < datetime.now(UTC) - PENDING_TTL:
        status = "expired"
    if status == "approved" and row["reviewed_at"] < datetime.now(UTC) - APPROVAL_TTL:
        status = "expired"
    return {"status": status, "reason": row["reason"], "access_granted": status == "approved"}


def invalidate(connection, user_id, reason="Данные анкеты изменились. Подтверди вуз заново."):
    # DB transaction closes access immediately; cleanup removes remaining files.
    connection.execute(
        update(VerificationRequest)
        .where(
            VerificationRequest.user_id == user_id,
            VerificationRequest.status.in_(["pending", "approved", "rejected"]),
        )
        .values(status="revoked", reason=reason)
    )


def submit(engine, settings, user_id, kind, raw):
    if settings.environment not in {"development", "test"}:
        raise HTTPException(503, "Document storage not configured for deployment")
    try:
        image = sanitize_image(raw)
    except ValueError:
        raise HTTPException(422, "Use a readable JPEG, PNG or WebP image up to 5 MB") from None
    key = str(uuid.uuid4())
    store = LocalDocumentStore(settings.verification_directory)
    try:
        with engine.begin() as connection:
            connection.execute(select(User.id).where(User.id == user_id).with_for_update()).one()
            profile = (
                connection.execute(select(Profile.__table__).where(Profile.user_id == user_id))
                .mappings()
                .first()
            )
            if not profile or not profile["study_level"]:
                raise HTTPException(409, "Complete your university and study level first")
            if status_for(connection, user_id)["status"] in {"pending", "approved"}:
                raise HTTPException(409, "A verification request already exists")
            store.put(key, image)
            connection.execute(
                VerificationRequest.__table__.insert().values(
                    id=uuid.UUID(key),
                    user_id=user_id,
                    display_name=profile["display_name"],
                    university_name=profile["university_name"],
                    kind=kind,
                    status="pending",
                    document_key=key,
                )
            )
    except Exception:
        store.delete(key)
        raise
    return {"status": "pending", "reason": "", "access_granted": False}


def review(engine, settings, request_id, decision, reviewer, reason=""):
    if settings.environment not in {"development", "test"}:
        raise ValueError("Local reviewer is for development only")
    if decision not in {"approved", "rejected"} or not reviewer.strip():
        raise ValueError("Reviewer and valid decision required")
    if decision == "rejected" and not reason.strip():
        raise ValueError("Explain what the student needs to correct")
    if len(reason) > 250 or len(reviewer) > 100:
        raise ValueError("Review text too long")
    with engine.begin() as connection:
        user_id = connection.execute(
            select(VerificationRequest.user_id).where(VerificationRequest.id == request_id)
        ).scalar_one()
        connection.execute(select(User.id).where(User.id == user_id).with_for_update()).one()
        row = latest(connection, user_id)
        if row["id"] != request_id or status_for(connection, user_id)["status"] != "pending":
            raise ValueError("Request no longer pending")
        connection.execute(
            update(VerificationRequest)
            .where(VerificationRequest.id == request_id)
            .values(
                status=decision,
                reviewer=reviewer.strip(),
                reason=reason.strip(),
                reviewed_at=datetime.now(UTC),
            )
        )
    # Access is committed before removal; cleanup retries on filesystem errors.
    LocalDocumentStore(settings.verification_directory).delete(row["document_key"])
    with engine.begin() as connection:
        connection.execute(
            update(VerificationRequest)
            .where(VerificationRequest.id == request_id)
            .values(document_key=None)
        )


def cleanup(engine, settings):
    store = LocalDocumentStore(settings.verification_directory)
    cutoff = datetime.now(UTC) - PENDING_TTL
    with engine.begin() as connection:
        connection.execute(
            update(VerificationRequest)
            .where(VerificationRequest.status == "pending", VerificationRequest.created_at < cutoff)
            .values(status="expired")
        )
        rows = connection.execute(
            select(VerificationRequest.id, VerificationRequest.document_key).where(
                VerificationRequest.status != "pending",
                VerificationRequest.document_key.is_not(None),
            )
        ).all()
        for request_id, key in rows:
            store.delete(key)
            connection.execute(
                update(VerificationRequest)
                .where(VerificationRequest.id == request_id)
                .values(document_key=None)
            )

    # A crash between file creation and DB commit can leave an unreferenced file.
    with engine.connect() as connection:
        referenced = set(
            connection.execute(
                select(VerificationRequest.document_key).where(
                    VerificationRequest.document_key.is_not(None)
                )
            ).scalars()
        )
    for path in store.directory.glob("*.jpg"):
        try:
            key = str(uuid.UUID(path.stem))
        except ValueError:
            continue
        if key not in referenced and path.stat().st_mtime < cutoff.timestamp():
            store.delete(key)


def purge_user_documents(connection, user_id):
    rows = connection.execute(
        select(VerificationRequest.id, VerificationRequest.document_key).where(
            VerificationRequest.user_id == user_id,
            VerificationRequest.status != "pending",
            VerificationRequest.document_key.is_not(None),
        )
    ).all()
    for request_id, _ in rows:
        connection.execute(
            update(VerificationRequest)
            .where(VerificationRequest.id == request_id)
            .values(document_key=None)
        )
    return [key for _, key in rows]


def delete_document_files(settings, keys):
    store = LocalDocumentStore(settings.verification_directory)
    for key in keys:
        try:
            store.delete(key)
        except OSError:
            logging.getLogger(__name__).warning("Document file cleanup deferred")
