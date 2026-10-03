from contextlib import asynccontextmanager
from uuid import uuid4

from fastapi import FastAPI, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import text
from sqlalchemy.exc import SQLAlchemyError

from campus.auth.telegram import InvalidTelegramData, TelegramUser, validate_init_data
from campus.config import Settings
from campus.db import make_engine


class TelegramCredentials(BaseModel):
    init_data: str = Field(min_length=1, max_length=16384)


def create_app(settings: Settings | None = None) -> FastAPI:
    settings = settings or Settings()
    engine = make_engine(settings)

    @asynccontextmanager
    async def lifespan(app):
        if settings.environment in {"production", "staging"}:
            if not settings.telegram_bot_token.get_secret_value():
                raise RuntimeError("Telegram bot token is required")
        yield
        engine.dispose()

    app = FastAPI(
        title="Campus Match API",
        version="0.1.0",
        lifespan=lifespan,
        docs_url="/docs" if settings.environment == "development" else None,
        redoc_url=None,
    )

    @app.middleware("http")
    async def request_context(request, call_next):
        response = await call_next(request)
        response.headers["X-Request-ID"] = str(uuid4())
        response.headers["Cache-Control"] = "no-store"
        response.headers["X-Content-Type-Options"] = "nosniff"
        return response

    @app.get("/health/live")
    def live():
        return {"status": "ok", "version": "0.1.0"}

    @app.get("/health/ready")
    def ready():
        try:
            with engine.connect() as connection:
                revision = connection.execute(
                    text("SELECT version_num FROM alembic_version")
                ).scalar()
                if revision != "0001":
                    raise HTTPException(503, "Database migration required")
        except SQLAlchemyError:
            raise HTTPException(503, "Database unavailable or not migrated") from None
        return {"status": "ready"}

    @app.post("/api/v1/auth/telegram/verify", response_model=TelegramUser)
    def verify(credentials: TelegramCredentials):
        token = settings.telegram_bot_token.get_secret_value()
        if not token:
            raise HTTPException(503, "Telegram authentication is not configured")
        try:
            return validate_init_data(credentials.init_data, token, settings.auth_max_age_seconds)
        except InvalidTelegramData:
            raise HTTPException(401, "Invalid or expired Telegram credentials") from None

    return app
