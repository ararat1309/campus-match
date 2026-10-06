import hashlib
import secrets
import uuid
from datetime import UTC, datetime, timedelta
from urllib.parse import parse_qsl

from fastapi import APIRouter, Header, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import delete, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.exc import SQLAlchemyError

from campus.auth.telegram import InvalidTelegramData, validate_init_data
from campus.billing.routes import build_billing_router
from campus.dating.routes import build_dating_router
from campus.dating.service import purge_dating
from campus.models import AuthExchange, AuthSession, Profile, User, VerificationRequest
from campus.profiles.photos import build_photo_router, purge_photos
from campus.profiles.schemas import ProfileInput, ProfileOutput
from campus.verification.routes import build_verification_router
from campus.verification.service import invalidate, purge_user_documents, status_for


class Credentials(BaseModel):
    init_data: str = Field(min_length=1, max_length=16384)


def build_router(engine, settings):
    router = APIRouter(prefix="/api/v1")

    def current_user(connection, authorization):
        if not authorization or not authorization.startswith("Bearer "):
            raise HTTPException(401, "Session required")
        token = authorization[7:]
        if not 32 <= len(token) <= 128:
            raise HTTPException(401, "Invalid session")
        digest = hashlib.sha256(token.encode()).hexdigest()
        user_id = connection.execute(
            select(AuthSession.user_id).where(
                AuthSession.token_hash == digest, AuthSession.expires_at > datetime.now(UTC)
            )
        ).scalar_one_or_none()
        if user_id is None:
            raise HTTPException(401, "Session expired; reopen the Mini App")
        return user_id, digest

    @router.post("/auth/telegram/session")
    def exchange(credentials: Credentials):
        token = settings.telegram_bot_token.get_secret_value()
        if not token:
            raise HTTPException(503, "Telegram authentication is not configured")
        try:
            identity = validate_init_data(
                credentials.init_data, token, settings.auth_max_age_seconds
            )
        except InvalidTelegramData:
            raise HTTPException(401, "Invalid or expired Telegram credentials") from None
        # Canonical signed hash: parameter reordering cannot bypass replay protection.
        fields = dict(parse_qsl(credentials.init_data))
        now = datetime.now(UTC)
        session_token = secrets.token_urlsafe(32)
        expires = now + timedelta(hours=1)
        try:
            with engine.begin() as connection:
                claimed = connection.execute(
                    insert(AuthExchange)
                    .values(
                        signature=fields["hash"],
                        expires_at=datetime.fromtimestamp(int(fields["auth_date"]), UTC)
                        + timedelta(seconds=settings.auth_max_age_seconds + 31),
                    )
                    .on_conflict_do_nothing()
                    .returning(AuthExchange.signature)
                ).scalar_one_or_none()
                if claimed is None:
                    raise HTTPException(
                        409, "Telegram credentials already exchanged; reopen the app"
                    )
                connection.execute(
                    insert(User)
                    .values(id=uuid.uuid4(), telegram_id=identity.id)
                    .on_conflict_do_nothing(index_elements=[User.telegram_id])
                )
                user_id = connection.execute(
                    select(User.id).where(User.telegram_id == identity.id)
                ).scalar_one()
                connection.execute(
                    insert(AuthSession).values(
                        token_hash=hashlib.sha256(session_token.encode()).hexdigest(),
                        user_id=user_id,
                        expires_at=expires,
                    )
                )
        except SQLAlchemyError:
            raise HTTPException(503, "Authentication temporarily unavailable") from None
        return {
            "access_token": session_token,
            "token_type": "bearer",
            "expires_in": 3600,
            "first_name": identity.first_name,
        }

    @router.delete("/auth/session", status_code=204)
    def logout(authorization: str | None = Header(default=None)):
        with engine.begin() as connection:
            _, digest = current_user(connection, authorization)
            connection.execute(delete(AuthSession).where(AuthSession.token_hash == digest))

    @router.get("/profile", response_model=ProfileOutput | None)
    def get_profile(authorization: str | None = Header(default=None)):
        with engine.connect() as connection:
            user_id, _ = current_user(connection, authorization)
            row = (
                connection.execute(select(Profile.__table__).where(Profile.user_id == user_id))
                .mappings()
                .one_or_none()
            )
            if row is None:
                return None
            return {
                **{key: row[key] for key in ProfileInput.model_fields},
                "university_verified": status_for(connection, user_id)["access_granted"],
                "registration_complete": row["completed_at"] is not None,
                "visibility": "students"
                if row["completed_at"] is not None
                and status_for(connection, user_id)["access_granted"]
                else "private_draft",
            }

    @router.put("/profile", response_model=ProfileOutput)
    def save_profile(profile: ProfileInput, authorization: str | None = Header(default=None)):
        with engine.begin() as connection:
            user_id, _ = current_user(connection, authorization)
            connection.execute(select(User.id).where(User.id == user_id).with_for_update()).one()
            old = (
                connection.execute(select(Profile.__table__).where(Profile.user_id == user_id))
                .mappings()
                .first()
            )
            if old and old["completed_at"] is not None and profile.study_level is None:
                raise HTTPException(422, "Study level required")
            values = profile.model_dump()
            if old and any(old[key] != values[key] for key in ("display_name", "university_name")):
                invalidate(connection, user_id)
                purge_user_documents(connection, settings, user_id)
            connection.execute(
                insert(Profile)
                .values(user_id=user_id, **values)
                .on_conflict_do_update(
                    index_elements=[Profile.user_id],
                    set_={**values, "updated_at": datetime.now(UTC)},
                )
            )
            verified = status_for(connection, user_id)["access_granted"]
        complete = bool(old and old["completed_at"])
        return {
            **profile.model_dump(),
            "university_verified": verified,
            "registration_complete": complete,
            "visibility": "students" if complete and verified else "private_draft",
        }

    @router.delete("/profile", status_code=204)
    def delete_profile(authorization: str | None = Header(default=None)):
        with engine.begin() as connection:
            user_id, _ = current_user(connection, authorization)
            connection.execute(select(User.id).where(User.id == user_id).with_for_update()).one()
            invalidate(connection, user_id)
            purge_user_documents(connection, settings, user_id)
            connection.execute(
                delete(VerificationRequest).where(VerificationRequest.user_id == user_id)
            )
            purge_dating(connection, user_id)
            purge_photos(connection, settings, user_id)
            connection.execute(delete(Profile).where(Profile.user_id == user_id))

    router.include_router(build_billing_router(engine, settings, current_user))
    router.include_router(build_dating_router(engine, settings, current_user))
    router.include_router(build_photo_router(engine, settings, current_user))
    router.include_router(build_verification_router(engine, settings, current_user))
    return router
