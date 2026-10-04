import hashlib
import hmac
import json
import os
import time
import uuid
from concurrent.futures import ThreadPoolExecutor
from datetime import UTC, date, datetime, timedelta
from urllib.parse import urlencode

import pytest
from fastapi.testclient import TestClient
from pydantic import ValidationError
from sqlalchemy import create_engine, update

from campus.config import Settings
from campus.main import create_app
from campus.models import AuthSession
from campus.profiles.schemas import ProfileInput, age_on

TOKEN = "123:test-msma-only"


def init_data(telegram_id, query_id=None):
    fields = {
        "auth_date": str(int(time.time())),
        "query_id": query_id or str(uuid.uuid4()),
        "user": json.dumps({"id": telegram_id, "first_name": "Anna"}),
    }
    secret = hmac.digest(b"WebAppData", TOKEN.encode(), hashlib.sha256)
    check = "\n".join(f"{k}={v}" for k, v in sorted(fields.items()))
    fields["hash"] = hmac.new(secret, check.encode(), hashlib.sha256).hexdigest()
    return urlencode(fields)


def draft(**changes):
    return {
        "display_name": "Anna",
        "birth_date": "2000-01-02",
        "university_name": "Test Uni",
        "course": 2,
        "bio": "Coffee and books",
        "intent": "friends",
        **changes,
    }


def test_age_boundary_and_leap_day():
    assert age_on(date(2008, 10, 4), date(2026, 10, 3)) == 17
    assert age_on(date(2008, 10, 3), date(2026, 10, 3)) == 18
    assert age_on(date(2008, 2, 29), date(2026, 2, 28)) == 17
    assert age_on(date(2008, 2, 29), date(2026, 3, 1)) == 18


@pytest.mark.parametrize(
    "changes",
    [
        {"birth_date": str(datetime.now(UTC).date())},
        {"course": 0},
        {"course": True},
        {"intent": "unknown"},
        {"display_name": "   "},
        {"user_id": str(uuid.uuid4())},
        {"university_verified": True},
        {"bio": "x" * 501},
    ],
)
def test_invalid_profile_rejected(changes):
    with pytest.raises(ValidationError):
        ProfileInput(**draft(**changes))


@pytest.fixture
def client():
    url = os.getenv("TEST_DATABASE_URL")
    if not url:
        pytest.skip("PostgreSQL integration requires TEST_DATABASE_URL")
    with TestClient(create_app(Settings(database_url=url, telegram_bot_token=TOKEN))) as client:
        yield client


def login(client, telegram_id=None):
    raw = init_data(telegram_id or uuid.uuid4().int % (2**50))
    response = client.post("/api/v1/auth/telegram/session", json={"init_data": raw})
    assert response.status_code == 200, response.text
    token = response.json()["access_token"]
    return {"Authorization": f"Bearer {token}"}, raw


@pytest.mark.integration
def test_drafts_are_private_and_logout_revokes(client):
    owner, _ = login(client)
    stranger, _ = login(client)
    assert client.get("/api/v1/profile", headers=owner).json() is None
    result = client.put("/api/v1/profile", headers=owner, json=draft())
    assert result.status_code == 200
    assert result.json()["visibility"] == "private_draft"
    assert result.json()["university_verified"] is False
    assert client.get("/api/v1/profile", headers=stranger).json() is None
    assert client.delete("/api/v1/profile", headers=stranger).status_code == 204
    assert client.get("/api/v1/profile", headers=owner).json()["display_name"] == "Anna"
    assert (
        client.put("/api/v1/profile", headers=owner, json=draft(display_name="New")).status_code
        == 200
    )
    assert client.get("/api/v1/profile", headers=owner).json()["display_name"] == "New"
    assert client.delete("/api/v1/profile", headers=owner).status_code == 204
    assert client.get("/api/v1/profile", headers=owner).json() is None
    assert client.delete("/api/v1/auth/session", headers=owner).status_code == 204
    assert client.get("/api/v1/profile", headers=owner).status_code == 401


@pytest.mark.integration
def test_replay_cannot_be_bypassed_by_parameter_order(client):
    _, raw = login(client)
    assert client.post("/api/v1/auth/telegram/session", json={"init_data": raw}).status_code == 409
    reordered = "&".join(reversed(raw.split("&")))
    assert (
        client.post("/api/v1/auth/telegram/session", json={"init_data": reordered}).status_code
        == 409
    )


@pytest.mark.integration
def test_concurrent_exchange_only_issues_one_session(client):
    raw = init_data(uuid.uuid4().int % (2**50))

    def exchange(_):
        return client.post("/api/v1/auth/telegram/session", json={"init_data": raw}).status_code

    with ThreadPoolExecutor(max_workers=2) as executor:
        assert sorted(executor.map(exchange, range(2))) == [200, 409]


@pytest.mark.integration
def test_expired_session_and_anonymous_requests_rejected(client):
    headers, _ = login(client)
    engine = create_engine(os.environ["TEST_DATABASE_URL"])
    digest = hashlib.sha256(headers["Authorization"][7:].encode()).hexdigest()
    with engine.begin() as connection:
        connection.execute(
            update(AuthSession)
            .where(AuthSession.token_hash == digest)
            .values(expires_at=datetime.now(UTC) - timedelta(seconds=1))
        )
    engine.dispose()
    assert client.get("/api/v1/profile", headers=headers).status_code == 401
    assert client.get("/api/v1/profile").status_code == 401
    assert client.put("/api/v1/profile", json=draft()).status_code == 401


def test_validation_response_does_not_echo_private_input():
    with TestClient(create_app(Settings(telegram_bot_token=TOKEN))) as client:
        response = client.post("/api/v1/auth/telegram/session", json={"init_data": ["SECRET"]})
        assert response.status_code == 422
        assert "SECRET" not in response.text


@pytest.mark.parametrize("age", [17, 101, True, 20.5, "20"])
def test_invalid_numeric_age(age):
    with pytest.raises(ValidationError):
        ProfileInput(**draft(birth_date=None, age=age))


def test_profile_requires_age_or_birth_date():
    with pytest.raises(ValidationError):
        ProfileInput(**draft(birth_date=None))
    with pytest.raises(ValidationError):
        ProfileInput(**draft(age=18))
    assert ProfileInput(**draft(birth_date=None, age=20)).age == 20


@pytest.mark.integration
def test_numeric_age_roundtrip_without_invented_birth_date(client):
    owner, _ = login(client)
    result = client.put("/api/v1/profile", headers=owner, json=draft(birth_date=None, age=21))
    assert result.status_code == 200
    assert result.json()["age"] == 21
    assert result.json()["birth_date"] is None
    result = client.get("/api/v1/profile", headers=owner)
    assert result.json()["age"] == 21
    assert result.json()["birth_date"] is None
    assert client.delete("/api/v1/profile", headers=owner).status_code == 204
