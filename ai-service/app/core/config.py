from functools import lru_cache
from typing import Literal

from pydantic import Field, SecretStr
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")

    environment: Literal["development", "test", "production"] = "development"
    log_level: Literal["CRITICAL", "ERROR", "WARNING", "INFO", "DEBUG"] = "INFO"

    internal_api_key: SecretStr = Field(min_length=32)

    mongodb_uri: SecretStr = Field(min_length=1)
    mongodb_db_name: str = "xyvorine"

    gemini_api_key: SecretStr = Field(min_length=1)
    gemini_chat_model: str = "gemini-3.8-flash"
    gemini_embedding_model: str = "gemini-embedding-001"
    embedding_dimensions: int = Field(default=768, ge=128, le=3072)

    # Document processing limits, per opportunity.
    max_documents: int = Field(default=10, ge=1)
    max_document_bytes: int = Field(default=20 * 1024 * 1024, ge=1024)
    max_document_pages: int = Field(default=300, ge=1)
    max_chunks: int = Field(default=600, ge=1)
    download_timeout_seconds: float = Field(default=30, gt=0)

    @property
    def is_production(self) -> bool:
        return self.environment == "production"

    @property
    def is_test(self) -> bool:
        return self.environment == "test"


@lru_cache
def get_settings() -> Settings:
    return Settings()
