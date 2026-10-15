"""Payment-provider independent entitlements. Mutations require the User row lock."""

from datetime import UTC, datetime

from fastapi import HTTPException
from sqlalchemy import or_, select, update

from campus.models import ClubGrant, ClubStyle

PRODUCTS = {
    "club": {"superlike": 3, "rewind": 10, "instant": 1},
    "superlike": {"superlike": 1},
    "rewind": {"rewind": 1},
    "instant": {"instant": 1},
}


def available(user_id):
    return (
        ClubGrant.user_id == user_id,
        ClubGrant.revoked.is_(False),
        or_(ClubGrant.expires_at.is_(None), ClubGrant.expires_at > datetime.now(UTC)),
    )


def status(conn, user_id):
    rows = conn.execute(select(ClubGrant.__table__).where(*available(user_id))).mappings().all()
    end = max(
        (r["expires_at"] for r in rows if r["product"] == "club" and r["expires_at"]), default=None
    )
    style = (
        conn.execute(
            select(ClubStyle.plate, ClubStyle.palette, ClubStyle.pattern, ClubStyle.emoji).where(
                ClubStyle.user_id == user_id
            )
        )
        .mappings()
        .first()
    )
    return {
        "active": end is not None,
        "expires_at": end.isoformat() if end else None,
        "credits": {k: sum(r[k] for r in rows) for k in ("superlike", "rewind", "instant")},
        "style": dict(style) if style else None,
    }


def consume(conn, user_id, kind):
    column = getattr(ClubGrant, kind)
    charge = conn.execute(
        select(ClubGrant.charge_id)
        .where(*available(user_id), column > 0)
        .order_by(ClubGrant.expires_at.asc().nulls_last(), ClubGrant.charge_id)
        .limit(1)
    ).scalar_one_or_none()
    if not charge:
        raise HTTPException(402, "Club credit required")
    conn.execute(update(ClubGrant).where(ClubGrant.charge_id == charge).values({kind: column - 1}))
