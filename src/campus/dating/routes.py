from datetime import UTC, datetime
from typing import Annotated, Literal
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, Response
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import and_, case, delete, exists, or_, select, update
from sqlalchemy.dialects.postgresql import insert

from campus.auth.dependencies import owner_dependency
from campus.billing.service import consume, status
from campus.dating.service import (
    blocked,
    chat_access,
    conversation,
    eligible,
    pair_lock,
    people,
    person,
    require_ready,
)
from campus.models import (
    ChatMessage,
    ClubUse,
    Conversation,
    Profile,
    ProfilePhoto,
    Swipe,
    User,
    UserBlock,
)
from campus.verification.storage import LocalDocumentStore


class SwipeInput(BaseModel):
    kind: Literal["pass", "like", "superlike"]


class UndoInput(BaseModel):
    request_id: UUID


class MessageInput(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True, extra="forbid")
    text: str = Field(min_length=1, max_length=2000)
    client_id: UUID


def build_dating_router(engine, settings, current_user):
    router = APIRouter()

    owner = owner_dependency(engine, current_user)

    @router.get("/discovery")
    def feed(actor: Annotated[UUID, Depends(owner)], after: UUID | None = None):
        with engine.connect() as conn:
            require_ready(conn, actor)
            query = select(Profile.user_id).where(
                eligible(),
                Profile.user_id != actor,
                ~blocked(actor, Profile.user_id),
                ~exists(
                    select(Swipe.actor_id).where(
                        Swipe.actor_id == actor, Swipe.target_id == Profile.user_id
                    )
                ),
                ~exists(
                    select(Conversation.id).where(
                        or_(
                            and_(
                                Conversation.low_id == actor,
                                Conversation.high_id == Profile.user_id,
                            ),
                            and_(
                                Conversation.high_id == actor,
                                Conversation.low_id == Profile.user_id,
                            ),
                        )
                    )
                ),
            )
            if after:
                query = query.where(Profile.user_id > after)
            ids = conn.execute(query.order_by(Profile.user_id).limit(21)).scalars().all()
            last_kind = conn.execute(
                select(Swipe.kind)
                .where(Swipe.actor_id == actor)
                .order_by(Swipe.created_at.desc(), Swipe.target_id.desc())
                .limit(1)
            ).scalar_one_or_none()
            cards = people(conn, ids[:20])
            return {
                "can_undo": last_kind == "pass",
                "profiles": [cards[uid] for uid in ids[:20]],
                "next_cursor": str(ids[19]) if len(ids) > 20 else None,
            }

    @router.get("/people/{target}/photos/{photo_id}")
    def public_photo(target: UUID, photo_id: UUID, actor: Annotated[UUID, Depends(owner)]):
        with engine.begin() as conn:
            pair_lock(conn, actor, target)
            found = conn.execute(
                select(ProfilePhoto.id).where(
                    ProfilePhoto.id == photo_id, ProfilePhoto.user_id == target
                )
            ).scalar_one_or_none()
            path = LocalDocumentStore(settings.profile_photo_directory).path(str(photo_id))
            if not found or not path.is_file():
                raise HTTPException(404, "Photo unavailable")
            return Response(
                path.read_bytes(), media_type="image/jpeg", headers={"Cache-Control": "no-store"}
            )

    @router.post("/people/{target}/swipe")
    def swipe(target: UUID, value: SwipeInput, actor: Annotated[UUID, Depends(owner)]):
        with engine.begin() as conn:
            pair_lock(conn, actor, target)
            prior = conn.execute(
                select(Swipe.kind).where(Swipe.actor_id == actor, Swipe.target_id == target)
            ).scalar_one_or_none()
            if value.kind == "superlike" and prior != "superlike":
                consume(conn, actor, "superlike")
            if prior == "pass" and value.kind != "pass":
                conn.execute(
                    update(Swipe)
                    .where(Swipe.actor_id == actor, Swipe.target_id == target)
                    .values(kind=value.kind, created_at=datetime.now(UTC))
                )
            elif prior and prior != value.kind:
                raise HTTPException(409, "Already reacted; undo your last pass first")
            conn.execute(
                insert(Swipe)
                .values(actor_id=actor, target_id=target, kind=value.kind)
                .on_conflict_do_nothing()
            )
            mutual = (
                value.kind != "pass"
                and conn.execute(
                    select(Swipe.kind).where(
                        Swipe.actor_id == target,
                        Swipe.target_id == actor,
                        Swipe.kind.in_(["like", "superlike"]),
                    )
                ).scalar_one_or_none()
                is not None
            )
            cid = conversation(conn, actor, target, matched=True) if mutual else None
            return {"matched": mutual, "conversation_id": str(cid) if cid else None}

    @router.post("/swipes/undo")
    def undo(value: UndoInput, actor: Annotated[UUID, Depends(owner)]):
        with engine.begin() as conn:
            conn.execute(select(User.id).where(User.id == actor).with_for_update()).one()
            require_ready(conn, actor)
            previous = conn.execute(
                select(ClubUse.target_id).where(
                    ClubUse.user_id == actor, ClubUse.request_id == value.request_id
                )
            ).scalar_one_or_none()
            if previous:
                require_ready(conn, previous)
                if conn.execute(select(blocked(actor, previous))).scalar_one():
                    raise HTTPException(404, "Profile unavailable")
                return person(conn, previous)
            latest = (
                conn.execute(
                    select(Swipe.__table__)
                    .where(Swipe.actor_id == actor)
                    .order_by(Swipe.created_at.desc(), Swipe.target_id.desc())
                    .limit(1)
                )
                .mappings()
                .first()
            )
            if not latest or latest["kind"] != "pass":
                raise HTTPException(409, "Only the latest pass can be undone")
            target = latest["target_id"]
            require_ready(conn, target)
            if conn.execute(select(blocked(actor, target))).scalar_one():
                raise HTTPException(404, "Profile unavailable")
            consume(conn, actor, "rewind")
            conn.execute(
                insert(ClubUse).values(user_id=actor, request_id=value.request_id, target_id=target)
            )
            conn.execute(delete(Swipe).where(Swipe.actor_id == actor, Swipe.target_id == target))
            return person(conn, target)

    @router.get("/likes")
    def likes(
        actor: Annotated[UUID, Depends(owner)],
        direction: Literal["incoming", "outgoing"] = "incoming",
        after: UUID | None = None,
    ):
        with engine.connect() as conn:
            require_ready(conn, actor)
            if not status(conn, actor)["active"]:
                return {"locked": True, "items": [], "next_cursor": None}
            target_col = Swipe.actor_id if direction == "incoming" else Swipe.target_id
            owner_col = Swipe.target_id if direction == "incoming" else Swipe.actor_id
            query = (
                select(target_col, Swipe.kind)
                .join(Profile, Profile.user_id == target_col)
                .where(
                    owner_col == actor,
                    Swipe.kind.in_(["like", "superlike"]),
                    eligible(),
                    ~blocked(actor, target_col),
                )
            )
            if direction == "incoming":
                query = query.where(
                    ~exists(
                        select(Conversation.id).where(
                            Conversation.accepted.is_(True),
                            or_(
                                and_(
                                    Conversation.low_id == actor, Conversation.high_id == target_col
                                ),
                                and_(
                                    Conversation.high_id == actor, Conversation.low_id == target_col
                                ),
                            ),
                        )
                    )
                )
            if after:
                query = query.where(target_col > after)
            rows = conn.execute(query.order_by(target_col).limit(21)).all()
            cards = people(conn, [row[0] for row in rows[:20]])
            return {
                "items": [{"person": cards[row[0]], "kind": row[1]} for row in rows[:20]],
                "next_cursor": str(rows[19][0]) if len(rows) > 20 else None,
            }

    def add_message(conn, cid, actor, value):
        prior = (
            conn.execute(
                select(ChatMessage.__table__).where(
                    ChatMessage.conversation_id == cid,
                    ChatMessage.sender_id == actor,
                    ChatMessage.client_id == value.client_id,
                )
            )
            .mappings()
            .first()
        )
        if prior:
            if prior["text"] != value.text:
                raise HTTPException(409, "Message retry must keep the same text")
            return {"id": prior["id"]}
        mid = conn.execute(
            insert(ChatMessage)
            .values(
                conversation_id=cid, sender_id=actor, text=value.text, client_id=value.client_id
            )
            .returning(ChatMessage.id)
        ).scalar_one()
        return {"id": mid}

    @router.post("/people/{target}/chat")
    def instant_chat(target: UUID, value: MessageInput, actor: Annotated[UUID, Depends(owner)]):
        with engine.begin() as conn:
            pair_lock(conn, actor, target)
            cid = conversation(conn, actor, target)
            row, _ = chat_access(conn, cid, actor)
            has_message = conn.execute(
                select(ChatMessage.id).where(ChatMessage.conversation_id == cid).limit(1)
            ).scalar_one_or_none()
            retry = conn.execute(
                select(ChatMessage.id).where(
                    ChatMessage.conversation_id == cid,
                    ChatMessage.sender_id == actor,
                    ChatMessage.client_id == value.client_id,
                )
            ).scalar_one_or_none()
            if not row["accepted"] and (
                row["requester_id"] != actor or (has_message and not retry)
            ):
                raise HTTPException(409, "Wait for the recipient to accept")
            if not row["accepted"] and not has_message:
                consume(conn, actor, "instant")
            add_message(conn, cid, actor, value)
            return {"conversation_id": str(cid)}

    @router.get("/chats")
    def chats(actor: Annotated[UUID, Depends(owner)], after: UUID | None = None):
        with engine.connect() as conn:
            require_ready(conn, actor)
            last_message = (
                select(ChatMessage.text)
                .where(ChatMessage.conversation_id == Conversation.id)
                .order_by(ChatMessage.id.desc())
                .limit(1)
                .correlate(Conversation)
                .scalar_subquery()
            )
            query = select(Conversation.__table__, last_message.label("last_message")).where(
                or_(Conversation.low_id == actor, Conversation.high_id == actor)
            )
            if after:
                query = query.where(Conversation.id > after)
            # Filter eligibility before pagination so hidden profiles cannot stall a page.
            other_id = case(
                (Conversation.low_id == actor, Conversation.high_id), else_=Conversation.low_id
            )
            query = query.join(Profile, Profile.user_id == other_id).where(
                eligible(), ~blocked(actor, other_id)
            )
            rows = conn.execute(query.order_by(Conversation.id).limit(21)).mappings().all()
            cards = people(
                conn,
                [row["high_id"] if row["low_id"] == actor else row["low_id"] for row in rows[:20]],
            )
            result = []
            for row in rows[:20]:
                other = row["high_id"] if row["low_id"] == actor else row["low_id"]
                result.append(
                    {
                        "id": str(row["id"]),
                        "person": cards[other],
                        "accepted": row["accepted"],
                        "incoming": row["requester_id"] != actor,
                        "last_message": row["last_message"],
                    }
                )
            return {"items": result, "next_cursor": str(rows[19]["id"]) if len(rows) > 20 else None}

    @router.get("/chats/{cid}/messages")
    def messages(
        cid: UUID,
        actor: Annotated[UUID, Depends(owner)],
        before: int | None = Query(None, ge=1),
        after: int | None = Query(None, ge=0),
    ):
        with engine.connect() as conn:
            row, _ = chat_access(conn, cid, actor)
            query = select(ChatMessage.__table__).where(ChatMessage.conversation_id == cid)
            if before:
                query = query.where(ChatMessage.id < before)
            if after is not None:
                query = query.where(ChatMessage.id > after)
            rows = (
                conn.execute(
                    query.order_by(
                        ChatMessage.id.asc() if after is not None else ChatMessage.id.desc()
                    ).limit(51)
                )
                .mappings()
                .all()
            )
            selected = rows[:50] if after is not None else list(reversed(rows[:50]))
            return {
                "items": [
                    {
                        "id": r["id"],
                        "text": r["text"],
                        "mine": r["sender_id"] == actor,
                        "created_at": r["created_at"].isoformat(),
                    }
                    for r in selected
                ],
                "has_more": len(rows) > 50,
                "accepted": row["accepted"],
                "incoming": row["requester_id"] != actor,
            }

    @router.post("/chats/{cid}/messages", status_code=201)
    def send(cid: UUID, value: MessageInput, actor: Annotated[UUID, Depends(owner)]):
        with engine.begin() as conn:
            row, _ = chat_access(conn, cid, actor, lock=True)
            if not row["accepted"]:
                raise HTTPException(409, "Accept the request first")
            return add_message(conn, cid, actor, value)

    @router.post("/chats/{cid}/accept", status_code=204)
    def accept(cid: UUID, actor: Annotated[UUID, Depends(owner)]):
        with engine.begin() as conn:
            row, _ = chat_access(conn, cid, actor, lock=True)
            if not row["accepted"] and row["requester_id"] == actor:
                raise HTTPException(403, "Recipient must accept")
            conn.execute(update(Conversation).where(Conversation.id == cid).values(accepted=True))

    @router.post("/people/{target}/block", status_code=204)
    def block(target: UUID, actor: Annotated[UUID, Depends(owner)]):
        with engine.begin() as conn:
            if actor == target:
                raise HTTPException(422, "Choose another person")
            found = (
                conn.execute(
                    select(User.id)
                    .where(User.id.in_([actor, target]))
                    .order_by(User.id)
                    .with_for_update()
                )
                .scalars()
                .all()
            )
            if len(found) != 2:
                raise HTTPException(404, "Profile unavailable")
            require_ready(conn, actor)
            conn.execute(
                insert(UserBlock).values(actor_id=actor, target_id=target).on_conflict_do_nothing()
            )

    return router
