import io
import os
import uuid
from concurrent.futures import ThreadPoolExecutor
from datetime import UTC, datetime, timedelta

import pytest
from fastapi.testclient import TestClient
from PIL import Image
from pydantic import ValidationError
from sqlalchemy import create_engine, select, update
from test_onboarding import draft, login

from campus.config import Settings
from campus.main import create_app
from campus.models import VerificationRequest
from campus.profiles.schemas import ProfileInput
from campus.verification.service import cleanup, review
from campus.verification.storage import LocalDocumentStore, sanitize_image


def picture():
    output = io.BytesIO()
    image = Image.new("RGB", (80, 80), "orange")
    exif = Image.Exif()
    exif[270] = "PRIVATE_METADATA"
    image.save(output, "JPEG", exif=exif)
    return output.getvalue()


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


@pytest.mark.parametrize("level,limit", [("bachelor", 4), ("specialist", 5), ("master", 2)])
def test_study_level_limits(level, limit):
    assert ProfileInput(**draft(study_level=level, course=limit)).course == limit
    with pytest.raises(ValidationError):
        ProfileInput(**draft(study_level=level, course=limit + 1))


def test_document_sanitizer_removes_metadata_and_rejects_invalid_input():
    result = sanitize_image(picture())
    assert b"PRIVATE_METADATA" not in result
    assert Image.open(io.BytesIO(result)).format == "JPEG"
    with pytest.raises(ValueError):
        sanitize_image(b"<svg>not a document</svg>")
    with pytest.raises(ValueError):
        sanitize_image(b"x" * (5 * 1024 * 1024 + 1))


@pytest.mark.integration
def test_verification_gate_privacy_approval_and_identity_change(verification_client):
    client, engine, settings = verification_client
    owner = create_student(client)
    stranger = create_student(client)
    endpoint = "/api/v1/verification?kind=student_card"
    assert client.post(endpoint, content=picture()).status_code == 401
    assert client.get("/api/v1/discovery", headers=owner).status_code == 403
    assert client.post(endpoint, content=picture(), headers=owner).status_code == 201
    status = client.get("/api/v1/verification", headers=owner).json()
    assert status == {"status": "pending", "reason": "", "access_granted": False}
    assert client.get("/api/v1/verification", headers=stranger).json()["status"] == "not_submitted"
    assert client.get("/api/v1/discovery", headers=owner).status_code == 403
    assert client.post(endpoint, content=picture(), headers=owner).status_code == 409
    rid = request_id(engine, owner)
    path = LocalDocumentStore(settings.verification_directory).path(str(rid))
    assert path.exists() and path.stat().st_mode & 0o777 == 0o600
    assert client.get(f"/.private-verification/{rid}.jpg", headers=owner).status_code == 404
    assert client.get(f"/api/v1/verification/{rid}", headers=stranger).status_code == 404
    assert (
        client.put(
            "/api/v1/profile",
            headers=owner,
            json=draft(study_level="bachelor", university_verified=True),
        ).status_code
        == 422
    )
    review(engine, settings, rid, "approved", "test-operator")
    assert not path.exists()
    assert client.get("/api/v1/verification", headers=owner).json()["access_granted"] is True
    assert client.get("/api/v1/profile", headers=owner).json()["university_verified"] is True
    assert client.get("/api/v1/discovery", headers=owner).status_code == 403
    assert client.get("/api/v1/discovery", headers=stranger).status_code == 403
    client.put(
        "/api/v1/profile",
        headers=owner,
        json=draft(study_level="bachelor", university_name="Another University"),
    )
    assert client.get("/api/v1/verification", headers=owner).json()["status"] == "revoked"
    assert client.get("/api/v1/discovery", headers=owner).status_code == 403


@pytest.mark.integration
def test_rejection_resubmit_withdraw_and_expiry(verification_client):
    client, engine, settings = verification_client
    owner = create_student(client)
    endpoint = "/api/v1/verification?kind=registry"
    assert client.post(endpoint, content=b"not an image", headers=owner).status_code == 422
    assert (
        client.post(endpoint, content=b"x" * (5 * 1024 * 1024 + 1), headers=owner).status_code
        == 413
    )
    assert client.post(endpoint, content=picture(), headers=owner).status_code == 201
    rid = request_id(engine, owner)
    review(engine, settings, rid, "rejected", "reviewer", "Не видно вуз")
    assert client.get("/api/v1/verification", headers=owner).json()["reason"] == "Не видно вуз"
    assert client.post(endpoint, content=picture(), headers=owner).status_code == 201
    assert client.delete("/api/v1/verification", headers=owner).status_code == 204
    assert client.get("/api/v1/discovery", headers=owner).status_code == 403
    cleanup(engine, settings)
    assert not list(settings.verification_directory.glob("*.jpg"))
    assert client.post(endpoint, content=picture(), headers=owner).status_code == 201
    with engine.begin() as connection:
        owner_id = connection.execute(
            select(VerificationRequest.user_id).where(VerificationRequest.id == rid)
        ).scalar_one()
        connection.execute(
            update(VerificationRequest)
            .where(VerificationRequest.user_id == owner_id)
            .values(created_at=VerificationRequest.created_at - timedelta(hours=49))
        )
    assert client.get("/api/v1/verification", headers=owner).json()["status"] == "expired"
    cleanup(engine, settings)
    assert not list(settings.verification_directory.glob("*.jpg"))


@pytest.mark.integration
def test_concurrent_uploads_create_only_one_pending_request(verification_client):
    client, engine, settings = verification_client
    owner = create_student(client)

    def upload(_):
        return client.post(
            "/api/v1/verification?kind=campus_pass", content=picture(), headers=owner
        ).status_code

    with ThreadPoolExecutor(max_workers=2) as pool:
        assert sorted(pool.map(upload, range(2))) == [201, 409]
    assert len(list(settings.verification_directory.glob("*.jpg"))) == 1
    rid = request_id(engine, owner)
    client.delete("/api/v1/profile", headers=owner)
    assert client.get("/api/v1/discovery", headers=owner).status_code == 403
    from sqlalchemy.exc import NoResultFound

    with pytest.raises(NoResultFound):
        review(engine, settings, rid, "approved", "reviewer")
    cleanup(engine, settings)
    assert not list(settings.verification_directory.glob("*.jpg"))


@pytest.mark.integration
def test_expired_approval_and_deployment_cannot_use_local_upload(verification_client):
    client, engine, settings = verification_client
    owner = create_student(client)
    endpoint = "/api/v1/verification?kind=student_card"
    client.post(endpoint, content=picture(), headers=owner)
    rid = request_id(engine, owner)
    review(engine, settings, rid, "approved", "test-reviewer")
    with engine.begin() as connection:
        connection.execute(
            update(VerificationRequest)
            .where(VerificationRequest.id == rid)
            .values(reviewed_at=datetime.now(UTC) - timedelta(days=181))
        )
    assert client.get("/api/v1/verification", headers=owner).json()["status"] == "expired"
    assert client.get("/api/v1/discovery", headers=owner).status_code == 403
    deployed = settings.model_copy(update={"environment": "production"})
    with TestClient(create_app(deployed)) as other:
        assert other.post(endpoint, content=picture(), headers=owner).status_code == 503
    with pytest.raises(ValueError):
        review(engine, deployed, rid, "approved", "reviewer")


@pytest.mark.integration
def test_orphaned_files_are_cleaned_after_retention_window(verification_client):
    _, engine, settings = verification_client
    store = LocalDocumentStore(settings.verification_directory)
    key = str(uuid.uuid4())
    store.put(key, sanitize_image(picture()))
    old = (datetime.now(UTC) - timedelta(hours=49)).timestamp()
    os.utime(store.path(key), (old, old))
    fresh = str(uuid.uuid4())
    store.put(fresh, sanitize_image(picture()))
    cleanup(engine, settings)
    assert not store.path(key).exists()
    assert store.path(fresh).exists()
