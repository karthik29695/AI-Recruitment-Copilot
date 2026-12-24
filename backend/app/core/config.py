import os
from pydantic_settings import BaseSettings
from typing import List

BACKEND_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
DEFAULT_DB_PATH = os.path.join(BACKEND_DIR, "recruitment_copilot.db").replace("\\", "/")
DEFAULT_ENV_PATH = os.path.join(BACKEND_DIR, ".env")
DEFAULT_VECTOR_DIR = os.path.join(BACKEND_DIR, "vector_store")
DEFAULT_VOICE_UPLOAD_DIR = os.path.join(BACKEND_DIR, "uploads", "voice")

class Settings(BaseSettings):
    PROJECT_NAME: str = "AI Recruitment Copilot"
    API_V1_STR: str = "/api/v1"
    SECRET_KEY: str = "infosys-springboard-ai-recruitment-copilot-secret-key-2026"
    ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 60 * 24  # 24 hours
    DATABASE_URL: str = f"sqlite:///{DEFAULT_DB_PATH}"
    VECTOR_STORE_DIR: str = DEFAULT_VECTOR_DIR
    VOICE_UPLOAD_DIR: str = DEFAULT_VOICE_UPLOAD_DIR

    # Embedding model (Milestone 2)
    EMBEDDING_MODEL_NAME: str = "all-MiniLM-L6-v2"

    # Primary LLM: Azure OpenAI
    AZURE_OPENAI_API_KEY: str = ""
    AZURE_OPENAI_ENDPOINT: str = ""
    AZURE_OPENAI_DEPLOYMENT: str = "gpt-4o-mini"
    AZURE_OPENAI_API_VERSION: str = "2024-08-01-preview"

    # Fallback LLM: Google AI Studio (Gemini)
    GEMINI_API_KEY: str = ""
    GEMINI_MODEL: str = "gemini-3.8-flash"

    # Rate Limiting & LLM Token Protection
    RATE_LIMIT_ENABLED: bool = True
    RATE_LIMIT_GENERAL_PER_MIN: int = 120
    RATE_LIMIT_AI_PER_MIN: int = 15
    LLM_MAX_CALLS_PER_MIN: int = 15
    LLM_MAX_CALLS_PER_HOUR: int = 200
    LLM_CACHE_TTL_SECONDS: int = 300

    CORS_ORIGINS: List[str] = [
        "http://localhost:5173",
        "http://127.0.0.1:5173",
        "http://localhost:3000",
        "http://127.0.0.1:3000"
    ]

    class Config:
        env_file = DEFAULT_ENV_PATH
        case_sensitive = True
        extra = "ignore"

settings = Settings()
