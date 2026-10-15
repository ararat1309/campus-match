import hashlib
import hmac
import io
import json
import time
import uuid
from datetime import UTC, datetime, timedelta
from urllib.parse import urlencode

from PIL import Image
from sqlalchemy import select

from campus.models import AuthSession, ClubGrant, VerificationRequest
from campus.verification.service import review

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


def login(client, telegram_id=None):
    raw = init_data(telegram_id or uuid.uuid4().int % (2**50))
    response = client.post("/api/v1/auth/telegram/session", json={"init_data": raw})
    assert response.status_code == 200, response.text
    token = response.json()["access_token"]
    return {"Authorization": f"Bearer {token}"}, raw


def picture():
    output = io.BytesIO()
    image = Image.new("RGB", (80, 80), "orange")
    exif = Image.Exif()
    exif[270] = "PRIVATE_METADATA"
    image.save(output, "JPEG", exif=exif)
    return output.getvalue()


def create_student(client):
    headers, _ = login(client)
    assert (
        client.put(
            "/api/v1/profile", headers=headers, json=draft(study_level="bachelor")
        ).status_code
        == 200
    )
    return headers


def request_id(engine, headers):
    # Test-only lookup through the same token hash relationship, no API leaks IDs.
    import hashlib

    from campus.models import AuthSession

    with engine.connect() as connection:
        return connection.execute(
            select(VerificationRequest.id)
            .join(AuthSession, AuthSession.user_id == VerificationRequest.user_id)
            .where(
                AuthSession.token_hash
                == hashlib.sha256(headers["Authorization"][7:].encode()).hexdigest()
            )
        ).scalar_one()


def student(client, engine, settings, *, premium):
    headers = create_student(client)
    client.post("/api/v1/verification?kind=student_card", content=picture(), headers=headers)
    review(engine, settings, request_id(engine, headers), "approved", "test-operator")
    photo = client.post("/api/v1/profile/photos", content=picture(), headers=headers).json()["id"]
    assert client.post("/api/v1/profile/complete", headers=headers).status_code == 204
    with engine.connect() as conn:
        uid = conn.execute(
            select(AuthSession.user_id).where(
                AuthSession.token_hash
                == hashlib.sha256(headers["Authorization"][7:].encode()).hexdigest()
            )
        ).scalar_one()
    if premium:
        with engine.begin() as conn:
            conn.execute(
                ClubGrant.__table__.insert().values(
                    charge_id=str(uuid.uuid4()),
                    user_id=uid,
                    product="club",
                    expires_at=datetime.now(UTC) + timedelta(days=30),
                    superlike=3,
                    rewind=10,
                    instant=1,
                )
            )
    return headers, str(uid), photo
