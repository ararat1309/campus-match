import hashlib
import uuid
from concurrent.futures import ThreadPoolExecutor
from datetime import UTC, datetime, timedelta

import pytest
from sqlalchemy import func, select
from test_student_verification import (  # noqa: F401
    create_student,
    picture,
    request_id,
    verification_client,
)

from campus.models import AuthSession, ClubGrant, Conversation
from campus.verification.service import review


def student(client, engine, settings, premium=True):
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


def body(text="Привет!"):
    return {"text": text, "client_id": str(uuid.uuid4())}


@pytest.mark.integration
def test_reciprocal_concurrent_likes_one_chat_and_message_privacy(verification_client):  # noqa: F811
    client, engine, settings = verification_client
    a, aid, ap = student(client, engine, settings)
    b, bid, bp = student(client, engine, settings)
    stranger, _, _ = student(client, engine, settings)
    assert client.get(f"/api/v1/people/{bid}/photos/{bp}", headers=a).status_code == 200
    assert client.get(f"/api/v1/people/{bid}/photos/{ap}", headers=a).status_code == 404
    assert (
        client.post(f"/api/v1/people/{aid}/swipe", headers=a, json={"kind": "like"}).status_code
        == 422
    )
    with ThreadPoolExecutor(max_workers=2) as pool:
        results = list(
            pool.map(
                lambda args: client.post(
                    f"/api/v1/people/{args[1]}/swipe", headers=args[0], json={"kind": "like"}
                ),
                [(a, bid), (b, aid)],
            )
        )
    assert all(r.status_code == 200 for r in results)
    cid = next(r.json()["conversation_id"] for r in results if r.json()["matched"])
    with engine.connect() as conn:
        assert (
            conn.execute(
                select(func.count())
                .select_from(Conversation)
                .where(Conversation.id == uuid.UUID(cid))
            ).scalar_one()
            == 1
        )
    retry = client.post(f"/api/v1/people/{bid}/swipe", headers=a, json={"kind": "like"}).json()
    assert retry["conversation_id"] == cid
    assert client.get(f"/api/v1/chats/{cid}/messages", headers=stranger).status_code == 404
    payload = body()
    first = client.post(f"/api/v1/chats/{cid}/messages", headers=a, json=payload)
    again = client.post(f"/api/v1/chats/{cid}/messages", headers=a, json=payload)
    assert first.status_code == again.status_code == 201
    assert first.json() == again.json()
    assert (
        client.post(
            f"/api/v1/chats/{cid}/messages", headers=a, json={**payload, "text": "different"}
        ).status_code
        == 409
    )
    received = client.get(f"/api/v1/chats/{cid}/messages", headers=b).json()["items"]
    assert len(received) == 1 and received[0]["text"] == "Привет!" and not received[0]["mine"]
    assert client.post(f"/api/v1/people/{aid}/block", headers=b).status_code == 204
    assert client.get(f"/api/v1/chats/{cid}/messages", headers=a).status_code == 404
    assert client.post(f"/api/v1/chats/{cid}/messages", headers=a, json=body()).status_code == 404
    assert client.get(f"/api/v1/people/{bid}/photos/{bp}", headers=a).status_code == 404
    assert all(c["id"] != cid for c in client.get("/api/v1/chats", headers=a).json()["items"])


@pytest.mark.integration
def test_instant_chat_requires_recipient_acceptance_and_handles_retries(verification_client):  # noqa: F811
    client, engine, settings = verification_client
    a, aid, _ = student(client, engine, settings)
    b, bid, _ = student(client, engine, settings)
    payload = body("Привет, тоже любишь кино?")
    result = client.post(f"/api/v1/people/{bid}/chat", headers=a, json=payload)
    assert result.status_code == 200
    cid = result.json()["conversation_id"]
    assert (
        client.post(f"/api/v1/people/{bid}/chat", headers=a, json=payload).json()["conversation_id"]
        == cid
    )
    assert client.post(f"/api/v1/people/{bid}/chat", headers=a, json=body()).status_code == 409
    assert client.post(f"/api/v1/chats/{cid}/messages", headers=a, json=body()).status_code == 409
    assert client.post(f"/api/v1/chats/{cid}/accept", headers=a).status_code == 403
    incoming = client.get(f"/api/v1/chats/{cid}/messages", headers=b).json()
    assert incoming["incoming"] and not incoming["accepted"]
    assert client.post(f"/api/v1/chats/{cid}/accept", headers=b).status_code == 204
    assert (
        client.post(f"/api/v1/chats/{cid}/messages", headers=b, json=body("Да!")).status_code == 201
    )
    assert (
        client.get(f"/api/v1/chats/{cid}/messages", headers=a).json()["items"][-1]["text"] == "Да!"
    )
    assert client.delete("/api/v1/profile", headers=b).status_code == 204
    assert client.get(f"/api/v1/chats/{cid}/messages", headers=a).status_code == 404


@pytest.mark.integration
def test_rewind_superlike_feed_and_revoked_access(verification_client):  # noqa: F811
    client, engine, settings = verification_client
    a, aid, _ = student(client, engine, settings)
    b, bid, _ = student(client, engine, settings)
    incomplete = create_student(client)
    assert client.get("/api/v1/discovery", headers=incomplete).status_code == 403
    assert (
        client.post(
            f"/api/v1/people/{bid}/swipe", headers=incomplete, json={"kind": "like"}
        ).status_code
        == 403
    )
    assert (
        client.post(f"/api/v1/people/{bid}/swipe", headers=a, json={"kind": "pass"}).status_code
        == 200
    )
    assert (
        client.post(
            "/api/v1/swipes/undo", headers=a, json={"request_id": str(uuid.uuid4())}
        ).json()["id"]
        == bid
    )
    assert (
        client.post(
            "/api/v1/swipes/undo", headers=a, json={"request_id": str(uuid.uuid4())}
        ).status_code
        == 409
    )
    assert (
        client.post(
            f"/api/v1/people/{bid}/swipe", headers=a, json={"kind": "superlike"}
        ).status_code
        == 200
    )
    assert (
        client.post(
            "/api/v1/swipes/undo", headers=a, json={"request_id": str(uuid.uuid4())}
        ).status_code
        == 409
    )
    incoming = client.get("/api/v1/likes", headers=b).json()["items"]
    assert any(item["person"]["id"] == aid and item["kind"] == "superlike" for item in incoming)
    feed = client.get("/api/v1/discovery", headers=a)
    assert feed.status_code == 200
    assert all(p["id"] not in [aid, bid] for p in feed.json()["profiles"])
    assert client.get("/api/v1/chats", headers=a).status_code == 200
    assert client.delete("/api/v1/verification", headers=b).status_code == 204
    assert (
        client.post(
            f"/api/v1/people/{bid}/swipe", headers=a, json={"kind": "superlike"}
        ).status_code
        == 403
    )
    assert client.get("/api/v1/likes", headers=b).status_code == 403


@pytest.mark.integration
def test_message_history_pages_and_reply_to_previously_passed_profile(verification_client):  # noqa: F811
    client, engine, settings = verification_client
    a, aid, _ = student(client, engine, settings)
    b, bid, _ = student(client, engine, settings)
    client.post(f"/api/v1/people/{bid}/swipe", headers=a, json={"kind": "pass"})
    assert client.get("/api/v1/discovery", headers=a).json()["can_undo"]
    client.post(f"/api/v1/people/{aid}/swipe", headers=b, json={"kind": "superlike"})
    match = client.post(f"/api/v1/people/{bid}/swipe", headers=a, json={"kind": "like"})
    assert match.status_code == 200 and match.json()["matched"]
    assert not client.get("/api/v1/discovery", headers=a).json()["can_undo"]
    cid = match.json()["conversation_id"]
    for i in range(53):
        assert (
            client.post(f"/api/v1/chats/{cid}/messages", headers=a, json=body(str(i))).status_code
            == 201
        )
    page = client.get(f"/api/v1/chats/{cid}/messages", headers=b).json()
    assert len(page["items"]) == 50 and page["has_more"]
    assert [m["text"] for m in page["items"]] == [str(i) for i in range(3, 53)]
    first_id = page["items"][0]["id"]
    older = client.get(f"/api/v1/chats/{cid}/messages?before={first_id}", headers=b).json()
    assert [m["text"] for m in older["items"]] == ["0", "1", "2"]
    after = page["items"][-1]["id"]
    assert (
        client.get(f"/api/v1/chats/{cid}/messages?after={after}", headers=b).json()["items"] == []
    )
    assert client.get("/api/v1/profile", headers=a).json()["visibility"] == "students"
