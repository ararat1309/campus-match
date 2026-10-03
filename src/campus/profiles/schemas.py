from datetime import UTC, date, datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator


def age_on(born: date, today: date) -> int:
    return today.year - born.year - ((today.month, today.day) < (born.month, born.day))


class ProfileInput(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True, extra="forbid")
    display_name: str = Field(min_length=1, max_length=60)
    birth_date: date
    university_name: str = Field(min_length=2, max_length=150)
    course: int = Field(ge=1, le=8, strict=True)
    bio: str = Field(default="", max_length=500)
    intent: Literal["dating", "friends", "open"] = "open"

    @field_validator("birth_date")
    @classmethod
    def adult_only(cls, value):
        if not 18 <= age_on(value, datetime.now(UTC).date()) <= 100:
            raise ValueError("MSMA is for adults aged 18 or older")
        return value


class ProfileOutput(ProfileInput):
    visibility: Literal["private_draft"] = "private_draft"
    university_verified: bool = False
