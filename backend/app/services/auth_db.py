"""Database store (SQLite locally, PostgreSQL/Supabase in cloud) and cryptographic auth helpers."""

from contextlib import contextmanager
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
import hashlib
import hmac
from pathlib import Path
import secrets
import sqlite3
from typing import Any, Iterator


@dataclass(frozen=True)
class UserRecord:
    id: int
    full_name: str
    email: str
    role: str
    created_at: str


@dataclass(frozen=True)
class AnalysisHistoryRecord:
    id: int
    user_id: int
    request_preview: str
    project_goal: str
    request_text: str
    confirmed_count: int
    unclear_count: int
    missing_count: int
    completeness_percentage: int
    analysis_json: str
    created_at: str
    updated_at: str
    workspace_state_json: str | None = None


@dataclass(frozen=True)
class HelpHistoryRecord:
    id: int
    user_id: int
    question: str
    answer: str
    grounded: bool
    sources_json: str
    created_at: str


class DuplicateAccountError(Exception):
    """Raised when registering an email that already exists."""


class InvalidCredentialsError(Exception):
    """Raised when login email or password does not match the database."""


def _utc_now() -> datetime:
    return datetime.now(timezone.utc)


def _hash_password(password: str, salt_hex: str | None = None) -> tuple[str, str]:
    salt_bytes = bytes.fromhex(salt_hex) if salt_hex else secrets.token_bytes(16)
    derived = hashlib.scrypt(
        password.encode("utf-8"),
        salt=salt_bytes,
        n=16384,
        r=8,
        p=1,
        dklen=32,
    )
    return salt_bytes.hex(), derived.hex()


def _hash_token(raw_token: str) -> str:
    return hashlib.sha256(raw_token.encode("utf-8")).hexdigest()


def _make_preview(text: str, max_len: int = 120) -> str:
    compact = " ".join(text.split())
    if len(compact) <= max_len:
        return compact
    return compact[: max_len - 3].rstrip() + "..."


def _normalize_postgres_url(raw_url: str) -> str:
    url = raw_url.strip()
    if url.startswith("postgres://"):
        url = "postgresql://" + url[len("postgres://") :]
    if "supabase" in url.lower() and "sslmode=" not in url.lower():
        sep = "&" if "?" in url else "?"
        url = f"{url}{sep}sslmode=require"
    return url


class AuthDatabase:
    """Thread-safe per-operation store supporting local SQLite or Supabase/PostgreSQL."""

    def __init__(self, db_path: Path | None = None, database_url: str = "") -> None:
        self.database_url = _normalize_postgres_url(database_url) if database_url.strip() else ""
        self.is_postgres = bool(self.database_url)
        self.db_path = db_path or Path("data/briefready.db")
        if not self.is_postgres:
            self.db_path.parent.mkdir(parents=True, exist_ok=True)
        self._init_schema()

    def _sql(self, query: str) -> str:
        return query.replace("?", "%s") if self.is_postgres else query

    @contextmanager
    def _connection(self) -> Iterator[Any]:
        if self.is_postgres:
            import psycopg
            from psycopg.rows import dict_row

            conn = psycopg.connect(
                self.database_url,
                row_factory=dict_row,
                connect_timeout=10,
            )
            try:
                yield conn
                conn.commit()
            except Exception:
                conn.rollback()
                raise
            finally:
                conn.close()
        else:
            conn = sqlite3.connect(self.db_path, timeout=10.0)
            conn.row_factory = sqlite3.Row
            conn.execute("PRAGMA foreign_keys = ON")
            try:
                yield conn
                conn.commit()
            except Exception:
                conn.rollback()
                raise
            finally:
                conn.close()

    def _init_schema(self) -> None:
        pk_type = "SERIAL PRIMARY KEY" if self.is_postgres else "INTEGER PRIMARY KEY AUTOINCREMENT"
        with self._connection() as conn:
            conn.execute(
                f"""
                CREATE TABLE IF NOT EXISTS users (
                    id {pk_type},
                    full_name TEXT NOT NULL,
                    email TEXT NOT NULL UNIQUE,
                    role TEXT NOT NULL DEFAULT 'Freelancer',
                    password_salt TEXT NOT NULL,
                    password_hash TEXT NOT NULL,
                    created_at TEXT NOT NULL
                )
                """
            )
            conn.execute(
                """
                CREATE TABLE IF NOT EXISTS sessions (
                    token_hash TEXT PRIMARY KEY,
                    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                    created_at TEXT NOT NULL,
                    expires_at TEXT NOT NULL
                )
                """
            )
            conn.execute(
                f"""
                CREATE TABLE IF NOT EXISTS analysis_history (
                    id {pk_type},
                    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                    request_preview TEXT NOT NULL,
                    project_goal TEXT NOT NULL,
                    request_text TEXT NOT NULL,
                    confirmed_count INTEGER NOT NULL,
                    unclear_count INTEGER NOT NULL,
                    missing_count INTEGER NOT NULL,
                    completeness_percentage INTEGER NOT NULL,
                    analysis_json TEXT NOT NULL,
                    created_at TEXT NOT NULL,
                    updated_at TEXT,
                    workspace_state_json TEXT
                )
                """
            )
            if self.is_postgres:
                conn.execute(
                    "ALTER TABLE analysis_history ADD COLUMN IF NOT EXISTS updated_at TEXT"
                )
                conn.execute(
                    "ALTER TABLE analysis_history ADD COLUMN IF NOT EXISTS workspace_state_json TEXT"
                )
            else:
                cols = {
                    row["name"]
                    for row in conn.execute("PRAGMA table_info(analysis_history)").fetchall()
                }
                if "updated_at" not in cols:
                    conn.execute("ALTER TABLE analysis_history ADD COLUMN updated_at TEXT")
                if "workspace_state_json" not in cols:
                    conn.execute(
                        "ALTER TABLE analysis_history ADD COLUMN workspace_state_json TEXT"
                    )
            conn.execute(
                "UPDATE analysis_history SET updated_at = created_at WHERE updated_at IS NULL"
            )
            conn.execute(
                f"""
                CREATE TABLE IF NOT EXISTS help_history (
                    id {pk_type},
                    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                    question TEXT NOT NULL,
                    answer TEXT NOT NULL,
                    grounded INTEGER NOT NULL DEFAULT 1,
                    sources_json TEXT NOT NULL,
                    created_at TEXT NOT NULL
                )
                """
            )
            conn.execute("CREATE INDEX IF NOT EXISTS idx_users_email ON users(email)")
            conn.execute(
                "CREATE INDEX IF NOT EXISTS idx_analysis_history_user_id ON analysis_history(user_id, id DESC)"
            )
            conn.execute(
                "CREATE INDEX IF NOT EXISTS idx_help_history_user_id ON help_history(user_id, id DESC)"
            )

    def create_user(
        self,
        *,
        full_name: str,
        email: str,
        password: str,
        role: str = "Freelancer",
    ) -> UserRecord:
        norm_email = email.strip().lower()
        salt_hex, pw_hash = _hash_password(password)
        now_iso = _utc_now().isoformat()
        cleaned_role = role.strip() or "Freelancer"

        try:
            with self._connection() as conn:
                if self.is_postgres:
                    row = conn.execute(
                        self._sql(
                            """
                            INSERT INTO users (full_name, email, role, password_salt, password_hash, created_at)
                            VALUES (?, ?, ?, ?, ?, ?)
                            RETURNING id
                            """
                        ),
                        (full_name.strip(), norm_email, cleaned_role, salt_hex, pw_hash, now_iso),
                    ).fetchone()
                    user_id = int(row["id"])
                else:
                    cur = conn.execute(
                        """
                        INSERT INTO users (full_name, email, role, password_salt, password_hash, created_at)
                        VALUES (?, ?, ?, ?, ?, ?)
                        """,
                        (full_name.strip(), norm_email, cleaned_role, salt_hex, pw_hash, now_iso),
                    )
                    user_id = int(cur.lastrowid)
        except Exception as exc:
            err_name = type(exc).__name__
            if isinstance(exc, sqlite3.IntegrityError) or err_name in {
                "UniqueViolation",
                "IntegrityError",
            }:
                raise DuplicateAccountError("An account with this email already exists.") from exc
            raise

        return UserRecord(
            id=user_id,
            full_name=full_name.strip(),
            email=norm_email,
            role=cleaned_role,
            created_at=now_iso,
        )

    def authenticate_user(self, *, email: str, password: str) -> UserRecord:
        norm_email = email.strip().lower()
        with self._connection() as conn:
            row = conn.execute(
                self._sql(
                    """
                    SELECT id, full_name, email, role, password_salt, password_hash, created_at
                    FROM users
                    WHERE email = ?
                    """
                ),
                (norm_email,),
            ).fetchone()

        if row is None:
            raise InvalidCredentialsError("No account found for this email.")

        _, candidate_hash = _hash_password(password, salt_hex=row["password_salt"])
        if not hmac.compare_digest(candidate_hash, row["password_hash"]):
            raise InvalidCredentialsError("Incorrect password.")

        return UserRecord(
            id=int(row["id"]),
            full_name=row["full_name"],
            email=row["email"],
            role=row["role"],
            created_at=row["created_at"],
        )

    def create_session(self, *, user_id: int, ttl_hours: int = 168) -> str:
        raw_token = secrets.token_urlsafe(32)
        token_hash = _hash_token(raw_token)
        now = _utc_now()
        expires = now + timedelta(hours=ttl_hours)

        with self._connection() as conn:
            conn.execute(
                self._sql(
                    """
                    INSERT INTO sessions (token_hash, user_id, created_at, expires_at)
                    VALUES (?, ?, ?, ?)
                    """
                ),
                (token_hash, user_id, now.isoformat(), expires.isoformat()),
            )
        return raw_token

    def get_user_by_token(self, raw_token: str) -> UserRecord | None:
        if not raw_token:
            return None
        token_hash = _hash_token(raw_token)
        now_iso = _utc_now().isoformat()

        with self._connection() as conn:
            row = conn.execute(
                self._sql(
                    """
                    SELECT u.id, u.full_name, u.email, u.role, u.created_at, s.expires_at
                    FROM sessions s
                    JOIN users u ON u.id = s.user_id
                    WHERE s.token_hash = ?
                    """
                ),
                (token_hash,),
            ).fetchone()

            if row is None:
                return None

            if row["expires_at"] <= now_iso:
                conn.execute(
                    self._sql("DELETE FROM sessions WHERE token_hash = ?"),
                    (token_hash,),
                )
                return None

        return UserRecord(
            id=int(row["id"]),
            full_name=row["full_name"],
            email=row["email"],
            role=row["role"],
            created_at=row["created_at"],
        )

    def revoke_session(self, raw_token: str) -> None:
        if not raw_token:
            return
        token_hash = _hash_token(raw_token)
        with self._connection() as conn:
            conn.execute(
                self._sql("DELETE FROM sessions WHERE token_hash = ?"),
                (token_hash,),
            )

    def update_user_profile(
        self,
        *,
        user_id: int,
        full_name: str,
        role: str,
    ) -> UserRecord | None:
        cleaned_name = full_name.strip()
        cleaned_role = role.strip() or "Freelancer"
        with self._connection() as conn:
            cur = conn.execute(
                self._sql("UPDATE users SET full_name = ?, role = ? WHERE id = ?"),
                (cleaned_name, cleaned_role, user_id),
            )
            if cur.rowcount == 0:
                return None
            row = conn.execute(
                self._sql(
                    "SELECT id, full_name, email, role, created_at FROM users WHERE id = ?"
                ),
                (user_id,),
            ).fetchone()
        if row is None:
            return None
        return UserRecord(
            id=int(row["id"]),
            full_name=row["full_name"],
            email=row["email"],
            role=row["role"],
            created_at=row["created_at"],
        )

    def save_analysis_history(
        self,
        *,
        user_id: int,
        request_text: str,
        project_goal: str,
        confirmed_count: int,
        unclear_count: int,
        missing_count: int,
        completeness_percentage: int,
        analysis_json: str,
    ) -> AnalysisHistoryRecord:
        preview = _make_preview(request_text)
        cleaned_goal = project_goal.strip() or "Client Project Brief"
        now_iso = _utc_now().isoformat()
        with self._connection() as conn:
            if self.is_postgres:
                row = conn.execute(
                    self._sql(
                        """
                        INSERT INTO analysis_history (
                            user_id, request_preview, project_goal, request_text,
                            confirmed_count, unclear_count, missing_count,
                            completeness_percentage, analysis_json, created_at, updated_at,
                            workspace_state_json
                        )
                        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL)
                        RETURNING id
                        """
                    ),
                    (
                        user_id,
                        preview,
                        cleaned_goal,
                        request_text,
                        confirmed_count,
                        unclear_count,
                        missing_count,
                        completeness_percentage,
                        analysis_json,
                        now_iso,
                        now_iso,
                    ),
                ).fetchone()
                entry_id = int(row["id"])
            else:
                cur = conn.execute(
                    """
                    INSERT INTO analysis_history (
                        user_id, request_preview, project_goal, request_text,
                        confirmed_count, unclear_count, missing_count,
                        completeness_percentage, analysis_json, created_at, updated_at,
                        workspace_state_json
                    )
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL)
                    """,
                    (
                        user_id,
                        preview,
                        cleaned_goal,
                        request_text,
                        confirmed_count,
                        unclear_count,
                        missing_count,
                        completeness_percentage,
                        analysis_json,
                        now_iso,
                        now_iso,
                    ),
                )
                entry_id = int(cur.lastrowid)

        return AnalysisHistoryRecord(
            id=entry_id,
            user_id=user_id,
            request_preview=preview,
            project_goal=cleaned_goal,
            request_text=request_text,
            confirmed_count=confirmed_count,
            unclear_count=unclear_count,
            missing_count=missing_count,
            completeness_percentage=completeness_percentage,
            analysis_json=analysis_json,
            created_at=now_iso,
            updated_at=now_iso,
            workspace_state_json=None,
        )

    def list_analysis_history(self, user_id: int, limit: int = 50) -> list[AnalysisHistoryRecord]:
        with self._connection() as conn:
            rows = conn.execute(
                self._sql(
                    """
                    SELECT id, user_id, request_preview, project_goal, request_text,
                           confirmed_count, unclear_count, missing_count,
                           completeness_percentage, analysis_json, created_at,
                           COALESCE(updated_at, created_at) AS updated_at,
                           workspace_state_json
                    FROM analysis_history
                    WHERE user_id = ?
                    ORDER BY id DESC
                    LIMIT ?
                    """
                ),
                (user_id, limit),
            ).fetchall()

        return [
            AnalysisHistoryRecord(
                id=int(r["id"]),
                user_id=int(r["user_id"]),
                request_preview=r["request_preview"],
                project_goal=r["project_goal"],
                request_text=r["request_text"],
                confirmed_count=int(r["confirmed_count"]),
                unclear_count=int(r["unclear_count"]),
                missing_count=int(r["missing_count"]),
                completeness_percentage=int(r["completeness_percentage"]),
                analysis_json=r["analysis_json"],
                created_at=r["created_at"],
                updated_at=r["updated_at"],
                workspace_state_json=r["workspace_state_json"],
            )
            for r in rows
        ]

    def update_analysis_workspace(
        self,
        *,
        user_id: int,
        entry_id: int,
        project_goal: str | None,
        workspace_state_json: str,
    ) -> AnalysisHistoryRecord | None:
        now_iso = _utc_now().isoformat()
        with self._connection() as conn:
            if project_goal and project_goal.strip():
                cur = conn.execute(
                    self._sql(
                        """
                        UPDATE analysis_history
                        SET project_goal = ?, workspace_state_json = ?, updated_at = ?
                        WHERE id = ? AND user_id = ?
                        """
                    ),
                    (project_goal.strip(), workspace_state_json, now_iso, entry_id, user_id),
                )
            else:
                cur = conn.execute(
                    self._sql(
                        """
                        UPDATE analysis_history
                        SET workspace_state_json = ?, updated_at = ?
                        WHERE id = ? AND user_id = ?
                        """
                    ),
                    (workspace_state_json, now_iso, entry_id, user_id),
                )
            if cur.rowcount == 0:
                return None

            row = conn.execute(
                self._sql(
                    """
                    SELECT id, user_id, request_preview, project_goal, request_text,
                           confirmed_count, unclear_count, missing_count,
                           completeness_percentage, analysis_json, created_at,
                           COALESCE(updated_at, created_at) AS updated_at,
                           workspace_state_json
                    FROM analysis_history
                    WHERE id = ? AND user_id = ?
                    """
                ),
                (entry_id, user_id),
            ).fetchone()

        if row is None:
            return None
        return AnalysisHistoryRecord(
            id=int(row["id"]),
            user_id=int(row["user_id"]),
            request_preview=row["request_preview"],
            project_goal=row["project_goal"],
            request_text=row["request_text"],
            confirmed_count=int(row["confirmed_count"]),
            unclear_count=int(row["unclear_count"]),
            missing_count=int(row["missing_count"]),
            completeness_percentage=int(row["completeness_percentage"]),
            analysis_json=row["analysis_json"],
            created_at=row["created_at"],
            updated_at=row["updated_at"],
            workspace_state_json=row["workspace_state_json"],
        )

    def delete_analysis_history_item(self, user_id: int, entry_id: int) -> bool:
        with self._connection() as conn:
            cur = conn.execute(
                self._sql("DELETE FROM analysis_history WHERE id = ? AND user_id = ?"),
                (entry_id, user_id),
            )
            return cur.rowcount > 0

    def save_help_history(
        self,
        *,
        user_id: int,
        question: str,
        answer: str,
        grounded: bool,
        sources_json: str,
    ) -> HelpHistoryRecord:
        now_iso = _utc_now().isoformat()
        with self._connection() as conn:
            if self.is_postgres:
                row = conn.execute(
                    self._sql(
                        """
                        INSERT INTO help_history (user_id, question, answer, grounded, sources_json, created_at)
                        VALUES (?, ?, ?, ?, ?, ?)
                        RETURNING id
                        """
                    ),
                    (user_id, question.strip(), answer, 1 if grounded else 0, sources_json, now_iso),
                ).fetchone()
                entry_id = int(row["id"])
            else:
                cur = conn.execute(
                    """
                    INSERT INTO help_history (user_id, question, answer, grounded, sources_json, created_at)
                    VALUES (?, ?, ?, ?, ?, ?)
                    """,
                    (user_id, question.strip(), answer, 1 if grounded else 0, sources_json, now_iso),
                )
                entry_id = int(cur.lastrowid)

        return HelpHistoryRecord(
            id=entry_id,
            user_id=user_id,
            question=question.strip(),
            answer=answer,
            grounded=grounded,
            sources_json=sources_json,
            created_at=now_iso,
        )

    def list_help_history(self, user_id: int, limit: int = 50) -> list[HelpHistoryRecord]:
        with self._connection() as conn:
            rows = conn.execute(
                self._sql(
                    """
                    SELECT id, user_id, question, answer, grounded, sources_json, created_at
                    FROM help_history
                    WHERE user_id = ?
                    ORDER BY id DESC
                    LIMIT ?
                    """
                ),
                (user_id, limit),
            ).fetchall()

        return [
            HelpHistoryRecord(
                id=int(r["id"]),
                user_id=int(r["user_id"]),
                question=r["question"],
                answer=r["answer"],
                grounded=bool(r["grounded"]),
                sources_json=r["sources_json"],
                created_at=r["created_at"],
            )
            for r in rows
        ]

    def clear_user_history(self, user_id: int) -> tuple[int, int]:
        with self._connection() as conn:
            a_cur = conn.execute(
                self._sql("DELETE FROM analysis_history WHERE user_id = ?"),
                (user_id,),
            )
            h_cur = conn.execute(
                self._sql("DELETE FROM help_history WHERE user_id = ?"),
                (user_id,),
            )
            return int(a_cur.rowcount), int(h_cur.rowcount)

    def get_user_query_counts(self, user_id: int) -> tuple[int, int]:
        with self._connection() as conn:
            a_row = conn.execute(
                self._sql("SELECT COUNT(*) AS total FROM analysis_history WHERE user_id = ?"),
                (user_id,),
            ).fetchone()
            h_row = conn.execute(
                self._sql("SELECT COUNT(*) AS total FROM help_history WHERE user_id = ?"),
                (user_id,),
            ).fetchone()
        return int(a_row["total"]), int(h_row["total"])
