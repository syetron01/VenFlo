"""
Application settings loaded from environment / .env file.
"""

from pydantic_settings import BaseSettings


class Settings(BaseSettings):
    DATABASE_URL: str = "postgresql://venflo:venflo@localhost:5432/venflo"
    DB_ECHO: bool = False

    FIREBASE_CREDENTIALS: str = ""        # path to service-account JSON
    GCS_BUCKET: str = "venflo-storage"
    GEMINI_API_KEY: str = ""

    JWT_SECRET: str = "change-me-in-production"
    JWT_ALGORITHM: str = "HS256"
    JWT_EXPIRE_MINUTES: int = 1440        # 24 hours

    ENV: str = "development"
    DEBUG: bool = True

    class Config:
        env_file = ".env"
        env_file_encoding = "utf-8"


settings = Settings()
