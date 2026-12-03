import os
from dataclasses import dataclass, field
from pathlib import Path

from dotenv import load_dotenv

load_dotenv()

_DEFAULT_ORIGINS = ",".join([
    "http://127.0.0.1:8000", "http://localhost:8000",
    "http://127.0.0.1:5500", "http://localhost:5500",
    "http://127.0.0.1:5501", "http://localhost:5501",
])

# <project>/backend/app/core/config.py  ->  <project>/frontend
_DEFAULT_FRONTEND_DIR = Path(__file__).resolve().parents[3] / "frontend"


@dataclass
class Settings:
    app_name: str = os.getenv("APP_NAME", "NEXUS Logistics API")
    secret_key: str = os.getenv("SECRET_KEY", "dev-only-change-this-secret-key")
    access_token_expire_minutes: int = int(os.getenv("ACCESS_TOKEN_EXPIRE_MINUTES", "720"))
    database_url: str = os.getenv("DATABASE_URL", "sqlite:///./nexus.db")
    environment: str = os.getenv("ENVIRONMENT", "development")
    frontend_dir: Path = Path(os.getenv("FRONTEND_DIR", str(_DEFAULT_FRONTEND_DIR)))
    frontend_origins: list = field(default_factory=list)

    def __post_init__(self):
        raw = os.getenv("FRONTEND_ORIGINS", _DEFAULT_ORIGINS)
        self.frontend_origins = [x.strip() for x in raw.split(",") if x.strip()]


settings = Settings()
