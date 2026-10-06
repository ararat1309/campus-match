from pathlib import Path
from typing import Literal

from pydantic import Field, SecretStr
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_prefix="CAMPUS_", env_file=".env", extra="ignore")
    environment: Literal["development", "test", "staging", "production"] = "development"
    database_url: SecretStr = SecretStr("postgresql+psycopg://campus:campus@localhost:5432/campus")
    telegram_bot_token: SecretStr = SecretStr("")
    payment_webhook_secret: SecretStr = SecretStr("")
    verification_directory: Path = Path(".private-verification")
    profile_photo_directory: Path = Path(".private-profile-photos")
    auth_max_age_seconds: int = Field(default=300, ge=30, le=3600)
