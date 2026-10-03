"""Run hourly as one scheduled job; expired credentials are rejected even before cleanup."""

from datetime import UTC, datetime

from sqlalchemy import delete

from campus.config import Settings
from campus.db import make_engine
from campus.models import AuthExchange, AuthSession

engine = make_engine(Settings())
with engine.begin() as connection:
    for model in (AuthSession, AuthExchange):
        connection.execute(delete(model).where(model.expires_at < datetime.now(UTC)))
engine.dispose()
