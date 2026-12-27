"""Environment configuration for the BriefReady backend."""

from functools import lru_cache
import os
from dataclasses import dataclass
from pathlib import Path
from dotenv import load_dotenv

_BACKEND_DIR = Path(__file__).resolve().parent.parent
_PROJECT_ROOT = _BACKEND_DIR.parent
load_dotenv(_BACKEND_DIR / ".env")


def _parse_csv(raw: str) -> tuple[str, ...]:
    return tuple(item.strip() for item in raw.split(",") if item.strip())


@dataclass(frozen=True)
class Settings:
    """Application settings loaded from environment variables."""

    app_name: str = "BriefReady API"
    app_version: str = "0.4.0-phase4"
    ollama_base_url: str = os.getenv("OLLAMA_BASE_URL", "http://localhost:11434").rstrip("/")
    ollama_model: str = os.getenv("OLLAMA_MODEL", "qwen2.5:3b")
    ollama_timeout_seconds: float = float(os.getenv("OLLAMA_TIMEOUT_SECONDS", "180"))
    rag_docs_dir: Path = Path(os.getenv("RAG_DOCS_DIR", str(_PROJECT_ROOT / "docs" / "help")))
    rag_ollama_model: str = os.getenv("RAG_OLLAMA_MODEL", "llama3.2:3b")
    rag_embed_model: str = os.getenv("RAG_EMBED_MODEL", "all-MiniLM-L6-v2")
    rag_top_k: int = int(os.getenv("RAG_TOP_K", "3"))
    rag_min_similarity: float = float(os.getenv("RAG_MIN_SIMILARITY", "0.35"))
    auth_db_path: Path = (
        Path(os.getenv("AUTH_DB_PATH"))
        if os.getenv("AUTH_DB_PATH") and Path(os.getenv("AUTH_DB_PATH", "")).is_absolute()
        else _BACKEND_DIR / os.getenv("AUTH_DB_PATH", "data/briefready.db")
    )
    session_ttl_hours: int = int(os.getenv("SESSION_TTL_HOURS", "168"))
    min_request_chars: int = int(os.getenv("MIN_REQUEST_CHARS", "20"))
    max_request_chars: int = int(os.getenv("MAX_REQUEST_CHARS", "6000"))
    rate_limit_requests: int = int(os.getenv("RATE_LIMIT_REQUESTS", "30"))
    rate_limit_window_seconds: int = int(os.getenv("RATE_LIMIT_WINDOW_SECONDS", "60"))
    allowed_origins: tuple[str, ...] = _parse_csv(
        os.getenv("ALLOWED_ORIGINS", "http://localhost:5173,http://127.0.0.1:5173")
    )


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    """Return cached runtime settings."""
    return Settings()
