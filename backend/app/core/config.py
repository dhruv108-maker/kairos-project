import os
from pathlib import Path
from functools import lru_cache

from pydantic import SecretStr
from pydantic_settings import BaseSettings, SettingsConfigDict


REPOSITORY_ROOT = Path(__file__).resolve().parents[3]
ENVIRONMENT = os.getenv("ENVIRONMENT", "development").lower()

if ENVIRONMENT in {"production", "prod"}:
    # Production secrets are supplied by the process environment or this file.
    ENV_FILES: str | tuple[str, ...] = str(REPOSITORY_ROOT / ".env.production")
else:
    # Load shared local defaults first, then allow machine-specific overrides.
    # Pydantic merges these files in order; later files take precedence.
    ENV_FILES = (
        str(REPOSITORY_ROOT / ".env"),
        str(REPOSITORY_ROOT / ".env.local"),
    )


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=ENV_FILES,
        env_file_encoding="utf-8",
        extra="ignore",
        case_sensitive=False,
    )

    APP_NAME: str = "Kairos API"
    API_V1_PREFIX: str = "/api/v1"
    ENVIRONMENT: str = "development"
    DEBUG: bool = False

    DB_HOST: str
    DB_PORT: int = 3306
    DB_USER: str
    DB_PASSWORD: SecretStr
    DB_NAME: str = "kairos"

    SQL_ECHO: bool = False
    DB_POOL_SIZE: int = 5
    DB_MAX_OVERFLOW: int = 10
    DB_POOL_RECYCLE_SECONDS: int = 1800
    DB_POOL_TIMEOUT_SECONDS: int = 30
    DB_CONNECT_TIMEOUT_SECONDS: int = 10
    DB_READ_TIMEOUT_SECONDS: int = 30
    DB_WRITE_TIMEOUT_SECONDS: int = 30

    VPS_STORAGE_PATH: Path = Path("./var/kairos/storage")
    FRONTEND_URL: str = "http://localhost:5173"

    RESEND_API_KEY: SecretStr | None = None
    RESEND_FROM_EMAIL: str | None = None
    MAIL_FROM_NAME: str = "Kairos"

    # Backend-only Verifico OCR credentials. Both lowercase and uppercase
    # variable names are accepted because settings are case-insensitive.
    # Never expose this value in frontend variables or logs.
    VERIFICO_BASE_URL: str = "https://api.theverifico.com"
    VERIFICO_API: SecretStr | None = None
    # OCR is an external document-processing operation and requires explicit opt-in.
    # A configured key alone must not silently enable document uploads.
    VERIFICO_OCR_ENABLED: bool = False

    # Griffin remains disabled by default. Enable only after the generic
    # inference host and full Academic API host are deployed and verified.
    GRIFFIN_ENABLED: bool = False
    GRIFFIN_PROVIDER: str = "disabled"
    GRIFFIN_BASE_URL: str | None = None
    # Full Griffin Academic API host. Keep separate when inference and evaluation are deployed independently.
    GRIFFIN_EVALUATION_BASE_URL: str | None = None
    GRIFFIN_MODEL_ID: str | None = None
    GRIFFIN_CONNECT_TIMEOUT_SECONDS: float = 5.0
    GRIFFIN_READ_TIMEOUT_SECONDS: float = 120.0
    GRIFFIN_MAX_RETRIES: int = 2
    GRIFFIN_JOB_MATCHING_ENABLED: bool = False
    GRIFFIN_REPORT_EVALUATION_ENABLED: bool = False

    JWT_SECRET_KEY: SecretStr
    JWT_ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 30
    # Fixed absolute lifetime for a login session; refresh rotates credentials but never extends this deadline.
    SESSION_LIFETIME_SECONDS: int = 604800


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    return Settings()


settings = get_settings()
