import hashlib
import hmac
import json
from urllib.parse import urlencode

import pytest
from fastapi.testclient import TestClient

from campus.auth.telegram import InvalidTelegramData, validate_init_data
from campus.config import Settings
from campus.main import create_app

TOKEN = "123:local-test-token"
NOW = 1_800_000_000


def signed(**overrides):
    fields = {"auth_date": str(NOW), "user": json.dumps({"id": 2**40, "first_name": "Анна"})}
    fields.update(overrides)
    secret = hmac.digest(b"WebAppData", TOKEN.encode(), hashlib.sha256)
    check = "\n".join(f"{k}={v}" for k, v in sorted(fields.items()))
    fields["hash"] = hmac.new(secret, check.encode(), hashlib.sha256).hexdigest()
    return urlencode(fields)


def test_valid_large_id_and_unicode():
    user = validate_init_data(signed(), TOKEN, now=NOW)
    assert user.id == 2**40
    assert user.first_name == "Анна"


def test_signature_field_is_included_in_bot_token_hmac():
    assert validate_init_data(signed(signature="third-party-signature"), TOKEN, now=NOW).id


@pytest.mark.parametrize(
    "raw",
    [
        "",
        "hash=x",
        "broken",
        signed() + "&auth_date=1",
        signed().replace("auth_date=1800000000", "auth_date=1800000001"),
        signed(auth_date=str(NOW - 301)),
        signed(auth_date=str(NOW + 31)),
        signed(user="not json"),
        signed(user='{"id":true,"first_name":"x"}'),
        signed(user='{"id":-1,"first_name":"x"}'),
        signed(user='{"id":"12","first_name":"x"}'),
        signed(user='{"id":12}'),
        "x" * 16385,
    ],
)
def test_invalid_credentials_rejected(raw):
    with pytest.raises(InvalidTelegramData):
        validate_init_data(raw, TOKEN, now=NOW)


def test_wrong_bot_token():
    with pytest.raises(InvalidTelegramData):
        validate_init_data(signed(), "different-token", now=NOW)


def test_api_live_and_rejects_invalid_auth():
    with TestClient(create_app(Settings(telegram_bot_token=TOKEN))) as client:
        response = client.get("/health/live")
        assert response.status_code == 200
        assert response.headers["cache-control"] == "no-store"
        assert response.headers["x-request-id"]
        assert (
            client.post("/api/v1/auth/telegram/verify", json={"init_data": "bad"}).status_code
            == 401
        )


def test_unconfigured_auth_fails_closed():
    with TestClient(create_app(Settings(telegram_bot_token=""))) as client:
        assert (
            client.post("/api/v1/auth/telegram/verify", json={"init_data": "x"}).status_code == 503
        )


def test_production_requires_token():
    with (
        pytest.raises(RuntimeError),
        TestClient(create_app(Settings(environment="production", telegram_bot_token=""))),
    ):
        pass


def test_ready_fails_when_database_unreachable():
    with TestClient(
        create_app(
            Settings(database_url="postgresql+psycopg://invalid:invalid@127.0.0.1:1/invalid")
        )
    ) as client:
        response = client.get("/health/ready")
        assert response.status_code == 503
        assert "invalid:" not in response.text


def test_api_accepts_valid_identity_and_does_not_echo_init_data():
    import time

    with TestClient(create_app(Settings(telegram_bot_token=TOKEN))) as client:
        response = client.post(
            "/api/v1/auth/telegram/verify",
            json={"init_data": signed(auth_date=str(int(time.time())))},
        )
        assert response.status_code == 200
        assert response.json() == {"id": 2**40, "first_name": "Анна"}
        assert TOKEN not in response.text
