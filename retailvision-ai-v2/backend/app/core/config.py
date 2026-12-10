from pathlib import Path

from pydantic_settings import BaseSettings, SettingsConfigDict

PROJECT_ROOT = Path(__file__).resolve().parents[3]
BACKEND_DIR = Path(__file__).resolve().parents[2]


class Settings(BaseSettings):
    """Application settings loaded from environment variables or .env."""

    model_config = SettingsConfigDict(
        env_file=str(PROJECT_ROOT / ".env"),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    APP_NAME: str = "RetailVision AI"
    APP_VERSION: str = "2.0.0"
    APP_ENV: str = "development"
    APP_DEBUG: bool = False

    SECRET_KEY: str = "retailvision-ai-local-dev-secret-key-change-in-prod-2026"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 720
    ADMIN_USERNAME: str = "admin"
    ADMIN_PASSWORD: str = "RetailVision@2026"

    DATABASE_URL: str = f"sqlite:///{(PROJECT_ROOT / 'storage' / 'retailvision.db').as_posix()}"
    CORS_ORIGINS: str = "http://localhost:5173,http://127.0.0.1:5173,http://localhost:3000"

    MODEL_PATH: str = str(PROJECT_ROOT / "models" / "best.pt")
    FALLBACK_MODEL_PATH: str = str(PROJECT_ROOT / "models" / "yolov8n.pt")
    SAMPLES_DIR: str = str(PROJECT_ROOT / "samples")
    STORAGE_DIR: str = str(PROJECT_ROOT / "storage")
    DATA_YAML_PATH: str = str(PROJECT_ROOT / "data" / "dataset.yaml")

    MAX_UPLOAD_MB: int = 15

    @property
    def cors_origins_list(self) -> list[str]:
        return [origin.strip() for origin in self.CORS_ORIGINS.split(",") if origin.strip()]

    @property
    def storage_path(self) -> Path:
        p = Path(self.STORAGE_DIR)
        if not p.is_absolute():
            p = (BACKEND_DIR / p).resolve()
        return p

    @property
    def uploads_path(self) -> Path:
        return self.storage_path / "uploads"

    @property
    def annotated_path(self) -> Path:
        return self.storage_path / "annotated"

    @property
    def reports_path(self) -> Path:
        return self.storage_path / "reports"

    @property
    def samples_path(self) -> Path:
        p = Path(self.SAMPLES_DIR)
        if not p.is_absolute():
            p = (BACKEND_DIR / p).resolve()
        return p

    @property
    def model_file_path(self) -> Path:
        p = Path(self.MODEL_PATH)
        if not p.is_absolute():
            p = (BACKEND_DIR / p).resolve()
        return p

    @property
    def fallback_model_file_path(self) -> Path:
        p = Path(self.FALLBACK_MODEL_PATH)
        if not p.is_absolute():
            p = (BACKEND_DIR / p).resolve()
        return p


settings = Settings()
