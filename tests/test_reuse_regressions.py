import os
import uuid
from datetime import UTC, datetime, timedelta

import pytest
from factories import picture, student
from fastapi.staticfiles import StaticFiles
from fastapi.testclient import TestClient
from sqlalchemy import event, select, update

from campus.config import Settings
from campus.dating.service import people
from campus.main import create_app
from campus.models import ClubGrant, ClubStyle, ProfilePhoto
from campus.profiles import photos
from campus.verification.storage import LocalDocumentStore


def test_only_hashed_public_assets_are_cacheable(tmp_path):
    assets = tmp_path / "assets"
    assets.mkdir()
    (assets / "index-AbCd1234.js").write_text("export {}")
    (tmp_path / "index.html").write_text("<html>MSMA</html>")
    app = create_app(Settings(environment="test"))
    app.router.routes = [r for r in app.router.routes if getattr(r, "name", None) != "miniapp"]
    app.mount("/", StaticFiles(directory=tmp_path, html=True))
    with TestClient(app) as client:
        assert client.get("/assets/index-AbCd1234.js").headers["cache-control"] == (
            "public, max-age=31536000, immutable"
        )
        for path in ["/", "/health/live", "/api/v1/profile", "/assets/missing-AbCd1234.js"]:
            assert client.get(path).headers["cache-control"] == "no-store"


@pytest.mark.integration
def test_person_page_has_constant_queries_and_only_public_active_style(verification_client):
    client, engine, settings = verification_client
    users = [student(client, engine, settings, premium=True) for _ in range(3)]
    ids = [uuid.UUID(u[1]) for u in users]
    with engine.begin() as conn:
        for uid in ids:
            conn.execute(
                ClubStyle.__table__.insert().values(
                    user_id=uid, plate=uuid.uuid4().hex[:12], palette="graphite"
                )
            )
        conn.execute(update(ClubGrant).where(ClubGrant.user_id == ids[1]).values(revoked=True))
        conn.execute(
            update(ClubGrant)
            .where(ClubGrant.user_id == ids[2])
            .values(expires_at=datetime.now(UTC) - timedelta(days=1))
        )
    queries = []

    def count(_conn, _cursor, statement, *_args):
        queries.append(statement)

    event.listen(engine, "before_cursor_execute", count)
    try:
        with engine.connect() as conn:
            one = people(conn, ids[:1])
            assert len(queries) == 3
            queries.clear()
            page = people(conn, ids)
            assert len(queries) == 3
    finally:
        event.remove(engine, "before_cursor_execute", count)
    assert page[ids[0]] == one[ids[0]]
    assert page[ids[0]]["club"]["palette"] == "graphite"
    assert page[ids[1]]["club"] is page[ids[2]]["club"] is None
    assert page[ids[0]]["photos"] == [users[0][2]]
    assert "credits" not in page[ids[0]] and "telegram_id" not in page[ids[0]]


@pytest.mark.integration
def test_photo_selection_is_atomic_and_rejects_stale_or_foreign_lists(verification_client):
    client, engine, settings = verification_client
    headers, _, first = student(client, engine, settings, premium=False)
    _, _, foreign = student(client, engine, settings, premium=False)
    endpoint = "/api/v1/profile/photos"
    second = client.post(endpoint, content=picture(), headers=headers).json()["id"]
    assert (
        client.put(endpoint, headers=headers, json={"ids": [], "expected_ids": [first]}).status_code
        == 409
    )
    assert (
        client.put(
            endpoint, headers=headers, json={"ids": [foreign], "expected_ids": [first, second]}
        ).status_code
        == 422
    )
    assert client.get(endpoint, headers=headers).json() == [{"id": first}, {"id": second}]
    assert (
        client.put(
            endpoint, headers=headers, json={"ids": [second], "expected_ids": [first, second]}
        ).status_code
        == 204
    )
    assert client.get(endpoint, headers=headers).json() == [{"id": second}]
    assert not LocalDocumentStore(settings.profile_photo_directory).path(first).exists()
    assert (
        client.put(
            endpoint, headers=headers, json={"ids": [], "expected_ids": [second]}
        ).status_code
        == 204
    )
    assert not client.get("/api/v1/profile", headers=headers).json()["registration_complete"]


@pytest.mark.integration
def test_photo_file_survives_transaction_rollback(verification_client, monkeypatch):
    client, engine, settings = verification_client
    headers, _, photo = student(client, engine, settings, premium=False)

    def fail(*_args):
        raise RuntimeError("simulated transaction failure")

    monkeypatch.setattr(photos, "photo_count", fail)
    with pytest.raises(RuntimeError, match="simulated transaction failure"):
        client.delete(f"/api/v1/profile/photos/{photo}", headers=headers)
    assert LocalDocumentStore(settings.profile_photo_directory).path(photo).exists()
    with engine.connect() as conn:
        assert conn.execute(
            select(ProfilePhoto.id).where(ProfilePhoto.id == uuid.UUID(photo))
        ).scalar_one()


@pytest.mark.integration
def test_cleanup_recovers_orphans_but_keeps_referenced_and_recent_files(verification_client):
    client, engine, settings = verification_client
    _, _, photo = student(client, engine, settings, premium=False)
    store = LocalDocumentStore(settings.profile_photo_directory)
    old, recent = str(uuid.uuid4()), str(uuid.uuid4())
    store.put(old, picture())
    store.put(recent, picture())
    stamp = (datetime.now(UTC) - timedelta(days=3)).timestamp()
    for key in [photo, old]:
        os.utime(store.path(key), (stamp, stamp))
    photos.cleanup_photos(engine, settings)
    assert not store.path(old).exists()
    assert store.path(photo).exists() and store.path(recent).exists()
