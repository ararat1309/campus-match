from datetime import UTC, datetime, timedelta
from uuid import uuid4

from fastapi import HTTPException
from sqlalchemy import and_, delete, exists, or_, select, update
from sqlalchemy.dialects.postgresql import insert

from campus.models import (
    ChatMessage,
    Conversation,
    Profile,
    ProfilePhoto,
    Swipe,
    User,
    UserBlock,
    VerificationRequest,
)
from campus.profiles.schemas import age_on


def eligible():
    latest = (
        select(VerificationRequest.id)
        .where(VerificationRequest.user_id == Profile.user_id)
        .order_by(VerificationRequest.created_at.desc(), VerificationRequest.id.desc())
        .limit(1)
        .correlate(Profile)
        .scalar_subquery()
    )
    approved = exists(
        select(VerificationRequest.id).where(
            VerificationRequest.id == latest,
            VerificationRequest.status == "approved",
            VerificationRequest.reviewed_at > datetime.now(UTC) - timedelta(days=180),
        )
    )
    return and_(
        Profile.completed_at.is_not(None),
        approved,
        exists(select(ProfilePhoto.id).where(ProfilePhoto.user_id == Profile.user_id)),
    )


def blocked(a, b):
    return exists(
        select(UserBlock.actor_id).where(
            or_(
                and_(UserBlock.actor_id == a, UserBlock.target_id == b),
                and_(UserBlock.actor_id == b, UserBlock.target_id == a),
            )
        )
    )


def require_ready(conn, user_id):
    if (
        conn.execute(
            select(Profile.user_id).where(Profile.user_id == user_id, eligible())
        ).scalar_one_or_none()
        is None
    ):
        raise HTTPException(403, "Complete and verify your profile first")


def pair_lock(conn, actor, target):
    if actor == target:
        raise HTTPException(422, "Choose another person")
    # A fixed ordering serializes reciprocal likes without deadlocks.
    ids = sorted([actor, target])
    found = (
        conn.execute(select(User.id).where(User.id.in_(ids)).order_by(User.id).with_for_update())
        .scalars()
        .all()
    )
    if len(found) != 2:
        raise HTTPException(404, "Profile unavailable")
    require_ready(conn, actor)
    require_ready(conn, target)
    if conn.execute(select(blocked(actor, target))).scalar_one():
        raise HTTPException(404, "Profile unavailable")
    return ids


def person(conn, user_id):
    from campus.billing.service import status

    club = status(conn, user_id)
    p = conn.execute(select(Profile.__table__).where(Profile.user_id == user_id)).mappings().one()
    photos = (
        conn.execute(
            select(ProfilePhoto.id)
            .where(ProfilePhoto.user_id == user_id)
            .order_by(ProfilePhoto.position, ProfilePhoto.id)
        )
        .scalars()
        .all()
    )
    return {
        "club": club["style"] if club["active"] else None,
        "id": str(user_id),
        "display_name": p["display_name"],
        "age": age_on(p["birth_date"], datetime.now(UTC).date()) if p["birth_date"] else p["age"],
        "university_name": p["university_name"],
        "study_level": p["study_level"],
        "course": p["course"],
        "bio": p["bio"],
        "intent": p["intent"],
        "details": p["details"],
        "photos": [str(pid) for pid in photos],
    }


def conversation(conn, actor, target, matched=False):
    low, high = sorted([actor, target])
    existing = (
        conn.execute(
            select(Conversation.__table__).where(
                Conversation.low_id == low, Conversation.high_id == high
            )
        )
        .mappings()
        .first()
    )
    if existing:
        if matched and not existing["accepted"]:
            conn.execute(
                update(Conversation).where(Conversation.id == existing["id"]).values(accepted=True)
            )
        return existing["id"]
    cid = uuid4()
    conn.execute(
        insert(Conversation).values(
            id=cid,
            low_id=low,
            high_id=high,
            requester_id=None if matched else actor,
            accepted=matched,
        )
    )
    return cid


def chat_access(conn, cid, actor, lock=False):
    row = (
        conn.execute(
            select(Conversation.__table__).where(
                Conversation.id == cid,
                or_(Conversation.low_id == actor, Conversation.high_id == actor),
            )
        )
        .mappings()
        .first()
    )
    if not row:
        raise HTTPException(404, "Chat unavailable")
    other = row["high_id"] if actor == row["low_id"] else row["low_id"]
    if lock:
        pair_lock(conn, actor, other)
        row = (
            conn.execute(select(Conversation.__table__).where(Conversation.id == cid))
            .mappings()
            .first()
        )
        if not row:
            raise HTTPException(404, "Chat unavailable")
    else:
        require_ready(conn, actor)
        require_ready(conn, other)
        if conn.execute(select(blocked(actor, other))).scalar_one():
            raise HTTPException(404, "Chat unavailable")
    return row, other


def purge_dating(conn, user_id):
    chats = select(Conversation.id).where(
        or_(Conversation.low_id == user_id, Conversation.high_id == user_id)
    )
    conn.execute(delete(ChatMessage).where(ChatMessage.conversation_id.in_(chats)))
    conn.execute(
        delete(Conversation).where(
            or_(Conversation.low_id == user_id, Conversation.high_id == user_id)
        )
    )
    conn.execute(delete(Swipe).where(or_(Swipe.actor_id == user_id, Swipe.target_id == user_id)))
    # Blocks survive profile recreation so deleting a profile cannot bypass a block.
