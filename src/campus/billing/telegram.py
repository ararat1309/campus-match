"""Trusted Telegram webhook adapter. No client or invoice-closed callback grants access.

Invoice creation/sales remain disabled until prices and payment support are configured.
Only server-created orders can be fulfilled. Recurring Club periods follow Telegram expiry.
"""

from datetime import UTC, datetime
from uuid import UUID

from fastapi import HTTPException
from sqlalchemy import select
from sqlalchemy.dialects.postgresql import insert

from campus.billing.service import PRODUCTS
from campus.models import ClubGrant, ClubOrder, User


def apply_update(conn, update_data):
    message = update_data.get("message", {})
    payment = message.get("successful_payment") or message.get("refunded_payment")
    if not payment:
        return
    try:
        order_id = UUID(payment["invoice_payload"])
        charge = payment["telegram_payment_charge_id"]
        sender = message["from"]["id"]
        if not isinstance(charge, str) or not 1 <= len(charge) <= 200:
            raise ValueError
        order = (
            conn.execute(select(ClubOrder.__table__).where(ClubOrder.id == order_id))
            .mappings()
            .one_or_none()
        )
        if not order:
            raise ValueError
        identity = conn.execute(
            select(User.telegram_id).where(User.id == order["user_id"]).with_for_update()
        ).scalar_one()
        if (
            identity != sender
            or payment["currency"] != "XTR"
            or payment["total_amount"] != order["stars"]
        ):
            raise ValueError
        if "refunded_payment" in message:
            # Tombstone also handles a refund delivered before the successful update.
            conn.execute(
                insert(ClubGrant)
                .values(
                    charge_id=charge,
                    user_id=order["user_id"],
                    product=order["product"],
                    revoked=True,
                )
                .on_conflict_do_update(index_elements=[ClubGrant.charge_id], set_={"revoked": True})
            )
            return
        expires = None
        if order["product"] == "club":
            expires = datetime.fromtimestamp(payment["subscription_expiration_date"], UTC)
            if not payment.get("is_recurring"):
                raise ValueError
        conn.execute(
            insert(ClubGrant)
            .values(
                charge_id=charge,
                user_id=order["user_id"],
                product=order["product"],
                expires_at=expires,
                **PRODUCTS[order["product"]],
            )
            .on_conflict_do_nothing()
        )
    except (KeyError, ValueError, TypeError, OverflowError):
        raise HTTPException(422, "Payment does not match a server order") from None
