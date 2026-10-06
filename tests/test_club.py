import uuid
from concurrent.futures import ThreadPoolExecutor
from datetime import UTC, datetime, timedelta

import pytest
from sqlalchemy import insert, select, update
from test_dating import student
from test_student_verification import verification_client  # noqa: F401

from campus.billing.telegram import apply_update
from campus.models import ClubGrant, ClubOrder, User


@pytest.mark.integration
def test_paywall_credits_and_atomic_retries(verification_client):  # noqa: F811
    client, engine, settings = verification_client
    a, aid, _ = student(client, engine, settings, premium=False)
    b, bid, _ = student(client, engine, settings, premium=False)
    assert client.get("/api/v1/club", headers=a).json()["credits"] == {
        "superlike": 0,
        "rewind": 0,
        "instant": 0,
    }
    client.post(f"/api/v1/people/{aid}/swipe", headers=b, json={"kind": "like"})
    assert client.get("/api/v1/likes", headers=a).json() == {
        "locked": True,
        "items": [],
        "next_cursor": None,
    }
    assert (
        client.post(
            f"/api/v1/people/{bid}/swipe", headers=a, json={"kind": "superlike"}
        ).status_code
        == 402
    )
    assert (
        client.post(
            f"/api/v1/people/{bid}/chat",
            headers=a,
            json={"text": "Hi", "client_id": str(uuid.uuid4())},
        ).status_code
        == 402
    )
    with engine.begin() as conn:
        conn.execute(
            insert(ClubGrant).values(
                charge_id=str(uuid.uuid4()),
                user_id=uuid.UUID(aid),
                product="superlike",
                superlike=1,
            )
        )
    with ThreadPoolExecutor(max_workers=2) as pool:
        results = list(
            pool.map(
                lambda _: client.post(
                    f"/api/v1/people/{bid}/swipe", headers=a, json={"kind": "superlike"}
                ),
                range(2),
            )
        )
    assert all(r.status_code == 200 for r in results)
    assert client.get("/api/v1/club", headers=a).json()["credits"]["superlike"] == 0
    assert client.get("/api/v1/likes", headers=a).json()["locked"]
    assert (
        client.post(
            "/api/v1/bot/payments", json={"message": {"successful_payment": {}}}
        ).status_code
        == 403
    )


@pytest.mark.integration
def test_plate_uniqueness_expiry_and_undo(verification_client):  # noqa: F811
    client, engine, settings = verification_client
    a, aid, _ = student(client, engine, settings)
    b, bid, _ = student(client, engine, settings)
    seed = uuid.uuid4().int
    letters = "АВЕКМНОРСТУХ"
    number = (
        letters[seed % 12]
        + str(seed % 1000).zfill(3)
        + letters[(seed // 12) % 12]
        + letters[(seed // 144) % 12]
        + "797"
    )
    with ThreadPoolExecutor(max_workers=2) as pool:
        results = list(
            pool.map(
                lambda h: client.put(
                    "/api/v1/club/style", headers=h, json={"plate": number, "palette": "graphite"}
                ),
                [a, b],
            )
        )
    assert sorted(r.status_code for r in results) == [200, 409]
    client.post(f"/api/v1/people/{bid}/swipe", headers=a, json={"kind": "pass"})
    payload = {"request_id": str(uuid.uuid4())}
    for _ in range(2):
        assert client.post("/api/v1/swipes/undo", headers=a, json=payload).json()["id"] == bid
    assert client.get("/api/v1/club", headers=a).json()["credits"]["rewind"] == 9
    with engine.begin() as conn:
        conn.execute(
            update(ClubGrant)
            .where(ClubGrant.user_id == uuid.UUID(aid))
            .values(expires_at=datetime.now(UTC) - timedelta(seconds=1))
        )
    assert not client.get("/api/v1/club", headers=a).json()["active"]
    assert client.get("/api/v1/club", headers=a).json()["credits"]["rewind"] == 0


@pytest.mark.integration
def test_payment_is_idempotent_validated_and_revocable(verification_client):  # noqa: F811
    client, engine, settings = verification_client
    a, aid, _ = student(client, engine, settings, premium=False)
    oid = uuid.uuid4()
    charge = str(uuid.uuid4())
    with engine.begin() as conn:
        sender = conn.execute(
            select(User.telegram_id).where(User.id == uuid.UUID(aid))
        ).scalar_one()
        conn.execute(
            insert(ClubOrder).values(id=oid, user_id=uuid.UUID(aid), product="club", stars=100)
        )
    payment = {
        "invoice_payload": str(oid),
        "telegram_payment_charge_id": charge,
        "currency": "XTR",
        "total_amount": 100,
        "is_recurring": True,
        "subscription_expiration_date": int((datetime.now(UTC) + timedelta(days=30)).timestamp()),
    }
    event = {"message": {"from": {"id": sender}, "successful_payment": payment}}
    for _ in range(2):
        with engine.begin() as conn:
            apply_update(conn, event)
    assert client.get("/api/v1/club", headers=a).json()["credits"] == {
        "superlike": 3,
        "rewind": 10,
        "instant": 1,
    }
    with engine.begin() as conn:
        apply_update(conn, {"message": {"from": {"id": sender}, "refunded_payment": payment}})
    with engine.begin() as conn:
        apply_update(conn, event)
    assert not client.get("/api/v1/club", headers=a).json()["active"]


@pytest.mark.integration
def test_last_credit_race_and_rejected_receipt(verification_client):  # noqa: F811
    from fastapi import HTTPException

    client, engine, settings = verification_client
    a, aid, _ = student(client, engine, settings, premium=False)
    _, bid, _ = student(client, engine, settings, premium=False)
    _, cid, _ = student(client, engine, settings, premium=False)
    with engine.begin() as conn:
        conn.execute(
            insert(ClubGrant).values(
                charge_id=str(uuid.uuid4()),
                user_id=uuid.UUID(aid),
                product="superlike",
                superlike=1,
            )
        )
    with ThreadPoolExecutor(max_workers=2) as pool:
        results = list(
            pool.map(
                lambda target: client.post(
                    f"/api/v1/people/{target}/swipe", headers=a, json={"kind": "superlike"}
                ),
                [bid, cid],
            )
        )
    assert sorted(r.status_code for r in results) == [200, 402]
    with pytest.raises(HTTPException):
        with engine.begin() as conn:
            apply_update(
                conn,
                {
                    "message": {
                        "from": {"id": 1},
                        "successful_payment": {
                            "invoice_payload": str(uuid.uuid4()),
                            "telegram_payment_charge_id": "unissued",
                            "currency": "XTR",
                            "total_amount": 100,
                        },
                    }
                },
            )
    assert not client.get("/api/v1/club", headers=a).json()["active"]
