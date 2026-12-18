"""
Core configuration with Pydantic Settings.
Single source of truth for all settings.
"""
from pathlib import Path
from urllib.parse import urlparse

from pydantic import Field, field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Application settings loaded from environment."""

    model_config = SettingsConfigDict(
        env_file=Path(__file__).resolve().parents[2] / ".env",
        env_file_encoding="utf-8",
        extra="ignore",
        case_sensitive=False,
    )

    # Hindsight
    hindsight_api_key: str = Field(..., description="Hindsight API key")
    hindsight_base_url: str = Field(..., description="Hindsight base URL (e.g., https://api.hindsight.ai)")
    hindsight_bank_id: str = Field(..., description="Hindsight memory bank ID")
    hindsight_timeout: float = Field(120.0, description="Hindsight request timeout (seconds)")
    hindsight_max_retries: int = Field(3, description="Max retry attempts for Hindsight")

    # Groq
    groq_api_key: str | None = Field(None, description="Groq API key (starts with gsk_)")
    groq_model: str = Field("openai/gpt-oss-120b", description="Groq model to use")
    groq_temperature: float = Field(0.2, description="Groq temperature")
    groq_timeout: float = Field(60.0, description="Groq request timeout (seconds)")
    groq_max_retries: int = Field(2, description="Max retry attempts for Groq")

    # Database
    database_url: str | None = Field(None, description="PostgreSQL connection URL")

    # Security
    jwt_secret_key: str | None = Field(None, description="JWT signing secret")
    jwt_algorithm: str = Field("HS256", description="JWT algorithm")
    jwt_access_token_expire_minutes: int = Field(30, description="Access token expiry")
    api_rate_limit: int = Field(60, description="Requests per minute per IP")

    # Application
    app_name: str = Field("ResolveIQ", description="Application name")
    app_env: str = Field("development", description="Environment: development|staging|production")
    log_level: str = Field("INFO", description="Logging level")
    cors_origins: list[str] = Field(default_factory=list, description="Allowed CORS origins")

    @field_validator("hindsight_base_url")
    @classmethod
    def validate_hindsight_url(cls, v: str) -> str:
        parsed = urlparse(v)
        if parsed.scheme not in ("http", "https") or not parsed.netloc:
            raise ValueError("HINDSIGHT_BASE_URL must be a valid URL like https://api.hindsight.ai")
        return v.rstrip("/")

    @field_validator("groq_api_key")
    @classmethod
    def validate_groq_key(cls, v: str | None) -> str | None:
        if v and (not v.startswith("gsk_") or len(v) < 20):
            raise ValueError("GROQ_API_KEY must be a valid Groq key starting with 'gsk_'")
        return v

    @property
    def is_production(self) -> bool:
        return self.app_env.lower() == "production"


settings = Settings()