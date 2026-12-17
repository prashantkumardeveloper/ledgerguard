from pathlib import Path
from typing import List
from pydantic_settings import BaseSettings, SettingsConfigDict


ROOT_DIR = Path(__file__).resolve().parents[3]
BACKEND_DIR = Path(__file__).resolve().parents[2]


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=str(BACKEND_DIR / ".env"),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    APP_NAME: str = "LedgerGuard"
    APP_ENV: str = "development"
    DEBUG: bool = True
    API_V1_PREFIX: str = "/api/v1"

    # Supports PostgreSQL (postgresql+psycopg://...) and local SQLite dev fallback
    DATABASE_URL: str = f"sqlite:///{(BACKEND_DIR / 'ledgerguard.db').as_posix()}"
    REDIS_URL: str = "redis://localhost:6379/0"

    JWT_SECRET_KEY: str = "ledgerguard-dev-jwt-secret-change-in-production-64bytes-min"
    JWT_ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 720

    CORS_ORIGINS: str = "http://localhost:3000,http://127.0.0.1:3000"

    SEED_DEMO_DATA: bool = True
    DEFAULT_MODEL_REVIEW_BUDGET: float = 0.15

    ML_ARTIFACTS_DIR: str = str(ROOT_DIR / "ml" / "artifacts")

    @property
    def cors_origins_list(self) -> List[str]:
        return [origin.strip() for origin in self.CORS_ORIGINS.split(",") if origin.strip()]

    @property
    def is_sqlite(self) -> bool:
        return self.DATABASE_URL.startswith("sqlite")


settings = Settings()
