"""Simulator runtime configuration."""

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Configuration loaded from environment variables."""

    backend_ingest_url: str = "http://backend:8000/api/v1/ingest/telemetry"
    ingest_api_key: str = "dev-device-ingest-key"
    tick_interval_seconds: float = 2.0
    push_enabled: bool = True
    default_time_scale: float = 1.0
    cors_origins: list[str] = ["http://localhost:3000", "http://localhost:3001"]

    model_config = SettingsConfigDict(env_file=".env", extra="ignore")


settings = Settings()
