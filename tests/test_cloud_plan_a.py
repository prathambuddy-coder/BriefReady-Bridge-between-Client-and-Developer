"""Tests for Plan A cloud deployment: Adaption Labs inference, TF-IDF RAG, and Postgres URL helpers."""

import asyncio
import json
from pathlib import Path
import sys

from fastapi.testclient import TestClient
import httpx
import pytest

BACKEND_ROOT = Path(__file__).resolve().parent.parent / "backend"
if str(BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(BACKEND_ROOT))

from app.config import Settings, get_settings  # noqa: E402
from app.main import create_app, probe_adaption, probe_ollama, rate_limiter  # noqa: E402
from app.services.analyzer import AnalyzerError, analyze_client_request  # noqa: E402
from app.services.auth_db import AuthDatabase, _normalize_postgres_url  # noqa: E402
from app.services.rag_help import (  # noqa: E402
    REFUSAL_ANSWER,
    TfidfEmbedder,
    answer_help_question,
    get_cached_help_index,
)


def test_normalize_postgres_url_handles_supabase_and_scheme() -> None:
    uri = "postgres://postgres:secret@aws-0-ap-south-1.pooler.supabase.com:6543/postgres"
    norm = _normalize_postgres_url(uri)
    assert norm.startswith("postgresql://")
    assert "sslmode=require" in norm

    already = "postgresql://user:pass@localhost:5432/db?sslmode=disable"
    assert _normalize_postgres_url(already) == already


def test_settings_rejects_plaintext_adaption_url_unless_opted_in() -> None:
    with pytest.raises(ValueError, match="Plaintext http:// URLs are rejected"):
        Settings(adaption_base_url="http://api.prod.adaptionlabs.ai/api/v1")

    with pytest.raises(ValueError, match="valid https:// URL"):
        Settings(adaption_base_url="ftp://api.prod.adaptionlabs.ai/api/v1")

    local_dev = Settings(
        adaption_base_url="http://localhost:8080/api/v1/",
        allow_insecure_adaption_url=True,
    )
    assert local_dev.adaption_base_url == "http://localhost:8080/api/v1"


def test_adaption_analyzer_requires_key_and_verifies_quotes() -> None:
    settings_no_key = Settings(llm_provider="adaption", adaption_api_key="")
    with pytest.raises(AnalyzerError) as exc_info:
        asyncio.run(
            analyze_client_request(
                request_text="Build a 4-page clinic website with contact form.",
                settings=settings_no_key,
            )
        )
    assert exc_info.value.status_code == 503

    calls: list[dict] = []

    def handler(request: httpx.Request) -> httpx.Response:
        assert request.headers.get("Authorization") == "Bearer pt_test_key"
        body = json.loads(request.content.decode("utf-8"))
        calls.append(body)
        if "response_format" in body:
            return httpx.Response(400, json={"error": "response_format not supported"})
        payload = {
            "goal": "Build a 4-page clinic website.",
            "confirmed": [
                {
                    "cat": "Scope & Deliverables",
                    "text": "4-page clinic website",
                    "quote": "4-page clinic website",
                },
                {
                    "cat": "Technical Constraints",
                    "text": "Hosted on AWS Lambda",
                    "quote": "AWS Lambda",  # Hallucinated quote not in text!
                },
            ],
            "unclear": [],
            "missing": [
                {
                    "cat": "Timeline & Budget",
                    "item": "Target launch date",
                    "pri": "High",
                    "q": "When do you want the site live?",
                }
            ],
            "brief": {
                "timeline": "To be confirmed",
                "constraints": "To be confirmed",
                "ownership": "To be confirmed",
                "done": "To be confirmed",
            },
        }
        return httpx.Response(
            200,
            json={"choices": [{"message": {"content": json.dumps(payload)}}]},
        )

    transport = httpx.MockTransport(handler)
    client = httpx.AsyncClient(transport=transport)
    settings = Settings(
        llm_provider="adaption",
        adaption_api_key="pt_test_key",
        adaption_model="qwen3.5-397b",
    )

    result = asyncio.run(
        analyze_client_request(
            request_text="Build a 4-page clinic website with contact form.",
            settings=settings,
            http_client=client,
        )
    )
    asyncio.run(client.aclose())

    assert len(calls) == 2
    assert result.mode == "cloud_api"
    assert result.model_used == "qwen3.5-397b"
    assert len(result.confirmed_items) == 1
    assert any("Removed 1 unverified confirmed finding" in w for w in result.warnings)


def test_tfidf_rag_index_and_adaption_synthesis_with_refusal() -> None:
    docs_dir = str(Settings().rag_docs_dir)
    index = get_cached_help_index(docs_dir, "all-MiniLM-L6-v2", "tfidf")
    assert isinstance(index.embedder, TfidfEmbedder)

    def handler(request: httpx.Request) -> httpx.Response:
        assert request.headers.get("Authorization") == "Bearer pt_rag_key"
        return httpx.Response(
            200,
            json={
                "choices": [
                    {
                        "message": {
                            "content": "Paste your client's email into Step 1 and click Analyze Request."
                        }
                    }
                ]
            },
        )

    client = httpx.AsyncClient(transport=httpx.MockTransport(handler))
    settings = Settings(
        llm_provider="adaption",
        adaption_api_key="pt_rag_key",
        adaption_rag_model="gemma-4-26b-a4b-it",
        rag_embed_mode="tfidf",
    )

    in_scope = asyncio.run(
        answer_help_question(
            question="Where do I paste the client's request?",
            current_view="dashboard",
            settings=settings,
            index=index,
            http_client=client,
        )
    )
    assert in_scope.grounded is True
    assert in_scope.model_used == "gemma-4-26b-a4b-it"
    assert "Step 1" in in_scope.answer

    out_of_scope = asyncio.run(
        answer_help_question(
            question="What is the live temperature in Antarctica today?",
            current_view="dashboard",
            settings=settings,
            index=index,
            http_client=client,
        )
    )
    offline_out_of_scope = asyncio.run(
        answer_help_question(
            question="What is the live temperature in Antarctica today?",
            current_view="dashboard",
            settings=settings,
            index=index,
            use_llm=False,
        )
    )
    asyncio.run(client.aclose())
    assert out_of_scope.grounded is False
    assert out_of_scope.sources == []
    assert out_of_scope.refusal_reason is None
    assert "Step 1" in out_of_scope.answer
    assert offline_out_of_scope.grounded is False
    assert offline_out_of_scope.answer == REFUSAL_ANSWER


def test_health_endpoint_reports_adaption_mode(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    rate_limiter.reset()
    cloud_settings = Settings(
        llm_provider="adaption",
        adaption_api_key="pt_health_key",
        adaption_model="qwen3.5-397b",
        adaption_rag_model="gemma-4-26b-a4b-it",
        rag_embed_mode="tfidf",
        auth_db_path=tmp_path / "cloud_health.db",
        database_url="",
    )
    app = create_app()
    app.dependency_overrides[get_settings] = lambda: cloud_settings

    async def fake_probe(settings: Settings):
        return True, ["qwen3.5-397b", "gemma-4-26b-a4b-it"]

    monkeypatch.setattr("app.main.probe_adaption", fake_probe)
    client = TestClient(app)

    resp = client.get("/api/health")
    assert resp.status_code == 200
    body = resp.json()
    assert body["llm_mode"] == "adaption_api"
    assert body["ollama_model"] == "qwen3.5-397b"
    assert body["rag_ollama_model"] == "gemma-4-26b-a4b-it"
    assert body["ollama_reachable"] is True


@pytest.mark.parametrize(
    "bad_payload",
    [
        None,
        ["unexpected-list"],
        {"data": None},
        {"data": "not-a-list"},
        {"data": [None]},
        {"data": [{"id": "valid-model"}, None]},
        {},
    ],
)
def test_probe_adaption_returns_unavailable_on_malformed_payload(bad_payload: object) -> None:
    transport = httpx.MockTransport(lambda _req: httpx.Response(200, json=bad_payload))
    client = httpx.AsyncClient(transport=transport)
    settings = Settings(llm_provider="adaption", adaption_api_key="pt_health_key")

    reachable, models = asyncio.run(probe_adaption(settings, http_client=client))
    asyncio.run(client.aclose())
    assert reachable is False
    assert models == []


@pytest.mark.parametrize(
    "bad_payload",
    [
        None,
        {"models": None},
        {"models": [None]},
        {},
    ],
)
def test_probe_ollama_returns_unavailable_on_malformed_payload(bad_payload: object) -> None:
    transport = httpx.MockTransport(lambda _req: httpx.Response(200, json=bad_payload))
    client = httpx.AsyncClient(transport=transport)
    settings = Settings()

    reachable, models = asyncio.run(probe_ollama(settings, http_client=client))
    asyncio.run(client.aclose())
    assert reachable is False
    assert models == []


def test_health_endpoint_handles_malformed_adaption_probe_gracefully(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    rate_limiter.reset()
    cloud_settings = Settings(
        llm_provider="adaption",
        adaption_api_key="pt_health_key",
        auth_db_path=tmp_path / "cloud_bad_probe.db",
        database_url="",
    )
    app = create_app()
    app.dependency_overrides[get_settings] = lambda: cloud_settings

    original_async_client = httpx.AsyncClient

    def fake_async_client(*args, **kwargs):
        kwargs["transport"] = httpx.MockTransport(
            lambda _req: httpx.Response(200, json={"data": None})
        )
        return original_async_client(*args, **kwargs)

    monkeypatch.setattr("app.main.httpx.AsyncClient", fake_async_client)
    client = TestClient(app)

    resp = client.get("/api/health")
    assert resp.status_code == 200
    body = resp.json()
    assert body["ollama_reachable"] is False
    assert body["available_models"] == []


def test_adaption_analyzer_retries_on_null_message_then_succeeds() -> None:
    attempts = 0

    def handler(_request: httpx.Request) -> httpx.Response:
        nonlocal attempts
        attempts += 1
        if attempts == 1:
            return httpx.Response(200, json={"choices": [{"message": None}]})
        valid = {
            "goal": "Build a 4-page clinic website.",
            "confirmed": [
                {
                    "cat": "Scope & Deliverables",
                    "text": "4-page clinic website",
                    "quote": "4-page clinic website",
                }
            ],
            "unclear": [],
            "missing": [],
            "brief": {
                "timeline": "To be confirmed",
                "constraints": "To be confirmed",
                "ownership": "To be confirmed",
                "done": "To be confirmed",
            },
        }
        return httpx.Response(200, json={"choices": [{"message": {"content": json.dumps(valid)}}]})

    client = httpx.AsyncClient(transport=httpx.MockTransport(handler))
    settings = Settings(
        llm_provider="adaption",
        adaption_api_key="pt_retry_key",
        adaption_model="qwen3.5-397b",
    )
    result = asyncio.run(
        analyze_client_request(
            request_text="Build a 4-page clinic website with contact form.",
            settings=settings,
            http_client=client,
        )
    )
    asyncio.run(client.aclose())
    assert attempts == 2
    assert len(result.confirmed_items) == 1


@pytest.mark.parametrize(
    "bad_envelope",
    [
        None,
        ["list-not-dict"],
        {"choices": None},
        {"choices": []},
        {"choices": [None]},
        {"choices": [{"message": None}]},
        {"choices": [{"message": {"content": None}}]},
        {"choices": [{"message": {"content": "   "}}]},
    ],
)
def test_adaption_analyzer_raises_502_on_persistent_malformed_envelope(
    bad_envelope: object,
) -> None:
    attempts = 0

    def handler(_request: httpx.Request) -> httpx.Response:
        nonlocal attempts
        attempts += 1
        return httpx.Response(200, json=bad_envelope)

    client = httpx.AsyncClient(transport=httpx.MockTransport(handler))
    settings = Settings(
        llm_provider="adaption",
        adaption_api_key="pt_bad_key",
        adaption_model="qwen3.5-397b",
    )
    with pytest.raises(AnalyzerError) as exc_info:
        asyncio.run(
            analyze_client_request(
                request_text="Build a 4-page clinic website with contact form.",
                settings=settings,
                http_client=client,
            )
        )
    asyncio.run(client.aclose())
    assert attempts == 2
    assert exc_info.value.status_code == 502


def test_analyze_endpoint_returns_502_not_500_for_malformed_adaption_envelope(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    rate_limiter.reset()
    cloud_settings = Settings(
        llm_provider="adaption",
        adaption_api_key="pt_key",
        auth_db_path=tmp_path / "malformed_analyze.db",
        database_url="",
    )
    db = AuthDatabase(tmp_path / "malformed_analyze.db")
    user = db.create_user(
        full_name="Test User",
        email="env@briefready.dev",
        password="StrongPassword123!",
        role="Freelancer",
    )
    token = db.create_session(user_id=user.id)

    app = create_app()
    app.dependency_overrides[get_settings] = lambda: cloud_settings

    original_async_client = httpx.AsyncClient

    def fake_async_client(*args, **kwargs):
        kwargs["transport"] = httpx.MockTransport(
            lambda _req: httpx.Response(200, json={"choices": [{"message": None}]})
        )
        return original_async_client(*args, **kwargs)

    monkeypatch.setattr("app.services.analyzer.httpx.AsyncClient", fake_async_client)
    client = TestClient(app)

    resp = client.post(
        "/api/analyze",
        headers={"Authorization": f"Bearer {token}"},
        json={"request_text": "Build a 4-page clinic website with contact form."},
    )
    assert resp.status_code == 502
    assert "did not match the required JSON schema" in resp.json()["detail"]


def test_adaption_rag_falls_back_gracefully_on_null_message_envelope() -> None:
    docs_dir = str(Settings().rag_docs_dir)
    index = get_cached_help_index(docs_dir, "all-MiniLM-L6-v2", "tfidf")
    client = httpx.AsyncClient(
        transport=httpx.MockTransport(
            lambda _req: httpx.Response(200, json={"choices": [{"message": None}]})
        )
    )
    settings = Settings(
        llm_provider="adaption",
        adaption_api_key="pt_rag_key",
        rag_embed_mode="tfidf",
    )
    res = asyncio.run(
        answer_help_question(
            question="Where do I paste the client's request?",
            current_view="dashboard",
            settings=settings,
            index=index,
            http_client=client,
        )
    )
    asyncio.run(client.aclose())
    assert res.grounded is True
    assert res.model_used == "extractive_fallback"


def test_probe_adaption_enforces_strict_total_timeout_budget(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    async def slow_handler(_request: httpx.Request) -> httpx.Response:
        await asyncio.sleep(3.0)
        return httpx.Response(200, json={"data": [{"id": "qwen3.5-397b"}]})

    monkeypatch.setattr("app.main._PROBE_TOTAL_BUDGET_SECONDS", 0.05)
    client = httpx.AsyncClient(transport=httpx.MockTransport(slow_handler))
    settings = Settings(llm_provider="adaption", adaption_api_key="pt_slow_key")

    reachable, models = asyncio.run(probe_adaption(settings, http_client=client))
    asyncio.run(client.aclose())
    assert reachable is False
    assert models == []


def test_liveness_endpoint_returns_ok_without_probing_provider(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    cloud_settings = Settings(
        llm_provider="adaption",
        adaption_api_key="pt_live_key",
        auth_db_path=tmp_path / "live_probe.db",
        database_url="",
    )
    app = create_app()
    app.dependency_overrides[get_settings] = lambda: cloud_settings

    async def fail_if_called(*_args, **_kwargs):
        raise AssertionError("probe_adaption should not be called by /api/health/live")

    monkeypatch.setattr("app.main.probe_adaption", fail_if_called)
    client = TestClient(app)

    resp = client.get("/api/health/live")
    assert resp.status_code == 200
    assert resp.json()["status"] == "ok"


def test_analyze_endpoint_uses_tmp_sqlite_even_when_database_url_env_set(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setenv("DATABASE_URL", "postgresql://bad:bad@127.0.0.1:5999/nonexistent")
    rate_limiter.reset()
    cloud_settings = Settings(
        llm_provider="adaption",
        adaption_api_key="pt_key",
        auth_db_path=tmp_path / "isolated.db",
        database_url="",
    )
    db = AuthDatabase(tmp_path / "isolated.db")
    user = db.create_user(
        full_name="Isolated User",
        email="isolated@briefready.dev",
        password="StrongPassword123!",
        role="Freelancer",
    )
    token = db.create_session(user_id=user.id)

    original_async_client = httpx.AsyncClient

    def fake_async_client(*args, **kwargs):
        kwargs["transport"] = httpx.MockTransport(
            lambda _req: httpx.Response(200, json={"choices": [{"message": None}]})
        )
        return original_async_client(*args, **kwargs)

    app = create_app()
    app.dependency_overrides[get_settings] = lambda: cloud_settings
    monkeypatch.setattr("app.services.analyzer.httpx.AsyncClient", fake_async_client)
    client = TestClient(app)
    resp = client.post(
        "/api/analyze",
        headers={"Authorization": f"Bearer {token}"},
        json={"request_text": "Build a 4-page clinic website with contact form."},
    )
    assert resp.status_code == 502
