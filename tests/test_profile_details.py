import uuid

import pytest
from pydantic import ValidationError
from test_onboarding import draft
from test_student_verification import (  # noqa: F401
    create_student,
    picture,
    request_id,
    verification_client,
)

from campus.profiles.schemas import ProfileInput
from campus.verification.service import review


@pytest.mark.parametrize(
    "details",
    [
        {"languages": ["unknown"]},
        {"languages": ["ru", "ru"]},
        {"venues": ["unlisted"]},
        {"pets": ["none", "dog"]},
        {"height_cm": 0},
        {"weight_kg": 900},
        {"zodiac": "invalid"},
        {"smoking": "invalid"},
        {"height_cm": 175.5},
    ],
)
def test_invalid_profile_details(details):
    with pytest.raises(ValidationError):
        ProfileInput(**draft(details=details))


@pytest.mark.integration
def test_required_photo_persistence_isolation_limits_and_completion(verification_client):  # noqa: F811
    client, engine, settings = verification_client
    owner = create_student(client)
    other = create_student(client)
    endpoint = "/api/v1/profile/photos"
    assert client.post(endpoint, content=picture()).status_code == 401
    assert client.post(endpoint, content=picture(), headers=owner).status_code == 403
    client.post("/api/v1/verification?kind=student_card", content=picture(), headers=owner)
    review(engine, settings, request_id(engine, owner), "approved", "test-reviewer")
    assert client.post("/api/v1/profile/complete", headers=owner).status_code == 422
    assert client.get("/api/v1/discovery", headers=owner).status_code == 403
    assert client.post(endpoint, content=b"not an image", headers=owner).status_code == 422
    assert (
        client.post(endpoint, content=b"x" * (5 * 1024 * 1024 + 1), headers=owner).status_code
        == 413
    )
    details = {
        "languages": ["ru", "en"],
        "height_cm": 175,
        "weight_kg": 70,
        "pets": ["cat"],
        "venues": ["venue-001"],
    }
    assert (
        client.put(
            "/api/v1/profile", headers=owner, json=draft(study_level="bachelor", details=details)
        ).status_code
        == 200
    )
    assert client.get("/api/v1/profile", headers=owner).json()["details"]["languages"] == [
        "ru",
        "en",
    ]
    photo = client.post(endpoint, content=picture(), headers=owner).json()["id"]
    own_photo = f"{endpoint}/{photo}"
    image = client.get(own_photo, headers=owner)
    assert image.status_code == 200 and image.headers["cache-control"] == "no-store"
    assert b"PRIVATE_METADATA" not in image.content
    assert client.get(endpoint, headers=other).json() == []
    assert client.get(own_photo, headers=other).status_code == 404
    assert client.delete(own_photo, headers=other).status_code == 404
    assert client.put(endpoint + "/order", json={"ids": [photo]}, headers=other).status_code == 422
    assert client.post("/api/v1/profile/complete", headers=owner).status_code == 204
    assert client.get("/api/v1/profile", headers=owner).json()["registration_complete"]
    assert client.get("/api/v1/discovery", headers=owner).status_code == 200
    ids = [photo]
    for _ in range(5):
        result = client.post(endpoint, content=picture(), headers=owner)
        assert result.status_code == 201
        ids.append(result.json()["id"])
    assert client.post(endpoint, content=picture(), headers=owner).status_code == 409
    assert (
        client.put(
            endpoint + "/order", json={"ids": [str(uuid.uuid4())]}, headers=owner
        ).status_code
        == 422
    )
    assert (
        client.put(endpoint + "/order", json={"ids": ids[::-1]}, headers=owner).status_code == 204
    )
    assert [p["id"] for p in client.get(endpoint, headers=owner).json()] == ids[::-1]
    for pid in ids:
        assert client.delete(f"{endpoint}/{pid}", headers=owner).status_code == 204
    assert not client.get("/api/v1/profile", headers=owner).json()["registration_complete"]
    assert client.get("/api/v1/discovery", headers=owner).status_code == 403
    assert client.post("/api/v1/profile/complete", headers=owner).status_code == 422
    client.post(endpoint, content=picture(), headers=owner)
    assert client.delete("/api/v1/profile", headers=owner).status_code == 204
    assert client.get(endpoint, headers=owner).json() == []
    assert not list(settings.profile_photo_directory.glob("*.jpg"))
