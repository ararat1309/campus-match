import json
import re
import secrets
from pathlib import Path
from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, Header, HTTPException
from pydantic import BaseModel, ConfigDict, Field, field_validator
from sqlalchemy import select, update
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.exc import IntegrityError

from campus.auth.dependencies import owner_dependency
from campus.billing.service import status
from campus.models import ClubStyle, User

STYLE_CATALOG = json.loads((Path(__file__).parents[1] / "data/club-styles.json").read_text())


class StyleInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    plate: str | None = Field(default=None, min_length=1, max_length=20)
    palette: str
    pattern: str = "solid"
    emoji: str | None = Field(default=None, max_length=64)

    @field_validator("palette", "pattern")
    @classmethod
    def known_style(cls, value, info):
        key = "palettes" if info.field_name == "palette" else "patterns"
        if value not in {item["id"] for item in STYLE_CATALOG[key]}:
            raise ValueError("Unknown profile style")
        return value

    @field_validator("emoji")
    @classmethod
    def emoji_only(cls, value):
        if value is None:
            return value
        # Emoji bases, modifiers, ZWJ/variation selectors, flags and keycaps.
        if not value or not any(ord(c) >= 0x2000 or c in "©®" for c in value):
            raise ValueError("Choose an emoji")
        if any(
            not (
                0x2190 <= ord(c) <= 0x2BFF
                or 0x1F000 <= ord(c) <= 0x1FAFF
                or 0xE0020 <= ord(c) <= 0xE007F
                or c in "‼⁉©®™〰〽㊗㊙️︎‍⃣0123456789#*"
            )
            for c in value
        ):
            raise ValueError("Use emoji only")
        return value


def build_billing_router(engine, settings, current_user):
    router = APIRouter()

    owner = owner_dependency(engine, current_user)

    @router.get("/club")
    def club(actor: Annotated[UUID, Depends(owner)]):
        with engine.connect() as conn:
            return {**status(conn, actor), "sales_enabled": False}

    @router.put("/club/style")
    def style(value: StyleInput, actor: Annotated[UUID, Depends(owner)]):
        plate = re.sub(r"\s", "", (value.plate or "").upper()).translate(
            str.maketrans("ABEKMHOPCTYX", "АВЕКМНОРСТУХ")
        )
        if plate and not re.fullmatch(
            r"[АВЕКМНОРСТУХ][0-9]{3}[АВЕКМНОРСТУХ]{2}(77|97|99|177|197|199|777|797|799)", plate
        ):
            raise HTTPException(422, "Use a Moscow club plate, for example А777АА777")
        with engine.begin() as conn:
            conn.execute(select(User.id).where(User.id == actor).with_for_update()).one()
            if not status(conn, actor)["active"]:
                raise HTTPException(402, "Club subscription required")
            old = (
                conn.execute(select(ClubStyle).where(ClubStyle.user_id == actor)).mappings().first()
            )
            if old and old["plate"] and plate and old["plate"] != plate:
                raise HTTPException(409, "Your plate is permanently reserved")
            values = dict(
                plate=(old["plate"] if old else None) or plate or None,
                palette=value.palette,
                pattern=value.pattern,
                emoji=(value.emoji or "✨") if value.pattern == "emoji" else None,
            )
            try:
                with conn.begin_nested():
                    if old:
                        conn.execute(
                            update(ClubStyle).where(ClubStyle.user_id == actor).values(**values)
                        )
                    else:
                        conn.execute(insert(ClubStyle).values(user_id=actor, **values))
            except IntegrityError as exc:
                raise HTTPException(409, "Plate already taken") from exc
            return status(conn, actor)

    @router.post("/bot/payments")
    def payment(update: dict, x_telegram_bot_api_secret_token: str | None = Header(default=None)):
        secret = settings.payment_webhook_secret.get_secret_value()
        if not secret or not secrets.compare_digest(secret, x_telegram_bot_api_secret_token or ""):
            raise HTTPException(403, "Invalid bot webhook")
        from campus.billing.telegram import apply_update

        with engine.begin() as conn:
            apply_update(conn, update)
        return {"ok": True}

    return router
