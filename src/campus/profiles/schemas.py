from datetime import UTC, date, datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

from campus.profiles.details import ProfileDetails


def age_on(born: date, today: date) -> int:
    return today.year - born.year - ((today.month, today.day) < (born.month, born.day))


class ProfileInput(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True, extra="forbid")
    details: ProfileDetails = Field(default_factory=ProfileDetails)
    display_name: str = Field(min_length=1, max_length=60)
    birth_date: date | None = None
    age: int | None = Field(default=None, ge=18, le=100, strict=True)
    university_name: str = Field(min_length=2, max_length=150)
    study_level: Literal["bachelor", "specialist", "master"] | None = None
    course: int = Field(ge=1, le=8, strict=True)
    bio: str = Field(default="", max_length=500)
    intent: Literal["dating", "friends", "open"] = "open"

    @field_validator("birth_date")
    @classmethod
    def adult_only(cls, value):
        if value is not None and not 18 <= age_on(value, datetime.now(UTC).date()) <= 100:
            raise ValueError("MSMA is for adults aged 18 or older")
        return value

    @model_validator(mode="after")
    def require_age(self):
        limits = {"bachelor": 4, "specialist": 5, "master": 2}
        if self.study_level and self.course > limits[self.study_level]:
            raise ValueError("Course does not match study level")
        if self.birth_date is None and self.age is None:
            raise ValueError("Age or date of birth required")
        if self.birth_date is not None and self.age is not None:
            if self.age != age_on(self.birth_date, datetime.now(UTC).date()):
                raise ValueError("Age conflicts with date of birth")
            # Keep one source of truth; a stored age must not stale a known birthday.
            self.age = None
        return self


class ProfileOutput(ProfileInput):
    visibility: Literal["private_draft", "students"] = "private_draft"
    university_verified: bool = False
    registration_complete: bool = False
