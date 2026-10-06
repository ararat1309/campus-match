import json
from pathlib import Path
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator

DATA = Path(__file__).parents[1] / "data"
LANGUAGES = {item["id"] for item in json.loads((DATA / "languages.json").read_text())}
VENUES = {item["id"] for item in json.loads((DATA / "venues.json").read_text())}


class ProfileDetails(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    languages: list[str] = Field(default_factory=list, max_length=15)
    zodiac: (
        Literal[
            "aries",
            "taurus",
            "gemini",
            "cancer",
            "leo",
            "virgo",
            "libra",
            "scorpio",
            "sagittarius",
            "capricorn",
            "aquarius",
            "pisces",
        ]
        | None
    ) = None
    pets: list[Literal["none", "cat", "dog", "bird", "fish", "rodent", "reptile", "other"]] = Field(
        default_factory=list, max_length=8
    )
    height_cm: int | None = Field(default=None, ge=40, le=260, strict=True)
    weight_kg: int | None = Field(default=None, ge=20, le=400, strict=True)
    body_type: Literal["slim", "average", "athletic", "curvy"] | None = None
    smoking: Literal["never", "sometimes", "yes", "quitting"] | None = None
    alcohol: Literal["never", "sometimes", "company"] | None = None
    venues: list[str] = Field(default_factory=list, max_length=15)

    @field_validator("languages", "venues")
    @classmethod
    def known_choices(cls, value, info):
        allowed = LANGUAGES if info.field_name == "languages" else VENUES
        if len(set(value)) != len(value) or not set(value) <= allowed:
            raise ValueError("Unknown or duplicate choices")
        return value

    @field_validator("pets")
    @classmethod
    def consistent_pets(cls, value):
        if len(set(value)) != len(value) or ("none" in value and len(value) > 1):
            raise ValueError("Conflicting pet choices")
        return value
