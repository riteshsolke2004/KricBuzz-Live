from functools import lru_cache
from pathlib import Path
from typing import List
from pydantic_settings import BaseSettings, SettingsConfigDict


BASE_DIR = Path(__file__).resolve().parents[2]


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=str(BASE_DIR / ".env"),
        env_file_encoding="utf-8",
        extra="ignore",
        case_sensitive=False,
    )

    app_name: str = "CricketLive"
    app_env: str = "development"
    debug: bool = True
    host: str = "0.0.0.0"
    port: int = 8000

    # MongoDB
    mongodb_uri: str = "mongodb://localhost:27017"
    mongodb_db: str = "cricketlive"

    # Security
    jwt_secret_key: str = "dev-only-cricketlive-secret-key-change-in-production-2026"
    jwt_algorithm: str = "HS256"
    jwt_access_token_expire_minutes: int = 1440

    # CORS
    cors_origins: str = "http://localhost:5173,http://127.0.0.1:5173"

    # AI Integration
    ai_provider: str = "auto"  # gemini | groq | auto
    gemini_api_key: str = ""
    gemini_model: str = "gemini-2.0-flash"
    groq_api_key: str = ""
    groq_model: str = "openai/gpt-oss-20b"

    # Chat Moderation & Rate Limiting
    chat_rate_limit_max: int = 5
    chat_rate_limit_window_seconds: int = 10
    chat_max_length: int = 500

    # Data Source / Live Cricket Feed (CricketData.org)
    data_source: str = "hybrid"  # simulator | live | hybrid
    cricketdata_api_key: str = ""
    cricketdata_base_url: str = "https://api.cricapi.com/v1"
    cricketdata_sync_enabled: bool = False  # Keep false on free tier (100 hits/day)
    cricketdata_sync_interval_seconds: int = 600
    cricketdata_daily_budget: int = 90

    # Optional Redis (for multi-instance WebSocket Pub/Sub scaling)
    redis_url: str = ""

    # Always-live looping Demo Match Simulator (`id = "demo"`)
    demo_simulator_enabled: bool = True
    demo_ball_interval_seconds: float = 2.5

    # Seed Admin defaults
    seed_admin_email: str = "admin@cricketlive.com"
    seed_admin_username: str = "admin"
    seed_admin_password: str = "Admin@Cricket2026"

    @property
    def cors_origins_list(self) -> List[str]:
        return [o.strip() for o in self.cors_origins.split(",") if o.strip()]

    @property
    def has_gemini(self) -> bool:
        return bool(self.gemini_api_key.strip())

    @property
    def has_groq(self) -> bool:
        return bool(self.groq_api_key.strip())

    @property
    def has_cricketdata(self) -> bool:
        return bool(self.cricketdata_api_key.strip())


@lru_cache
def get_settings() -> Settings:
    return Settings()
