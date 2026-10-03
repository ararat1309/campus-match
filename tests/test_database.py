import os
import uuid

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from campus.config import Settings
from campus.main import create_app
from campus.models import University, UniversityMembership, User

pytestmark = pytest.mark.integration


@pytest.fixture
def engine():
    url = os.getenv("TEST_DATABASE_URL")
    if not url:
        pytest.skip("TEST_DATABASE_URL not set: PostgreSQL integration is not exercised")
    engine = create_engine(url)
    yield engine
    engine.dispose()


def test_database_unique_telegram_id(engine):
    with engine.connect() as connection, connection.begin() as transaction:
        session = Session(connection, join_transaction_mode="create_savepoint")
        user_id = uuid.uuid4().int % (2**51)
        session.add(User(telegram_id=user_id))
        session.flush()
        session.add(User(telegram_id=user_id))
        with pytest.raises(IntegrityError):
            session.flush()
        session.rollback()
        transaction.rollback()


def test_membership_requires_existing_user(engine):
    with engine.connect() as connection, connection.begin() as transaction:
        session = Session(connection, join_transaction_mode="create_savepoint")
        university = University(slug=str(uuid.uuid4()), name="Test University")
        session.add(university)
        session.flush()
        session.add(UniversityMembership(user_id=uuid.uuid4(), university_id=university.id))
        with pytest.raises(IntegrityError):
            session.flush()
        session.rollback()
        transaction.rollback()


def test_migrated_database_ready(engine):
    with TestClient(create_app(Settings(database_url=os.environ["TEST_DATABASE_URL"]))) as client:
        assert client.get("/health/ready").status_code == 200
