"""Authenticated local photo storage for development; no public file URLs."""

from datetime import UTC, datetime
from typing import Annotated
from uuid import UUID, uuid4

from fastapi import APIRouter, Depends, Header, HTTPException, Request, Response
from pydantic import BaseModel, Field
from sqlalchemy import delete, func, insert, select, update
from starlette.concurrency import run_in_threadpool

from campus.models import Profile, ProfilePhoto, User
from campus.verification.service import status_for
from campus.verification.storage import MAX_BYTES, LocalDocumentStore, sanitize_image


class PhotoOrder(BaseModel):
    ids: list[UUID] = Field(min_length=1, max_length=6)


def photo_count(conn, user_id):
    return conn.execute(
        select(func.count()).select_from(ProfilePhoto).where(ProfilePhoto.user_id == user_id)
    ).scalar_one()


def purge_photos(conn, settings, user_id):
    store = LocalDocumentStore(settings.profile_photo_directory)
    for photo_id in conn.execute(
        select(ProfilePhoto.id).where(ProfilePhoto.user_id == user_id)
    ).scalars():
        store.delete(str(photo_id))
    conn.execute(delete(ProfilePhoto).where(ProfilePhoto.user_id == user_id))


def build_photo_router(engine, settings, current_user):
    router = APIRouter()
    store = LocalDocumentStore(settings.profile_photo_directory)

    def owner(authorization: str | None = Header(default=None)):
        with engine.connect() as conn:
            return current_user(conn, authorization)[0]

    def lock(conn, user_id):
        conn.execute(select(User.id).where(User.id == user_id).with_for_update()).one()

    @router.get("/profile/photos")
    def listing(user_id: Annotated[UUID, Depends(owner)]):
        with engine.connect() as conn:
            return [
                {"id": str(row.id)}
                for row in conn.execute(
                    select(ProfilePhoto.id)
                    .where(ProfilePhoto.user_id == user_id)
                    .order_by(ProfilePhoto.position, ProfilePhoto.id)
                )
            ]

    def add_photo(user_id, raw):
        try:
            clean = sanitize_image(raw)
        except ValueError:
            raise HTTPException(422, "Invalid photo") from None
        photo_id = uuid4()
        try:
            with engine.begin() as conn:
                lock(conn, user_id)
                if not status_for(conn, user_id)["access_granted"]:
                    raise HTTPException(403, "Student verification required")
                if photo_count(conn, user_id) >= 6:
                    raise HTTPException(409, "Maximum six photos")
                position = (
                    conn.execute(
                        select(func.coalesce(func.max(ProfilePhoto.position), -1)).where(
                            ProfilePhoto.user_id == user_id
                        )
                    ).scalar_one()
                    + 1
                )
                store.put(str(photo_id), clean)
                conn.execute(
                    insert(ProfilePhoto).values(id=photo_id, user_id=user_id, position=position)
                )
        except Exception:
            store.delete(str(photo_id))
            raise
        return {"id": str(photo_id)}

    @router.post("/profile/photos", status_code=201)
    async def upload(request: Request, user_id: Annotated[UUID, Depends(owner)]):
        if settings.environment not in {"development", "test"}:
            raise HTTPException(503, "Photo storage not configured for deployment")
        body = bytearray()
        async for chunk in request.stream():
            if len(body) + len(chunk) > MAX_BYTES:
                raise HTTPException(413, "Photo exceeds 5 MB")
            body.extend(chunk)
        return await run_in_threadpool(add_photo, user_id, bytes(body))

    @router.get("/profile/photos/{photo_id}")
    def image(photo_id: UUID, user_id: Annotated[UUID, Depends(owner)]):
        with engine.connect() as conn:
            # Same lock as deletion prevents a read/delete file race.
            lock(conn, user_id)
            exists = conn.execute(
                select(ProfilePhoto.id).where(
                    ProfilePhoto.id == photo_id, ProfilePhoto.user_id == user_id
                )
            ).scalar_one_or_none()
            if exists is None or not store.path(str(photo_id)).is_file():
                raise HTTPException(404, "Photo not found")
            return Response(
                store.path(str(photo_id)).read_bytes(),
                media_type="image/jpeg",
                headers={"Cache-Control": "no-store", "X-Content-Type-Options": "nosniff"},
            )

    @router.delete("/profile/photos/{photo_id}", status_code=204)
    def remove(photo_id: UUID, user_id: Annotated[UUID, Depends(owner)]):
        with engine.begin() as conn:
            lock(conn, user_id)
            found = conn.execute(
                select(ProfilePhoto.id).where(
                    ProfilePhoto.id == photo_id, ProfilePhoto.user_id == user_id
                )
            ).scalar_one_or_none()
            if found is None:
                raise HTTPException(404, "Photo not found")
            conn.execute(delete(ProfilePhoto).where(ProfilePhoto.id == photo_id))
            if photo_count(conn, user_id) == 0:
                conn.execute(
                    update(Profile).where(Profile.user_id == user_id).values(completed_at=None)
                )
            store.delete(str(photo_id))

    @router.put("/profile/photos/order", status_code=204)
    def reorder(order: PhotoOrder, user_id: Annotated[UUID, Depends(owner)]):
        with engine.begin() as conn:
            lock(conn, user_id)
            own = set(
                conn.execute(
                    select(ProfilePhoto.id).where(ProfilePhoto.user_id == user_id)
                ).scalars()
            )
            if len(order.ids) != len(own) or set(order.ids) != own:
                raise HTTPException(422, "Order must contain exactly your photos")
            for position, photo_id in enumerate(order.ids):
                conn.execute(
                    update(ProfilePhoto)
                    .where(ProfilePhoto.id == photo_id)
                    .values(position=position)
                )

    @router.post("/profile/complete", status_code=204)
    def complete(user_id: Annotated[UUID, Depends(owner)]):
        with engine.begin() as conn:
            lock(conn, user_id)
            if not status_for(conn, user_id)["access_granted"]:
                raise HTTPException(403, "Student verification required")
            level = conn.execute(
                select(Profile.study_level).where(Profile.user_id == user_id)
            ).scalar_one_or_none()
            if level not in {"bachelor", "specialist", "master"}:
                raise HTTPException(422, "Study level required")
            if photo_count(conn, user_id) < 1:
                raise HTTPException(422, "At least one photo required")
            conn.execute(
                update(Profile)
                .where(Profile.user_id == user_id)
                .values(completed_at=datetime.now(UTC))
            )

    return router
