import asyncio
import logging
import re
from contextlib import asynccontextmanager, suppress
from pathlib import Path
from uuid import uuid4

from fastapi import FastAPI, HTTPException, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field
from sqlalchemy import text
from sqlalchemy.exc import SQLAlchemyError

from campus.auth.routes import build_router
from campus.auth.telegram import InvalidTelegramData, TelegramUser, validate_init_data
from campus.config import Settings
from campus.db import make_engine
from campus.profiles.photos import cleanup_photos
from campus.verification.service import cleanup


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

        async def expire_documents():
            while True:
                await asyncio.sleep(60)
                try:
                    await asyncio.to_thread(cleanup, engine, settings)
                    await asyncio.to_thread(cleanup_photos, engine, settings)
                except (SQLAlchemyError, OSError):
                    logging.getLogger(__name__).warning(
                        "Document cleanup failed; retrying next minute"
                    )

        worker = (
            asyncio.create_task(expire_documents())
            if settings.environment == "development"
            else None
        )
        try:
            yield
        finally:
            if worker:
                worker.cancel()
                with suppress(asyncio.CancelledError):
                    await worker
            engine.dispose()

    app = FastAPI(
        title="MSMA API",
        version="0.2.0",
        lifespan=lifespan,
        docs_url="/docs" if settings.environment == "development" else None,
        redoc_url=None,
    )

    @app.middleware("http")
    async def request_context(request, call_next):
        response = await call_next(request)
        response.headers["X-Request-ID"] = str(uuid4())
        if (
            request.method in {"GET", "HEAD"}
            and response.status_code in {200, 304}
            and re.fullmatch(r"/assets/[^/]+-[A-Za-z0-9_-]{8,}\.[a-z0-9]+", request.url.path)
        ):
            response.headers["Cache-Control"] = "public, max-age=31536000, immutable"
        else:
            response.headers["Cache-Control"] = "no-store"
        response.headers["X-Content-Type-Options"] = "nosniff"
        return response

    @app.get("/health/live")
    def live():
        return {"status": "ok", "version": "0.2.0"}

    @app.get("/health/ready")
    def ready():
        try:
            with engine.connect() as connection:
                revision = connection.execute(
                    text("SELECT version_num FROM alembic_version")
                ).scalar()
                if revision != "0008":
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

    @app.exception_handler(RequestValidationError)
    async def validation_error(request: Request, exc: RequestValidationError):
        # Do not reflect credentials, dates of birth or profile contents in errors.
        return JSONResponse(status_code=422, content={"detail": "Check the submitted fields"})

    @app.exception_handler(SQLAlchemyError)
    async def database_error(request: Request, exc: SQLAlchemyError):
        return JSONResponse(status_code=503, content={"detail": "Service temporarily unavailable"})

    app.include_router(build_router(engine, settings))
    frontend = Path(__file__).resolve().parents[2] / "web" / "dist"
    if frontend.is_dir():
        app.mount("/", StaticFiles(directory=frontend, html=True), name="miniapp")
    return app
