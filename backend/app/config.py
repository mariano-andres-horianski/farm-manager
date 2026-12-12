"""Backend runtime configuration."""

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Configuration loaded from environment variables."""

    database_url: str = "postgresql+asyncpg://agripulse:agripulse_dev@db:5432/agripulse"
    db_enabled: bool = True
    redis_url: str = "redis://redis:6379/0"
    simulator_base_url: str = "http://simulator:8001"
    ingest_api_key: str = "dev-device-ingest-key"
    jwt_secret: str = "dev-change-me-in-production"
    cors_origins: list[str] = ["http://localhost:3000", "http://localhost:3001"]

    model_config = SettingsConfigDict(env_file=".env", extra="ignore")


settings = Settings()
