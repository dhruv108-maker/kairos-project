from functools import lru_cache

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")

    kairos_api_key: str = ""
    kairos_cors_origins: str = "http://localhost:5173"
    griffin_enabled: bool = False
    griffin_base_url: str = ""
    griffin_api_key: str = ""
    griffin_model_id: str = "griffin-gstm2-mini-500m"
    griffin_connect_timeout_seconds: float = 5.0
    griffin_read_timeout_seconds: float = 120.0

    @property
    def cors_origins(self) -> list[str]:
        return [origin.strip() for origin in self.kairos_cors_origins.split(",") if origin.strip()]


@lru_cache
def get_settings() -> Settings:
    return Settings()
