import re
import secrets
from typing import Annotated, Literal
from uuid import UUID

from fastapi import APIRouter, Depends, Header, HTTPException
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import select
from sqlalchemy.dialects.postgresql import insert

from campus.billing.service import status
from campus.models import ClubStyle, User


class StyleInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    plate: str = Field(min_length=1, max_length=20)
    palette: Literal["champagne", "graphite", "burgundy"]


def build_billing_router(engine, settings, current_user):
    router = APIRouter()

    def owner(authorization: str | None = Header(default=None)):
        with engine.connect() as conn:
            return current_user(conn, authorization)[0]

    @router.get("/club")
    def club(actor: Annotated[UUID, Depends(owner)]):
        with engine.connect() as conn:
            return {**status(conn, actor), "sales_enabled": False}

    @router.put("/club/style")
    def style(value: StyleInput, actor: Annotated[UUID, Depends(owner)]):
        plate = re.sub(r"\s", "", value.plate.upper()).translate(
            str.maketrans("ABEKMHOPCTYX", "АВЕКМНОРСТУХ")
        )
        if not re.fullmatch(
            r"[АВЕКМНОРСТУХ][0-9]{3}[АВЕКМНОРСТУХ]{2}(77|97|99|177|197|199|777|797|799)", plate
        ):
            raise HTTPException(422, "Use a Moscow club plate, for example А777АА777")
        with engine.begin() as conn:
            conn.execute(select(User.id).where(User.id == actor).with_for_update()).one()
            if not status(conn, actor)["active"]:
                raise HTTPException(402, "Club subscription required")
            old = conn.execute(
                select(ClubStyle.plate).where(ClubStyle.user_id == actor)
            ).scalar_one_or_none()
            if old and old != plate:
                raise HTTPException(409, "Your plate is permanently reserved")
            if not old:
                claimed = conn.execute(
                    insert(ClubStyle)
                    .values(user_id=actor, plate=plate, palette=value.palette)
                    .on_conflict_do_nothing()
                    .returning(ClubStyle.user_id)
                ).scalar_one_or_none()
                if not claimed:
                    raise HTTPException(409, "Plate already taken")
            else:
                from sqlalchemy import update

                conn.execute(
                    update(ClubStyle)
                    .where(ClubStyle.user_id == actor)
                    .values(palette=value.palette)
                )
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
