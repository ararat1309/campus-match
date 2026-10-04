from typing import Annotated, Literal
from uuid import UUID

from fastapi import APIRouter, Depends, Header, HTTPException, Request
from sqlalchemy import select
from starlette.concurrency import run_in_threadpool

from campus.models import User
from campus.verification.service import invalidate, purge_user_documents, status_for, submit
from campus.verification.storage import MAX_BYTES


def build_verification_router(engine, settings, current_user):
    router = APIRouter()

    def owner(authorization: str | None = Header(default=None)):
        with engine.connect() as connection:
            return current_user(connection, authorization)[0]

    @router.get("/verification")
    def get_status(user_id: Annotated[UUID, Depends(owner)]):
        with engine.connect() as connection:
            return status_for(connection, user_id)

    @router.post("/verification", status_code=201)
    async def upload(
        request: Request,
        kind: Literal["student_card", "campus_pass", "registry"],
        user_id: Annotated[UUID, Depends(owner)],
    ):
        if settings.environment not in {"development", "test"}:
            raise HTTPException(503, "Document storage not configured for deployment")
        body = bytearray()
        async for chunk in request.stream():
            if len(body) + len(chunk) > MAX_BYTES:
                raise HTTPException(413, "Document exceeds 5 MB")
            body.extend(chunk)
        return await run_in_threadpool(submit, engine, settings, user_id, kind, bytes(body))

    @router.delete("/verification", status_code=204)
    def withdraw(user_id: Annotated[UUID, Depends(owner)]):
        with engine.begin() as connection:
            connection.execute(select(User.id).where(User.id == user_id).with_for_update()).one()
            invalidate(connection, user_id, "Заявка отозвана. Можно отправить новый документ.")
            purge_user_documents(connection, settings, user_id)

    @router.get("/discovery")
    def discovery(user_id: Annotated[UUID, Depends(owner)]):
        with engine.connect() as connection:
            if not status_for(connection, user_id)["access_granted"]:
                raise HTTPException(403, "Student verification required")
        # No fabricated people: discovery will ship as a separate feature.
        return {"available": False, "profiles": [], "message": "Знакомства скоро откроются"}

    return router
