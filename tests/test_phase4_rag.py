"""Phase 4 tests: curated Markdown loading, FAISS + MiniLM retrieval, grounding, and refusal."""

import json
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
from app.services.auth_db import AuthDatabase  # noqa: E402
from app.services.rag_help import (  # noqa: E402
    answer_help_question,
    get_cached_help_index,
    load_help_chunks,
)


@pytest.fixture(autouse=True)
def _reset_limiter_and_auth(tmp_path: Path) -> None:
    rate_limiter.reset()
    db = AuthDatabase(tmp_path / "phase4_test.db")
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


@pytest.fixture(scope="module")
def real_help_index():
    settings = config.get_settings()
    return get_cached_help_index(str(settings.rag_docs_dir), settings.rag_embed_model)


def test_load_help_chunks_reads_curated_docs() -> None:
    settings = config.get_settings()
    chunks = load_help_chunks(settings.rag_docs_dir)
    doc_ids = {c.doc_id for c in chunks}
    assert len(doc_ids) == 14
    assert "README.md" not in doc_ids
    assert "02-classification-labels.md" in doc_ids
    assert "13-faq-and-tips.md" in doc_ids
    assert "14-troubleshooting-analysis.md" in doc_ids


def test_faiss_minilm_retrieves_in_scope_and_scores_out_of_scope_low(real_help_index) -> None:
    settings = config.get_settings()

    in_scope_queries = [
        ("Where do I paste the client's request?", "01-getting-started.md"),
        ("What is the difference between Unclear and Missing?", "02-classification-labels.md"),
        ("How do I edit or copy the generated brief?", "07-editing-and-copying.md"),
    ]
    for q, expected_doc in in_scope_queries:
        hits = real_help_index.search(q, top_k=3)
        assert hits[0][1] >= settings.rag_min_similarity
        assert any(chunk.doc_id == expected_doc for chunk, _ in hits)

    out_of_scope_queries = [
        "Write a Python web scraper for Amazon",
        "What is the weather in Mumbai today?",
        "How much should I charge for a 5 page website?",
    ]
    for q in out_of_scope_queries:
        hits = real_help_index.search(q, top_k=1)
        assert hits[0][1] < settings.rag_min_similarity


@pytest.mark.asyncio
async def test_rag_refuses_out_of_scope_questions(real_help_index) -> None:
    settings = config.get_settings()
    res = await answer_help_question(
        question="What is the weather in Mumbai today?",
        current_view="workspace",
        settings=settings,
        index=real_help_index,
        use_llm=False,
    )
    assert res.mode == "rag_live"
    assert res.grounded is False
    assert res.sources == []
    assert res.refusal_reason == "insufficient_documentation_match"


@pytest.mark.asyncio
async def test_rag_synthesizes_grounded_answer_and_handles_not_covered(real_help_index) -> None:
    settings = config.get_settings()

    seen_models: list[str] = []

    def ok_handler(req: httpx.Request) -> httpx.Response:
        seen_models.append(json.loads(req.content.decode("utf-8"))["model"])
        return httpx.Response(
            200,
            json={
                "message": {
                    "content": "Confirmed items cite verbatim quotes, Unclear items flag vague wording, and Missing items track absent decisions without fabricating quotes."
                }
            },
        )

    async with httpx.AsyncClient(transport=httpx.MockTransport(ok_handler)) as mock_client:
        res_ok = await answer_help_question(
            question="What is the difference between Unclear and Missing?",
            current_view="workspace",
            settings=settings,
            index=real_help_index,
            http_client=mock_client,
        )
    assert seen_models == ["llama3.2:3b"]
    assert res_ok.model_used == "llama3.2:3b"
    assert res_ok.grounded is True
    assert len(res_ok.sources) >= 1
    assert "Unclear" in res_ok.answer

    def general_handler(_req: httpx.Request) -> httpx.Response:
        return httpx.Response(
            200,
            json={"message": {"content": "Confirmed items stay scoped locally without syncing to Jira unless exported manually."}},
        )

    low_thresh = config.Settings(rag_min_similarity=0.95)
    async with httpx.AsyncClient(transport=httpx.MockTransport(general_handler)) as mock_client:
        res_general = await answer_help_question(
            question="How does Confirmed work with Jira sync?",
            current_view="workspace",
            settings=low_thresh,
            index=real_help_index,
            http_client=mock_client,
        )
    assert res_general.grounded is False
    assert res_general.sources == []
    assert res_general.refusal_reason is None
    assert "Jira" in res_general.answer


@pytest.mark.asyncio
async def test_rag_gracefully_falls_back_to_extractive_answer_if_ollama_offline(real_help_index) -> None:
    settings = config.get_settings()

    def offline_handler(req: httpx.Request) -> httpx.Response:
        raise httpx.ConnectError("Connection refused", request=req)

    async with httpx.AsyncClient(transport=httpx.MockTransport(offline_handler)) as mock_client:
        res = await answer_help_question(
            question="How do I edit or copy the generated brief?",
            current_view="workspace",
            settings=settings,
            index=real_help_index,
            http_client=mock_client,
        )
    assert res.mode == "rag_live"
    assert res.grounded is True
    assert len(res.sources) >= 1
    assert "draft" in res.answer.lower() or "copy" in res.answer.lower()


@pytest.mark.asyncio
async def test_rag_routes_greetings_to_live_llm_synthesis(real_help_index) -> None:
    settings = config.get_settings()
    captured_prompts: list[str] = []

    def greeting_llm_handler(req: httpx.Request) -> httpx.Response:
        if req.url.path == "/api/chat":
            payload = json.loads(req.content.decode("utf-8"))
            captured_prompts.append(payload["messages"][-1]["content"])
            return httpx.Response(
                200,
                json={"message": {"content": "I am doing great! What project are we reviewing today?"}},
            )
        return httpx.Response(200, json={"status": "ok"})

    async with httpx.AsyncClient(transport=httpx.MockTransport(greeting_llm_handler)) as mock_client:
        res = await answer_help_question(
            question="hi",
            current_view="workspace",
            settings=settings,
            index=real_help_index,
            http_client=mock_client,
            use_llm=True,
        )

    assert len(captured_prompts) == 1
    assert "USER MESSAGE: hi" in captured_prompts[0]
    assert res.answer == "I am doing great! What project are we reviewing today?"
    assert res.grounded is False
    assert res.sources == []


@pytest.mark.asyncio
async def test_rag_keeps_top_hit_when_score_floor_exceeds_matched_threshold() -> None:
    from app.services.rag_help import HelpChunk

    sample_chunk = HelpChunk(
        doc_id="01-getting-started.md",
        title="Getting Started",
        section="Workflow",
        source="01-getting-started.md — Workflow",
        content="Step 1 lets you paste a client request.",
    )

    class _FixedScoreIndex:
        embedder = object()  # Non-TFIDF embedder -> hit_floor is at least 0.20

        def __init__(self, score: float) -> None:
            self._score = score

        def search(self, query: str, top_k: int = 3):
            return [(sample_chunk, self._score)]

    seen_prompts: list[str] = []

    def llm_handler(req: httpx.Request) -> httpx.Response:
        if req.url.path == "/api/chat":
            payload = json.loads(req.content.decode("utf-8"))
            seen_prompts.append(payload["messages"][-1]["content"])
            return httpx.Response(200, json={"message": {"content": "Synthetic answer."}})
        return httpx.Response(200, json={"status": "ok"})

    low_settings = config.Settings(rag_min_similarity=0.15)
    async with httpx.AsyncClient(transport=httpx.MockTransport(llm_handler)) as mock_client:
        matched = await answer_help_question(
            question="How does workflow start?",
            current_view="workspace",
            settings=low_settings,
            index=_FixedScoreIndex(0.18),  # >= 0.15 (docs_matched=True) but < 0.20 (hit_floor)
            http_client=mock_client,
            use_llm=True,
        )
        unmatched = await answer_help_question(
            question="How is the weather?",
            current_view="workspace",
            settings=low_settings,
            index=_FixedScoreIndex(0.10),  # < 0.15 (docs_matched=False)
            http_client=mock_client,
            use_llm=True,
        )

    assert matched.grounded is True
    assert matched.sources == ["01-getting-started.md — Workflow"]
    assert "RETRIEVED DOCUMENTATION" in seen_prompts[0]
    assert "Step 1 lets you paste a client request." in seen_prompts[0]

    assert unmatched.grounded is False
    assert unmatched.sources == []
    assert "RETRIEVED DOCUMENTATION" not in seen_prompts[1]


@pytest.mark.asyncio
async def test_rag_handles_greetings_cleanly_without_prompt_leak(real_help_index) -> None:
    settings = config.get_settings()
    for greeting in ("hi", "Hello!", "what can you do?"):
        res = await answer_help_question(
            question=greeting,
            current_view="workspace",
            settings=settings,
            index=real_help_index,
            use_llm=False,
        )
        assert res.grounded is True
        assert "BriefReady Help Assistant" in res.answer
        assert "show me the document" not in res.answer.lower()


def test_api_help_endpoint_accepts_short_greeting_and_rejects_empty(real_help_index) -> None:
    client = TestClient(app)
    bad = client.post("/api/help", json={"question": "   "})
    assert bad.status_code == 422

    hi_res = client.post("/api/help", json={"question": "hi"})
    assert hi_res.status_code == 200
    assert bool(hi_res.json()["answer"].strip())

    # Ensure offline fallback works via TestClient inside sandbox without calling external Ollama
    res = client.post("/api/help", json={"question": "Where do I paste the client's request?"})
    assert res.status_code == 200
    body = res.json()
    assert body["mode"] == "rag_live"
    assert body["grounded"] is True
    assert any("01-getting-started.md" in s for s in body["sources"])
