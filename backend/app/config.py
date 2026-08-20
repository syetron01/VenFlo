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
    OPENAI_API_KEY: str = ""

    # DEMO ONLY — fixed room size, as "WIDTHxDEPTH" in metres, returned by
    # venue capture when the scale came from the Estimate button. Set for
    # walkthroughs where the same photographs are used every time and the
    # measurement itself is not what is being shown.
    #
    # Leave EMPTY in any run whose output someone might act on: it makes
    # /capture/generate report a room nobody measured, and a room size drives
    # occupant load, required exits and every RA 9514 verdict downstream. Only
    # the estimated-scale path is affected; measuring a reference or tracing
    # the walls by hand still produces real numbers.
    DEMO_CAPTURE_DIMENSIONS: str = ""

    JWT_SECRET: str = "change-me-in-production"
    JWT_ALGORITHM: str = "HS256"
    JWT_EXPIRE_MINUTES: int = 1440        # 24 hours

    ENV: str = "development"
    DEBUG: bool = True

    class Config:
        env_file = ".env"
        env_file_encoding = "utf-8"


settings = Settings()
