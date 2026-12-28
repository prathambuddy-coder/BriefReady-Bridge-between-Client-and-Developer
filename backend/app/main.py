"""FastAPI entry point with database authentication, analyzer, and RAG help routes."""

import asyncio
from collections import defaultdict, deque
from datetime import datetime, timedelta, timezone
from functools import lru_cache
import json
import logging
import re
import time

from fastapi import Depends, FastAPI, File, HTTPException, Request, Response, UploadFile, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
import httpx

from .config import Settings, get_settings
from .schemas import (
    AnalysisHistoryEntry,
    AnalyzeRequest,
    AuthResponse,
    BriefAnalysisResponse,
    DeleteHistoryResponse,
    DocumentExtractResponse,
    ExportBriefRequest,
    HealthResponse,
    HelpHistoryEntry,
    HelpRequest,
    HelpResponse,
    LoginRequest,
    LogoutResponse,
    RegisterRequest,
    RegisterResponse,
    UpdateHistoryWorkspaceRequest,
    UpdateProfileRequest,
    UserHistoryResponse,
    UserPublic,
    WorkspaceState,
)
from .services.analyzer import AnalyzerError, analyze_client_request
from .services.auth_db import (
    AnalysisHistoryRecord,
    AuthDatabase,
    DuplicateAccountError,
    InvalidCredentialsError,
    UserRecord,
)
from .services.documents import DocumentExtractionError, extract_text_from_document
from .services.exporter import export_brief_docx, export_brief_pdf
from .services.rag_help import answer_help_question

logger = logging.getLogger("briefready.api")
if not logger.handlers:
    handler = logging.StreamHandler()
    handler.setFormatter(logging.Formatter("%(asctime)s [%(levelname)s] %(name)s: %(message)s"))
    logger.addHandler(handler)
logger.setLevel(logging.INFO)

_bearer_scheme = HTTPBearer(auto_error=False)


class InMemoryRateLimiter:
    """Simple sliding-window per-client rate limiter for local MVP protection."""

    def __init__(self) -> None:
        self._hits: dict[str, deque[float]] = defaultdict(deque)

    def check(self, key: str, max_requests: int, window_seconds: int) -> None:
        now = time.monotonic()
        bucket = self._hits[key]
        cutoff = now - window_seconds
        while bucket and bucket[0] < cutoff:
            bucket.popleft()
        if len(bucket) >= max_requests:
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail="Rate limit exceeded. Please wait briefly before retrying.",
            )
        bucket.append(now)

    def reset(self) -> None:
        self._hits.clear()


rate_limiter = InMemoryRateLimiter()


def enforce_rate_limit(
    request: Request,
    settings: Settings = Depends(get_settings),
) -> None:
    client_host = request.client.host if request.client else "local"
    rate_limiter.check(
        key=client_host,
        max_requests=settings.rate_limit_requests,
        window_seconds=settings.rate_limit_window_seconds,
    )


@lru_cache(maxsize=4)
def _get_auth_db_cached(db_path_str: str, database_url: str) -> AuthDatabase:
    from pathlib import Path

    return AuthDatabase(db_path=Path(db_path_str), database_url=database_url)


def _safe_filename(title: str, ext: str) -> str:
    slug = re.sub(r"[^a-zA-Z0-9_-]+", "-", title.strip().lower()).strip("-")
    base = slug[:64] or "briefready-brief"
    return f"{base}.{ext}"


def _history_record_to_entry(row: AnalysisHistoryRecord) -> AnalysisHistoryEntry:
    analysis = BriefAnalysisResponse.model_validate_json(row.analysis_json)
    analysis.history_id = row.id

    workspace_state: WorkspaceState | None = None
    if row.workspace_state_json:
        try:
            workspace_state = WorkspaceState.model_validate_json(row.workspace_state_json)
        except Exception:
            workspace_state = None

    unresolved_questions_count = (
        sum(1 for q in workspace_state.questions if not q.resolved)
        if workspace_state and workspace_state.questions
        else len(analysis.prioritized_questions)
    )
    identified_requirements_count = row.confirmed_count + row.unclear_count

    if row.missing_count == 0 and row.unclear_count == 0 and unresolved_questions_count == 0:
        analysis_status = "Completed"
    elif row.confirmed_count > 0 and (row.completeness_percentage >= 40 or row.unclear_count > 0 or unresolved_questions_count > 0):
        analysis_status = "Needs Clarification"
    else:
        analysis_status = "Incomplete"

    return AnalysisHistoryEntry(
        id=row.id,
        request_preview=row.request_preview,
        project_goal=row.project_goal,
        request_text=row.request_text,
        confirmed_count=row.confirmed_count,
        unclear_count=row.unclear_count,
        missing_count=row.missing_count,
        completeness_percentage=row.completeness_percentage,
        analysis_status=analysis_status,
        identified_requirements_count=identified_requirements_count,
        unresolved_questions_count=unresolved_questions_count,
        created_at=row.created_at,
        updated_at=row.updated_at,
        analysis=analysis,
        workspace_state=workspace_state,
    )


def _is_recent_iso(iso_str: str, days: int = 7) -> bool:
    try:
        parsed = datetime.fromisoformat(iso_str.replace("Z", "+00:00"))
        if parsed.tzinfo is None:
            parsed = parsed.replace(tzinfo=timezone.utc)
        return parsed >= datetime.now(timezone.utc) - timedelta(days=days)
    except ValueError:
        return False


def get_auth_db(settings: Settings = Depends(get_settings)) -> AuthDatabase:
    return _get_auth_db_cached(str(settings.auth_db_path), settings.database_url)


def _to_public_user(user: UserRecord) -> UserPublic:
    return UserPublic(
        id=user.id,
        full_name=user.full_name,
        email=user.email,
        role=user.role,
        created_at=user.created_at,
    )


def get_current_user(
    credentials: HTTPAuthorizationCredentials | None = Depends(_bearer_scheme),
    db: AuthDatabase = Depends(get_auth_db),
) -> UserRecord:
    if credentials is None or not credentials.credentials:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication required. Please sign in to continue.",
            headers={"WWW-Authenticate": "Bearer"},
        )
    user = db.get_user_by_token(credentials.credentials)
    if user is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Session expired or invalid. Please sign in again.",
            headers={"WWW-Authenticate": "Bearer"},
        )
    return user


def _extract_probe_models(
    payload: object,
    *,
    list_key: str,
    id_key: str,
) -> list[str] | None:
    """Validate probe JSON shape and extract model identifiers safely."""
    if not isinstance(payload, dict):
        return None
    entries = payload.get(list_key)
    if not isinstance(entries, list):
        return None

    models: list[str] = []
    for entry in entries:
        if not isinstance(entry, dict):
            return None
        model_id = entry.get(id_key)
        if isinstance(model_id, str) and model_id.strip():
            models.append(model_id.strip())
    return models


_PROBE_TOTAL_BUDGET_SECONDS = 1.8


async def probe_ollama(
    settings: Settings,
    http_client: httpx.AsyncClient | None = None,
) -> tuple[bool, list[str]]:
    """Probe the local Ollama daemon within a strict overall wall-clock budget."""
    owns_client = http_client is None
    client = http_client or httpx.AsyncClient(
        timeout=httpx.Timeout(connect=0.8, read=1.0, write=0.5, pool=0.5)
    )
    try:
        resp = await asyncio.wait_for(
            client.get(f"{settings.ollama_base_url}/api/tags"),
            timeout=_PROBE_TOTAL_BUDGET_SECONDS,
        )
        if resp.status_code != 200:
            return False, []
        models = _extract_probe_models(resp.json(), list_key="models", id_key="name")
        if models is None:
            return False, []
        return True, models
    except (httpx.HTTPError, asyncio.TimeoutError, ValueError, TypeError):
        return False, []
    finally:
        if owns_client:
            await client.aclose()


async def probe_adaption(
    settings: Settings,
    http_client: httpx.AsyncClient | None = None,
) -> tuple[bool, list[str]]:
    """Verify Adaption Labs API connectivity within a strict overall wall-clock budget."""
    if not settings.adaption_api_key:
        return False, []
    owns_client = http_client is None
    client = http_client or httpx.AsyncClient(
        timeout=httpx.Timeout(connect=0.8, read=1.0, write=0.5, pool=0.5)
    )
    try:
        resp = await asyncio.wait_for(
            client.get(
                f"{settings.adaption_base_url}/models",
                headers={"Authorization": f"Bearer {settings.adaption_api_key}"},
            ),
            timeout=_PROBE_TOTAL_BUDGET_SECONDS,
        )
        if resp.status_code != 200:
            return False, []
        models = _extract_probe_models(resp.json(), list_key="data", id_key="id")
        if models is None:
            return False, []
        return True, models
    except (httpx.HTTPError, asyncio.TimeoutError, ValueError, TypeError):
        return False, []
    finally:
        if owns_client:
            await client.aclose()


def create_app() -> FastAPI:
    settings = get_settings()
    app = FastAPI(
        title=settings.app_name,
        version=settings.app_version,
        description="BriefReady API with database-backed authentication, analyzer, and help service.",
    )

    app.add_middleware(
        CORSMiddleware,
        allow_origins=list(settings.allowed_origins),
        allow_credentials=False,
        allow_methods=["GET", "POST", "PATCH", "DELETE", "OPTIONS"],
        allow_headers=["Content-Type", "Authorization"],
    )

    @app.get("/api/health/live", tags=["system"])
    def health_liveness(
        active_settings: Settings = Depends(get_settings),
    ) -> dict[str, str]:
        """Fast platform liveness probe that never awaits upstream AI providers."""
        return {
            "status": "ok",
            "service": active_settings.app_name,
            "version": active_settings.app_version,
        }

    @app.get("/api/health", response_model=HealthResponse, tags=["system"])
    async def health_check(
        active_settings: Settings = Depends(get_settings),
        _db: AuthDatabase = Depends(get_auth_db),
    ) -> HealthResponse:
        if active_settings.llm_provider == "adaption":
            try:
                reachable, models = await asyncio.wait_for(
                    probe_adaption(active_settings),
                    timeout=_PROBE_TOTAL_BUDGET_SECONDS + 0.2,
                )
            except asyncio.TimeoutError:
                reachable, models = False, []
            logger.info("GET /api/health adaption_reachable=%s model_count=%d", reachable, len(models))
            return HealthResponse(
                status="ok",
                service=active_settings.app_name,
                version=active_settings.app_version,
                llm_mode="adaption_api",
                ollama_base_url=active_settings.adaption_base_url,
                ollama_model=active_settings.adaption_model,
                rag_ollama_model=active_settings.adaption_rag_model,
                ollama_reachable=reachable,
                available_models=models,
            )

        try:
            reachable, models = await asyncio.wait_for(
                probe_ollama(active_settings),
                timeout=_PROBE_TOTAL_BUDGET_SECONDS + 0.2,
            )
        except asyncio.TimeoutError:
            reachable, models = False, []
        logger.info("GET /api/health ollama_reachable=%s model_count=%d", reachable, len(models))
        return HealthResponse(
            status="ok",
            service=active_settings.app_name,
            version=active_settings.app_version,
            llm_mode="local_ollama",
            ollama_base_url=active_settings.ollama_base_url,
            ollama_model=active_settings.ollama_model,
            rag_ollama_model=active_settings.rag_ollama_model,
            ollama_reachable=reachable,
            available_models=models,
        )

    @app.post(
        "/api/auth/register",
        response_model=RegisterResponse,
        status_code=status.HTTP_201_CREATED,
        dependencies=[Depends(enforce_rate_limit)],
        tags=["auth"],
    )
    def register_account(
        payload: RegisterRequest,
        db: AuthDatabase = Depends(get_auth_db),
    ) -> RegisterResponse:
        try:
            user = db.create_user(
                full_name=payload.full_name,
                email=payload.email,
                password=payload.password,
                role=payload.role,
            )
        except DuplicateAccountError as exc:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="An account with this email already exists. Please sign in instead.",
            ) from exc

        logger.info("POST /api/auth/register user_id=%d role=%s", user.id, user.role)
        return RegisterResponse(
            user=_to_public_user(user),
            message="Account created successfully. Please sign in with your credentials.",
        )

    @app.post(
        "/api/auth/login",
        response_model=AuthResponse,
        dependencies=[Depends(enforce_rate_limit)],
        tags=["auth"],
    )
    def login_account(
        payload: LoginRequest,
        active_settings: Settings = Depends(get_settings),
        db: AuthDatabase = Depends(get_auth_db),
    ) -> AuthResponse:
        try:
            user = db.authenticate_user(email=payload.email, password=payload.password)
        except InvalidCredentialsError as exc:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Invalid email or password. Please check your credentials or create an account.",
            ) from exc

        token = db.create_session(
            user_id=user.id,
            ttl_hours=active_settings.session_ttl_hours,
        )
        logger.info("POST /api/auth/login user_id=%d", user.id)
        return AuthResponse(access_token=token, user=_to_public_user(user))

    @app.get("/api/auth/me", response_model=UserPublic, tags=["auth"])
    def get_me(current_user: UserRecord = Depends(get_current_user)) -> UserPublic:
        return _to_public_user(current_user)

    @app.patch("/api/auth/me", response_model=UserPublic, tags=["auth"])
    def update_me(
        payload: UpdateProfileRequest,
        current_user: UserRecord = Depends(get_current_user),
        db: AuthDatabase = Depends(get_auth_db),
    ) -> UserPublic:
        updated = db.update_user_profile(
            user_id=current_user.id,
            full_name=payload.full_name,
            role=payload.role,
        )
        if updated is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Account not found.",
            )
        logger.info("PATCH /api/auth/me user_id=%d", current_user.id)
        return _to_public_user(updated)

    @app.post("/api/auth/logout", response_model=LogoutResponse, tags=["auth"])
    def logout_account(
        credentials: HTTPAuthorizationCredentials | None = Depends(_bearer_scheme),
        db: AuthDatabase = Depends(get_auth_db),
    ) -> LogoutResponse:
        if credentials and credentials.credentials:
            db.revoke_session(credentials.credentials)
        return LogoutResponse(message="Signed out successfully.")

    @app.post(
        "/api/extract-document",
        response_model=DocumentExtractResponse,
        dependencies=[Depends(enforce_rate_limit)],
        tags=["analyzer"],
    )
    async def extract_document(
        file: UploadFile = File(...),
        current_user: UserRecord = Depends(get_current_user),
        active_settings: Settings = Depends(get_settings),
    ) -> DocumentExtractResponse:
        filename = file.filename or "uploaded_brief.txt"
        raw_bytes = await file.read()
        try:
            extracted_text, truncated, warning = extract_text_from_document(
                filename=filename,
                raw_bytes=raw_bytes,
                max_chars=active_settings.max_request_chars,
            )
        except DocumentExtractionError as exc:
            raise HTTPException(status_code=exc.status_code, detail=str(exc)) from exc

        logger.info(
            "POST /api/extract-document user_id=%d filename=%s chars=%d",
            current_user.id,
            filename,
            len(extracted_text),
        )
        return DocumentExtractResponse(
            filename=filename,
            extracted_text=extracted_text,
            char_count=len(extracted_text),
            truncated=truncated,
            warning=warning,
        )

    @app.post(
        "/api/analyze",
        response_model=BriefAnalysisResponse,
        dependencies=[Depends(enforce_rate_limit)],
        tags=["analyzer"],
    )
    async def analyze_request(
        payload: AnalyzeRequest,
        current_user: UserRecord = Depends(get_current_user),
        active_settings: Settings = Depends(get_settings),
        db: AuthDatabase = Depends(get_auth_db),
    ) -> BriefAnalysisResponse:
        # Privacy safeguard: log character length and user id only, never raw client text.
        logger.info(
            "POST /api/analyze user_id=%d char_len=%d model=%s",
            current_user.id,
            len(payload.request_text),
            active_settings.ollama_model,
        )
        try:
            result = await analyze_client_request(
                request_text=payload.request_text,
                settings=active_settings,
            )
        except AnalyzerError as exc:
            logger.warning("POST /api/analyze failed status=%d", exc.status_code)
            raise HTTPException(status_code=exc.status_code, detail=str(exc)) from exc

        saved = db.save_analysis_history(
            user_id=current_user.id,
            request_text=payload.request_text,
            project_goal=result.draft_brief.project_goal,
            confirmed_count=len(result.confirmed_items),
            unclear_count=len(result.unclear_items),
            missing_count=len(result.missing_items),
            completeness_percentage=result.completeness_summary.percentage,
            analysis_json=result.model_dump_json(),
        )
        result.history_id = saved.id
        return result

    @app.post(
        "/api/help",
        response_model=HelpResponse,
        dependencies=[Depends(enforce_rate_limit)],
        tags=["help"],
    )
    async def ask_help(
        payload: HelpRequest,
        current_user: UserRecord = Depends(get_current_user),
        active_settings: Settings = Depends(get_settings),
        db: AuthDatabase = Depends(get_auth_db),
    ) -> HelpResponse:
        logger.info(
            "POST /api/help user_id=%d question_len=%d view=%s",
            current_user.id,
            len(payload.question),
            payload.current_view or "unspecified",
        )
        try:
            result = await answer_help_question(
                question=payload.question,
                current_view=payload.current_view,
                settings=active_settings,
                brief_context=payload.brief_context,
            )
        except Exception as exc:
            logger.exception("POST /api/help service failure user_id=%d", current_user.id)
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="BriefReady Assistant is temporarily unavailable.",
            ) from exc

        db.save_help_history(
            user_id=current_user.id,
            question=payload.question,
            answer=result.answer,
            grounded=result.grounded,
            sources_json=json.dumps(result.sources),
        )
        return result

    @app.get("/api/history", response_model=UserHistoryResponse, tags=["history"])
    def get_user_history(
        current_user: UserRecord = Depends(get_current_user),
        db: AuthDatabase = Depends(get_auth_db),
    ) -> UserHistoryResponse:
        analysis_count, help_count = db.get_user_query_counts(current_user.id)
        raw_items = db.list_analysis_history(current_user.id)
        raw_help = db.list_help_history(current_user.id)

        items = [_history_record_to_entry(row) for row in raw_items]
        help_items = [
            HelpHistoryEntry(
                id=row.id,
                question=row.question,
                answer=row.answer,
                grounded=row.grounded,
                sources=json.loads(row.sources_json) if row.sources_json else [],
                created_at=row.created_at,
            )
            for row in raw_help
        ]
        completed_analyses = sum(1 for item in items if item.analysis_status == "Completed")
        pending_clarifications = sum(item.unresolved_questions_count for item in items)
        recently_updated_count = sum(1 for item in items if _is_recent_iso(item.updated_at))
        return UserHistoryResponse(
            total_queries=analysis_count + help_count,
            analysis_count=analysis_count,
            help_count=help_count,
            completed_analyses=completed_analyses,
            pending_clarifications=pending_clarifications,
            recently_updated_count=recently_updated_count,
            items=items,
            help_items=help_items,
        )

    @app.patch("/api/history/{entry_id}", response_model=AnalysisHistoryEntry, tags=["history"])
    def update_history_workspace(
        entry_id: int,
        payload: UpdateHistoryWorkspaceRequest,
        current_user: UserRecord = Depends(get_current_user),
        db: AuthDatabase = Depends(get_auth_db),
    ) -> AnalysisHistoryEntry:
        next_goal = (payload.project_title or payload.workspace_state.project_title or "").strip() or None
        updated = db.update_analysis_workspace(
            user_id=current_user.id,
            entry_id=entry_id,
            project_goal=next_goal,
            workspace_state_json=payload.workspace_state.model_dump_json(),
        )
        if updated is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Brief entry not found for your account.",
            )
        logger.info("PATCH /api/history/%d user_id=%d", entry_id, current_user.id)
        return _history_record_to_entry(updated)

    @app.post(
        "/api/export/pdf",
        dependencies=[Depends(enforce_rate_limit)],
        tags=["export"],
    )
    def export_brief_as_pdf(
        payload: ExportBriefRequest,
        current_user: UserRecord = Depends(get_current_user),
    ) -> Response:
        pdf_bytes = export_brief_pdf(payload)
        filename = _safe_filename(payload.project_title, "pdf")
        logger.info("POST /api/export/pdf user_id=%d bytes=%d", current_user.id, len(pdf_bytes))
        return Response(
            content=pdf_bytes,
            media_type="application/pdf",
            headers={"Content-Disposition": f'attachment; filename="{filename}"'},
        )

    @app.post(
        "/api/export/docx",
        dependencies=[Depends(enforce_rate_limit)],
        tags=["export"],
    )
    def export_brief_as_docx(
        payload: ExportBriefRequest,
        current_user: UserRecord = Depends(get_current_user),
    ) -> Response:
        docx_bytes = export_brief_docx(payload)
        filename = _safe_filename(payload.project_title, "docx")
        logger.info("POST /api/export/docx user_id=%d bytes=%d", current_user.id, len(docx_bytes))
        return Response(
            content=docx_bytes,
            media_type="application/vnd.openxmlformats-officedocument.wordprocessingml.document",
            headers={"Content-Disposition": f'attachment; filename="{filename}"'},
        )

    @app.delete("/api/history/{entry_id}", response_model=DeleteHistoryResponse, tags=["history"])
    def delete_history_entry(
        entry_id: int,
        current_user: UserRecord = Depends(get_current_user),
        db: AuthDatabase = Depends(get_auth_db),
    ) -> DeleteHistoryResponse:
        deleted = db.delete_analysis_history_item(current_user.id, entry_id)
        if not deleted:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="History entry not found for your account.",
            )
        return DeleteHistoryResponse(deleted_count=1, message="History entry removed.")

    @app.delete("/api/history", response_model=DeleteHistoryResponse, tags=["history"])
    def clear_history(
        current_user: UserRecord = Depends(get_current_user),
        db: AuthDatabase = Depends(get_auth_db),
    ) -> DeleteHistoryResponse:
        deleted_analyses, deleted_help = db.clear_user_history(current_user.id)
        return DeleteHistoryResponse(
            deleted_count=deleted_analyses + deleted_help,
            message="All saved history cleared for your account.",
        )

    return app


app = create_app()
