import hashlib
from datetime import UTC, datetime

from fastapi import Header, HTTPException
from sqlalchemy import select

from campus.models import AuthSession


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


def owner_dependency(engine, current_user=current_user):
    def owner(authorization: str | None = Header(default=None)):
        with engine.connect() as conn:
            return current_user(conn, authorization)[0]

    return owner
