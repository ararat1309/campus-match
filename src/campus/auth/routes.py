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

from campus.auth.dependencies import current_user
from campus.auth.telegram import InvalidTelegramData, validate_init_data
from campus.billing.routes import build_billing_router
from campus.dating.routes import build_dating_router
from campus.models import AuthExchange, AuthSession, User
from campus.profiles.photos import build_photo_router
from campus.profiles.routes import build_profile_router
from campus.verification.routes import build_verification_router


class Credentials(BaseModel):
    init_data: str = Field(min_length=1, max_length=16384)


def build_router(engine, settings):
    router = APIRouter(prefix="/api/v1")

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

    router.include_router(build_profile_router(engine, settings))
    router.include_router(build_billing_router(engine, settings, current_user))
    router.include_router(build_dating_router(engine, settings, current_user))
    router.include_router(build_photo_router(engine, settings, current_user))
    router.include_router(build_verification_router(engine, settings, current_user))
    return router
