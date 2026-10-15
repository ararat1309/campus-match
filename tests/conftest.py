import os

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine

from campus.config import Settings
from campus.main import create_app


@pytest.fixture
def verification_client(tmp_path):
    url = os.getenv("TEST_DATABASE_URL")
    if not url:
        pytest.skip("PostgreSQL integration requires TEST_DATABASE_URL")
    settings = Settings(
        database_url=url,
        telegram_bot_token="123:test-msma-only",
        environment="test",
        verification_directory=tmp_path / "private",
        profile_photo_directory=tmp_path / "photos",
    )
    engine = create_engine(url)
    with TestClient(create_app(settings)) as client:
        yield client, engine, settings
    engine.dispose()
