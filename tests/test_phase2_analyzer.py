"""Phase 2 tests: quote substring verifier, completeness engine, Ollama retry/error guards."""

import json
import logging
import sys
from pathlib import Path

from fastapi.testclient import TestClient
import httpx
import pytest

BACKEND_ROOT = Path(__file__).resolve().parent.parent / "backend"
if str(BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(BACKEND_ROOT))

from app import config  # noqa: E402
from app.main import app, get_auth_db, get_current_user, rate_limiter  # noqa: E402
from app.services.analyzer import AnalyzerError, analyze_client_request  # noqa: E402
from app.services.auth_db import AuthDatabase  # noqa: E402
from app.services.completeness import compute_completeness_summary  # noqa: E402
from app.services.verifier import locate_quote_span, verify_and_build_response  # noqa: E402
from app.services_types import (  # noqa: E402
    RawClientQuestion,
    RawConfirmedItem,
    RawDeliverable,
    RawExtractionOutput,
    RawMissingItem,
    RawUnclearItem,
)

SAMPLE_ECOMMERCE = (
    "Build a modern e-commerce website for my clothing brand quickly. "
    "It should have products and online payment. I will provide the logo."
)


@pytest.fixture(autouse=True)
def _reset_limiter_and_auth(tmp_path: Path) -> None:
    rate_limiter.reset()
    db = AuthDatabase(tmp_path / "phase2_test.db")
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


def test_locate_quote_span_exact_case_and_whitespace() -> None:
    src = 'Build a “modern”   e-commerce\nwebsite for my clothing brand.'
    exact = locate_quote_span(src, "e-commerce")
    assert exact is not None
    assert exact[0] == "e-commerce"
    assert src[exact[1].start : exact[1].end] == "e-commerce"

    norm = locate_quote_span(src, '"modern" e-commerce website')
    assert norm is not None
    assert src[norm[1].start : norm[1].end] == '“modern”   e-commerce\nwebsite'

    assert locate_quote_span(src, "mobile iOS app with Stripe") is None


def test_verifier_drops_hallucinated_quotes_and_prevents_vague_timeline() -> None:
    raw = RawExtractionOutput(
        project_goal="Build an e-commerce website for a clothing brand.",
        confirmed_items=[
            RawConfirmedItem(
                category="Scope & Deliverables",
                statement="E-commerce website for clothing brand",
                exact_quote="e-commerce website for my clothing brand",
            ),
            RawConfirmedItem(
                category="Technical Constraints",
                statement="Uses Stripe and Shopify backend",
                exact_quote="built with Stripe and Shopify",  # Hallucinated!
            ),
            RawConfirmedItem(
                category="Ownership & Acceptance",
                statement="Client provides the logo",
                exact_quote="I will provide the logo",
            ),
        ],
        unclear_items=[
            RawUnclearItem(
                category="Design & UX",
                vague_phrase="modern",
                ambiguity_reason="Subjective design preference without visual references.",
                suggested_question="Can you share 2-3 reference websites whose style fits 'modern'?",
            ),
            RawUnclearItem(
                category="Timeline & Budget",
                vague_phrase="quickly",
                ambiguity_reason="No target launch date or timeframe specified.",
                suggested_question="What target launch date does 'quickly' mean for you?",
            ),
        ],
        missing_items=[
            RawMissingItem(
                category="Scope & Deliverables",
                missing_decision="Total page count and sitemap",
                priority="High",
                suggested_question="Which pages are needed beyond home and product pages?",
            ),
            RawMissingItem(
                category="Ownership & Acceptance",
                missing_decision="Definition of done / launch acceptance criteria",
                priority="Medium",
                suggested_question="What counts as final completion for sign-off?",
            ),
        ],
        target_timeline="Quickly (urgent launch)",  # Model mistakenly copied vague wording!
        budget_and_constraints="Under $2,000",  # No confirmed constraint in source text!
        content_ownership="Client provides logo; product text and photos To be confirmed",
        definition_of_done="To be confirmed",
        deliverables=[
            RawDeliverable(title="Clothing e-commerce storefront", status="Confirmed"),
            RawDeliverable(title="Shopify integration", status="Confirmed"),
        ],
        prioritized_questions=[],
    )

    resp = verify_and_build_response(
        raw=raw,
        original_request=SAMPLE_ECOMMERCE,
        model_used="qwen2.5:3b",
    )

    assert resp.mode == "ollama_live"
    assert len(resp.confirmed_items) == 2
    assert all(item.span is not None for item in resp.confirmed_items)
    assert any("Removed 1 unverified confirmed finding" in w for w in resp.warnings)
    # Hallucinated timeline/budget guesses must revert to "To be confirmed"
    assert resp.draft_brief.target_timeline == "To be confirmed"
    assert resp.draft_brief.budget_and_constraints == "To be confirmed"
    assert "logo" in resp.draft_brief.content_ownership.lower()
    assert resp.draft_brief.definition_of_done == "To be confirmed"
    assert all(m.quote is None for m in resp.missing_items)
    by_deliv = {d.title: d.status for d in resp.deliverables_checklist}
    assert by_deliv["Clothing e-commerce storefront"] == "Confirmed"
    assert by_deliv["Shopify integration"] == "To be confirmed"
    # Backfilled prioritized questions from unclear + missing items
    assert 2 <= len(resp.prioritized_questions) <= 6


def test_budget_not_confused_for_timeline_and_vague_words_caught() -> None:
    src = "Need a modern site quickly with a $1,500 budget."
    raw = RawExtractionOutput(
        project_goal="Build a website with a $1,500 budget.",
        confirmed_items=[
            RawConfirmedItem(
                category="Timeline & Budget",
                statement="Budget is $1,500",
                exact_quote="$1,500 budget",
            )
        ],
        unclear_items=[],
        missing_items=[],
    )
    resp = verify_and_build_response(raw=raw, original_request=src, model_used="qwen2.5:3b")
    assert resp.draft_brief.target_timeline == "To be confirmed"
    assert "$1,500" in resp.draft_brief.budget_and_constraints
    unclear_phrases = {u.vague_phrase.lower() for u in resp.unclear_items}
    assert {"modern", "quickly"}.issubset(unclear_phrases)


def test_vague_design_and_logo_ownership_not_misplaced() -> None:
    src = "Build a modern e-commerce website. I will provide the logo."
    raw = RawExtractionOutput(
        project_goal="Build an e-commerce website.",
        confirmed_items=[
            RawConfirmedItem(
                category="Scope & Deliverables",
                statement="E-commerce website",
                exact_quote="Build a modern e-commerce website",
            ),
            RawConfirmedItem(
                category="Design & UX",
                statement="Modern design",
                exact_quote="modern e-commerce website",
            ),
            RawConfirmedItem(
                category="Technical Constraints",
                statement="Logo provided by client",
                exact_quote="I will provide the logo",
            ),
        ],
    )
    resp = verify_and_build_response(raw=raw, original_request=src, model_used="qwen2.5:3b")
    assert all("modern design" not in c.statement.lower() for c in resp.confirmed_items)
    assert any(u.vague_phrase.lower() == "modern" for u in resp.unclear_items)
    assert resp.draft_brief.budget_and_constraints == "To be confirmed"
    assert "logo" in resp.draft_brief.content_ownership.lower()


def test_completeness_summary_math_is_deterministic() -> None:
    from app.schemas import ConfirmedItem, MissingItem, TextSpan, UnclearItem

    summary = compute_completeness_summary(
        confirmed_items=[
            ConfirmedItem(
                id="c1",
                category="Scope & Deliverables",
                statement="Web app",
                exact_quote="web app",
                span=TextSpan(start=0, end=7),
            ),
            ConfirmedItem(
                id="c2",
                category="Features & Functionality",
                statement="Search",
                exact_quote="search",
                span=TextSpan(start=8, end=14),
            ),
        ],
        unclear_items=[
            UnclearItem(
                id="u1",
                category="Design & UX",
                vague_phrase="modern",
                ambiguity_reason="Subjective",
                suggested_question="Share style refs?",
                span=TextSpan(start=15, end=21),
            )
        ],
        missing_items=[
            MissingItem(
                id="m1",
                category="Features & Functionality",
                missing_decision="Filter options",
                priority="Medium",
                suggested_question="Which filters?",
            ),
            MissingItem(
                id="m2",
                category="Timeline & Budget",
                missing_decision="Target launch date",
                priority="High",
                suggested_question="Target date?",
            ),
        ],
    )

    assert summary.total_dimensions == 6
    assert summary.settled_dimensions == 1  # Only Scope & Deliverables has confirmed > 0 and zero unclear/missing
    assert summary.percentage == 17
    by_dim = {d.dimension: d.status for d in summary.dimensions}
    assert by_dim["Scope & Deliverables"] == "Settled"
    assert by_dim["Features & Functionality"] == "Needs Clarification"
    assert by_dim["Design & UX"] == "Needs Clarification"
    assert by_dim["Timeline & Budget"] == "Missing"
    assert by_dim["Technical Constraints"] == "Missing"


@pytest.mark.asyncio
async def test_analyzer_retries_once_on_malformed_json_then_succeeds() -> None:
    valid_payload = RawExtractionOutput(
        project_goal="Build an e-commerce website for clothing.",
        confirmed_items=[
            RawConfirmedItem(
                category="Scope & Deliverables",
                statement="E-commerce website",
                exact_quote="e-commerce website",
            )
        ],
        unclear_items=[
            RawUnclearItem(
                category="Design & UX",
                vague_phrase="modern",
                ambiguity_reason="Subjective term",
                suggested_question="Share visual examples?",
            )
        ],
        missing_items=[
            RawMissingItem(
                category="Timeline & Budget",
                missing_decision="Deadline",
                priority="High",
                suggested_question="Target launch date?",
            )
        ],
        prioritized_questions=[
            RawClientQuestion(
                priority="High",
                category="Timeline & Budget",
                question="What target launch date are you aiming for?",
                reason="Needed for scheduling.",
            )
        ],
    ).model_dump_json()

    call_count = 0

    def handler(request: httpx.Request) -> httpx.Response:
        nonlocal call_count
        call_count += 1
        if call_count == 1:
            return httpx.Response(200, json={"message": {"content": "NOT_JSON{{{"}})
        return httpx.Response(200, json={"message": {"content": valid_payload}})

    transport = httpx.MockTransport(handler)
    async with httpx.AsyncClient(transport=transport) as mock_client:
        res = await analyze_client_request(
            request_text=SAMPLE_ECOMMERCE,
            settings=config.Settings(ollama_model="qwen2.5:3b"),
            http_client=mock_client,
        )

    assert call_count == 2
    assert res.mode == "ollama_live"
    assert res.model_used == "qwen2.5:3b"
    assert res.confirmed_items[0].exact_quote == "e-commerce website"


@pytest.mark.asyncio
async def test_analyzer_raises_503_when_ollama_unreachable() -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        raise httpx.ConnectError("Connection refused", request=request)

    transport = httpx.MockTransport(handler)
    async with httpx.AsyncClient(transport=transport) as mock_client:
        with pytest.raises(AnalyzerError) as exc_info:
            await analyze_client_request(
                request_text=SAMPLE_ECOMMERCE,
                settings=config.Settings(),
                http_client=mock_client,
            )

    assert exc_info.value.status_code == 503


def test_api_analyze_endpoint_live_contract_and_scrubbed_logs(
    monkeypatch: pytest.MonkeyPatch,
    caplog: pytest.LogCaptureFixture,
) -> None:
    secret_client = "SECRET_ATELIER_BRAND_XYZ"
    req_text = f"Build a modern website for {secret_client} quickly with online payment."

    async def fake_analyze(*, request_text: str, settings: config.Settings, http_client=None):
        raw = RawExtractionOutput(
            project_goal=f"Build a website with online payment.",
            confirmed_items=[
                RawConfirmedItem(
                    category="Features & Functionality",
                    statement="Online payment support",
                    exact_quote="online payment",
                )
            ],
            unclear_items=[
                RawUnclearItem(
                    category="Design & UX",
                    vague_phrase="modern",
                    ambiguity_reason="Subjective styling",
                    suggested_question="Share style examples?",
                )
            ],
            missing_items=[
                RawMissingItem(
                    category="Timeline & Budget",
                    missing_decision="Target deadline",
                    priority="High",
                    suggested_question="When do you want this launched?",
                )
            ],
        )
        return verify_and_build_response(raw=raw, original_request=request_text, model_used=settings.ollama_model)

    monkeypatch.setattr("app.main.analyze_client_request", fake_analyze)

    test_client = TestClient(app)
    with caplog.at_level(logging.INFO):
        resp = test_client.post("/api/analyze", json={"request_text": req_text})

    assert resp.status_code == 200
    body = resp.json()
    assert body["mode"] == "ollama_live"
    assert body["model_used"] == "qwen2.5:3b"
    assert body["confirmed_items"][0]["span"] is not None
    assert secret_client not in caplog.text
