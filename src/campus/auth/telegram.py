import hashlib
import hmac
import json
import time
from urllib.parse import parse_qsl

from pydantic import BaseModel, ConfigDict, Field, ValidationError


class TelegramUser(BaseModel):
    model_config = ConfigDict(strict=True)
    id: int = Field(gt=0, lt=2**52)
    first_name: str = Field(max_length=256)


class InvalidTelegramData(ValueError):
    pass


def validate_init_data(raw: str, token: str, max_age: int = 300, *, now: int | None = None):
    """Validate Telegram's bot-token HMAC. Never trust initDataUnsafe."""
    if not token or not raw or len(raw) > 16384:
        raise InvalidTelegramData("Invalid credentials")
    try:
        pairs = parse_qsl(raw, keep_blank_values=True, strict_parsing=True, max_num_fields=32)
        fields = dict(pairs)
        if len(fields) != len(pairs):
            raise ValueError("Duplicate fields")
        supplied = fields.pop("hash")
        check = "\n".join(f"{key}={value}" for key, value in sorted(fields.items()))
        secret = hmac.digest(b"WebAppData", token.encode(), hashlib.sha256)
        expected = hmac.new(secret, check.encode(), hashlib.sha256).hexdigest()
        if not hmac.compare_digest(expected, supplied):
            raise ValueError("Signature mismatch")
        timestamp = int(fields["auth_date"])
        current = int(time.time()) if now is None else now
        if timestamp > current + 30 or current - timestamp > max_age:
            raise ValueError("Expired or future credentials")
        return TelegramUser.model_validate(json.loads(fields["user"]))
    except (ValueError, KeyError, TypeError, ValidationError) as exc:
        raise InvalidTelegramData("Invalid credentials") from exc
