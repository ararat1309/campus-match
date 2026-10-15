from typing import Annotated, Literal
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Request
from sqlalchemy import select
from starlette.concurrency import run_in_threadpool

from campus.auth.dependencies import owner_dependency
from campus.models import User
from campus.verification.service import (
    delete_document_files,
    invalidate,
    purge_user_documents,
    status_for,
    submit,
)
from campus.verification.storage import MAX_BYTES


def build_verification_router(engine, settings, current_user):
    router = APIRouter()

    owner = owner_dependency(engine, current_user)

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
            keys = purge_user_documents(connection, user_id)
        delete_document_files(settings, keys)

    return router
