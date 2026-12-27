"""Phase 1 foundation tests: schemas, health endpoint, input guards, rate limits, and scrubbed logs."""

import logging
import sys
from pathlib import Path

from fastapi.testclient import TestClient
from pydantic import ValidationError
import pytest

BACKEND_ROOT = Path(__file__).resolve().parent.parent / "backend"
if str(BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(BACKEND_ROOT))

from app import config  # noqa: E402
from app.main import app, get_auth_db, get_current_user, rate_limiter  # noqa: E402
from app.schemas import MissingItem  # noqa: E402
from app.services.auth_db import AuthDatabase  # noqa: E402
from app.services.verifier import verify_and_build_response  # noqa: E402
from app.services_types import RawConfirmedItem, RawExtractionOutput, RawMissingItem  # noqa: E402

client = TestClient(app)


@pytest.fixture(autouse=True)
def _reset_limiter_and_auth(tmp_path: Path) -> None:
    rate_limiter.reset()
    db = AuthDatabase(tmp_path / "phase1_test.db")
    test_user = db.create_user(
        full_name="Test Freelancer",
        email="test@briefready.local",
        password="TestPassword123",
        role="Freelancer",
    )
    app.dependency_overrides[get_auth_db] = lambda: db
    app.dependency_overrides[get_current_user] = lambda: test_user
    try:
        yield
    finally:
        app.dependency_overrides.pop(get_current_user, None)
        app.dependency_overrides.pop(get_auth_db, None)


def test_health_endpoint_reports_local_ollama_config() -> None:
    resp = client.get("/api/health")
    assert resp.status_code == 200
    data = resp.json()
    assert data["status"] == "ok"
    assert data["llm_mode"] == "local_ollama"
    assert data["ollama_model"] == "qwen2.5:3b"
    assert data["rag_ollama_model"] == "llama3.2:3b"
    assert data["ollama_base_url"].startswith("http://")
    assert isinstance(data["ollama_reachable"], bool)


def test_analyze_rejects_short_or_blank_requests() -> None:
    resp_short = client.post("/api/analyze", json={"request_text": "Too short"})
    assert resp_short.status_code == 422

    resp_blank = client.post("/api/analyze", json={"request_text": " " * 30})
    assert resp_blank.status_code == 422


def test_analyze_rejects_oversized_request() -> None:
    resp = client.post("/api/analyze", json={"request_text": "a" * 6001})
    assert resp.status_code == 422


def _mock_live_analysis(monkeypatch: pytest.MonkeyPatch) -> None:
    async def fake_analyze(*, request_text: str, settings: config.Settings, http_client=None):
        raw = RawExtractionOutput(
            project_goal="Build an e-commerce website.",
            confirmed_items=[
                RawConfirmedItem(
                    category="Scope & Deliverables",
                    statement="Website requested",
                    exact_quote=request_text.split()[0],
                )
            ],
            missing_items=[
                RawMissingItem(
                    category="Timeline & Budget",
                    missing_decision="Target deadline",
                    priority="High",
                    suggested_question="Target date?",
                )
            ],
        )
        return verify_and_build_response(raw=raw, original_request=request_text, model_used=settings.ollama_model)

    monkeypatch.setattr("app.main.analyze_client_request", fake_analyze)


def test_analyze_valid_request_returns_contract_and_scrubs_logs(
    monkeypatch: pytest.MonkeyPatch,
    caplog: pytest.LogCaptureFixture,
) -> None:
    _mock_live_analysis(monkeypatch)
    secret_phrase = "CONFIDENTIAL_CLOTHING_BRAND_LAUNCH_KEY_987"
    sample = (
        f"Build a modern e-commerce website for {secret_phrase} quickly. "
        "It should have products and online payment. I will provide the logo."
    )
    with caplog.at_level(logging.INFO, logger="briefready.api"):
        resp = client.post("/api/analyze", json={"request_text": sample})

    assert resp.status_code == 200
    body = resp.json()
    assert body["mode"] == "ollama_live"
    assert body["original_request"] == sample
    assert body["completeness_summary"]["total_dimensions"] == 6
    assert body["draft_brief"]["target_timeline"] == "To be confirmed"
    assert all(item["quote"] is None for item in body["missing_items"])
    # Ensure raw request content never leaks into API logs.
    assert secret_phrase not in caplog.text


def test_missing_item_schema_forbids_fabricated_quotes() -> None:
    with pytest.raises(ValidationError):
        MissingItem(
            id="m-bad",
            category="Timeline & Budget",
            missing_decision="Deadline not stated",
            priority="High",
            suggested_question="When do you want to launch?",
            quote="Invented deadline quote",
        )


def test_help_endpoint_contract(monkeypatch: pytest.MonkeyPatch) -> None:
    from app.schemas import HelpResponse

    async def fake_help(**_kwargs):
        return HelpResponse(
            mode="rag_live",
            answer="Unclear items quote vague wording; Missing items mark absent decisions.",
            grounded=True,
            sources=["02-classification-labels.md — Difference Between Confirmed, Unclear, and Missing"],
            refusal_reason=None,
        )

    monkeypatch.setattr("app.main.answer_help_question", fake_help)
    resp = client.post("/api/help", json={"question": "What does Unclear mean?"})
    assert resp.status_code == 200
    data = resp.json()
    assert data["mode"] == "rag_live"
    assert data["grounded"] is True
    assert len(data["sources"]) == 1


def test_rate_limiter_enforces_window(monkeypatch: pytest.MonkeyPatch) -> None:
    _mock_live_analysis(monkeypatch)
    limited = config.Settings(rate_limit_requests=2, rate_limit_window_seconds=60)
    app.dependency_overrides[config.get_settings] = lambda: limited
    try:
        payload = {"request_text": "Build a modern website for my bakery with menu and map."}
        assert client.post("/api/analyze", json=payload).status_code == 200
        assert client.post("/api/analyze", json=payload).status_code == 200
        assert client.post("/api/analyze", json=payload).status_code == 429
    finally:
        app.dependency_overrides.pop(config.get_settings, None)
