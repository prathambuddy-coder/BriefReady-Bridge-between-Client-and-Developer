"""Tests for BriefReady upgraded SaaS workspace, file extraction, exports, and contextual RAG."""

import asyncio
from io import BytesIO
from pathlib import Path
import sys

from docx import Document
from fastapi.testclient import TestClient
import numpy as np

BACKEND_ROOT = Path(__file__).resolve().parent.parent / "backend"
if str(BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(BACKEND_ROOT))

from app.config import Settings, get_settings  # noqa: E402
from app.main import create_app, rate_limiter  # noqa: E402
from app.schemas import (  # noqa: E402
    BriefAnalysisResponse,
    ClientQuestion,
    CompletenessSummary,
    ConfirmedItem,
    DeliverableItem,
    DimensionStatus,
    DraftBrief,
    HelpBriefContext,
    MissingItem,
    UnclearItem,
)
from app.services.rag_help import (  # noqa: E402
    REFUSAL_ANSWER,
    HelpIndex,
    answer_help_question,
    load_help_chunks,
)


def _build_client(tmp_path: Path) -> TestClient:
    rate_limiter.reset()
    test_settings = Settings(auth_db_path=tmp_path / "test_phase5.db", database_url="")
    app = create_app()
    app.dependency_overrides[get_settings] = lambda: test_settings
    return TestClient(app)


def _register_and_login(client: TestClient, email: str, name: str = "Workspace Owner") -> str:
    reg = client.post(
        "/api/auth/register",
        json={
            "full_name": name,
            "email": email,
            "password": "StrongPassword123!",
            "role": "Freelancer",
        },
    )
    assert reg.status_code == 201
    login = client.post(
        "/api/auth/login",
        json={"email": email, "password": "StrongPassword123!"},
    )
    assert login.status_code == 200
    return login.json()["access_token"]


def _sample_analysis() -> BriefAnalysisResponse:
    return BriefAnalysisResponse(
        mode="ollama_live",
        model_used="qwen2.5:3b",
        original_request="Build a 5-page portfolio site for my studio cleanly with a contact form.",
        confirmed_items=[
            ConfirmedItem(
                id="c1",
                category="Scope & Deliverables",
                statement="5-page studio portfolio website",
                exact_quote="5-page portfolio site for my studio",
                span=None,
            ),
            ConfirmedItem(
                id="c2",
                category="Features & Functionality",
                statement="Contact form",
                exact_quote="contact form",
                span=None,
            ),
        ],
        unclear_items=[
            UnclearItem(
                id="u1",
                category="Design & UX",
                vague_phrase="cleanly",
                ambiguity_reason="Subjective visual style needs concrete design direction.",
                suggested_question="Can you share 2-3 visual references or brand guidelines?",
                span=None,
            )
        ],
        missing_items=[
            MissingItem(
                id="m1",
                category="Timeline & Budget",
                missing_decision="Target launch date and budget cap",
                priority="High",
                suggested_question="What is your target launch date and fixed budget range?",
            )
        ],
        completeness_summary=CompletenessSummary(
            settled_dimensions=2,
            total_dimensions=6,
            percentage=33,
            note="Core deliverables identified; timeline, budget, and design style need clarification.",
            dimensions=[
                DimensionStatus(
                    dimension="Scope & Deliverables",
                    confirmed_count=1,
                    unclear_count=0,
                    missing_count=0,
                    status="Settled",
                ),
                DimensionStatus(
                    dimension="Features & Functionality",
                    confirmed_count=1,
                    unclear_count=0,
                    missing_count=0,
                    status="Settled",
                ),
                DimensionStatus(
                    dimension="Design & UX",
                    confirmed_count=0,
                    unclear_count=1,
                    missing_count=0,
                    status="Needs Clarification",
                ),
                DimensionStatus(
                    dimension="Technical Constraints",
                    confirmed_count=0,
                    unclear_count=0,
                    missing_count=0,
                    status="Missing",
                ),
                DimensionStatus(
                    dimension="Timeline & Budget",
                    confirmed_count=0,
                    unclear_count=0,
                    missing_count=1,
                    status="Missing",
                ),
                DimensionStatus(
                    dimension="Ownership & Acceptance",
                    confirmed_count=0,
                    unclear_count=0,
                    missing_count=0,
                    status="Missing",
                ),
            ],
        ),
        draft_brief=DraftBrief(
            project_goal="Studio Portfolio Website Redesign",
            confirmed_requirements=["5-page studio portfolio website", "Contact form"],
            target_timeline="To be confirmed",
            budget_and_constraints="To be confirmed",
            content_ownership="To be confirmed",
            definition_of_done="To be confirmed",
            unresolved_fields=[
                "Target Timeline",
                "Budget & Constraints",
                "Content Ownership",
                "Definition of Done",
            ],
        ),
        deliverables_checklist=[
            DeliverableItem(
                id="d1",
                title="5-page studio portfolio website",
                status="Confirmed",
                source_ref="Quote: 5-page portfolio site for my studio",
            ),
            DeliverableItem(
                id="d2",
                title="Budget & timeline sign-off",
                status="To be confirmed",
                source_ref="Missing decision",
            ),
        ],
        prioritized_questions=[
            ClientQuestion(
                id="q1",
                priority="High",
                category="Timeline & Budget",
                question="What is your target launch date and budget ceiling?",
                reason="Needed before estimating sprint milestones.",
            ),
            ClientQuestion(
                id="q2",
                priority="Medium",
                category="Design & UX",
                question="Could you share 2-3 reference sites you want us to mirror?",
                reason="Resolves ambiguous visual expectations.",
            ),
        ],
        warnings=[],
    )


def test_profile_update_endpoint(tmp_path: Path) -> None:
    client = _build_client(tmp_path)
    token = _register_and_login(client, "settings@briefready.dev", "Initial Name")
    headers = {"Authorization": f"Bearer {token}"}

    res = client.patch(
        "/api/auth/me",
        headers=headers,
        json={"full_name": "Updated Lead", "role": "Small Team / Agency"},
    )
    assert res.status_code == 200
    assert res.json()["full_name"] == "Updated Lead"
    assert res.json()["role"] == "Small Team / Agency"

    me = client.get("/api/auth/me", headers=headers)
    assert me.status_code == 200
    assert me.json()["full_name"] == "Updated Lead"


def test_extract_document_endpoint_txt_docx_and_validation(tmp_path: Path) -> None:
    client = _build_client(tmp_path)
    token = _register_and_login(client, "upload@briefready.dev")
    headers = {"Authorization": f"Bearer {token}"}

    txt_res = client.post(
        "/api/extract-document",
        headers=headers,
        files={"file": ("client_email.txt", b"Need a 4-page clinic site by July 1.", "text/plain")},
    )
    assert txt_res.status_code == 200
    assert "4-page clinic site" in txt_res.json()["extracted_text"]

    doc = Document()
    doc.add_paragraph("Client Requirements Brief")
    tbl = doc.add_table(rows=1, cols=2)
    tbl.rows[0].cells[0].text = "Timeline"
    tbl.rows[0].cells[1].text = "August 10, 2026"
    buf = BytesIO()
    doc.save(buf)

    docx_res = client.post(
        "/api/extract-document",
        headers=headers,
        files={
            "file": (
                "scope.docx",
                buf.getvalue(),
                "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
            )
        },
    )
    assert docx_res.status_code == 200
    extracted = docx_res.json()["extracted_text"]
    assert "Client Requirements Brief" in extracted
    assert "August 10, 2026" in extracted

    bad_ext = client.post(
        "/api/extract-document",
        headers=headers,
        files={"file": ("malware.exe", b"MZ1234", "application/octet-stream")},
    )
    assert bad_ext.status_code == 422


def test_workspace_persistence_stats_and_user_isolation(tmp_path: Path, monkeypatch) -> None:
    client = _build_client(tmp_path)
    token_a = _register_and_login(client, "alice@briefready.dev", "Alice")
    token_b = _register_and_login(client, "bob@briefready.dev", "Bob")

    async def fake_analyze(*, request_text: str, settings: Settings) -> BriefAnalysisResponse:
        return _sample_analysis()

    monkeypatch.setattr("app.main.analyze_client_request", fake_analyze)

    headers_a = {"Authorization": f"Bearer {token_a}"}
    headers_b = {"Authorization": f"Bearer {token_b}"}

    analyze_res = client.post(
        "/api/analyze",
        headers=headers_a,
        json={"request_text": "Build a 5-page portfolio site cleanly with a contact form."},
    )
    assert analyze_res.status_code == 200
    history_id = analyze_res.json()["history_id"]
    assert isinstance(history_id, int)

    hist_before = client.get("/api/history", headers=headers_a).json()
    assert hist_before["analysis_count"] == 1
    assert hist_before["pending_clarifications"] == 2
    assert hist_before["recently_updated_count"] == 1
    assert hist_before["items"][0]["identified_requirements_count"] == 3

    patch_payload = {
        "project_title": "Custom Studio Redesign",
        "workspace_state": {
            "project_title": "Custom Studio Redesign",
            "project_overview": "5-page studio website with responsive contact flow.",
            "project_objectives": "Showcase architectural case studies.",
            "functional_requirements": ["5-page portfolio", "Contact form"],
            "non_functional_requirements": ["Mobile responsive"],
            "project_scope": "5-page website",
            "out_of_scope_items": ["Photography shoot (To Be Confirmed)"],
            "technical_considerations": "Static hosting",
            "assumptions": ["Visual style remains To Be Confirmed."],
            "to_be_confirmed_items": ["Target timeline (To Be Confirmed)"],
            "target_timeline": "June 30, 2026",
            "budget_and_constraints": "To be confirmed",
            "content_ownership": "Client owns copy",
            "definition_of_done": "Deployed to production",
            "checklist": [
                {
                    "id": "d1",
                    "title": "5-page studio portfolio website",
                    "status": "Confirmed",
                    "source_ref": "Quote",
                    "checked": True,
                }
            ],
            "questions": [
                {
                    "id": "q1",
                    "priority": "High",
                    "category": "Timeline & Budget",
                    "question": "What is your budget ceiling?",
                    "reason": "Locks sprint estimate.",
                    "related_to": "Missing decision: budget",
                    "resolved": True,
                }
            ],
        },
    }

    patch_res = client.patch(f"/api/history/{history_id}", headers=headers_a, json=patch_payload)
    assert patch_res.status_code == 200
    assert patch_res.json()["project_goal"] == "Custom Studio Redesign"
    assert patch_res.json()["unresolved_questions_count"] == 0
    assert patch_res.json()["workspace_state"]["checklist"][0]["checked"] is True

    # Cross-account isolation: Bob cannot modify Alice's brief.
    cross_res = client.patch(f"/api/history/{history_id}", headers=headers_b, json=patch_payload)
    assert cross_res.status_code == 404


def test_export_pdf_and_docx_contain_real_brief_data(tmp_path: Path) -> None:
    client = _build_client(tmp_path)
    token = _register_and_login(client, "export@briefready.dev")
    headers = {"Authorization": f"Bearer {token}"}

    export_payload = {
        "project_title": "Custom Studio Redesign",
        "completeness_percentage": 67,
        "settled_dimensions": 4,
        "total_dimensions": 6,
        "workspace_state": {
            "project_title": "Custom Studio Redesign",
            "project_overview": "Build a verified 5-page portfolio site.",
            "project_objectives": "Present studio case studies clearly.",
            "functional_requirements": ["5-page portfolio", "Interactive contact form"],
            "non_functional_requirements": ["Responsive mobile layout"],
            "project_scope": "5 pages plus inquiry form",
            "out_of_scope_items": ["Print collateral (To Be Confirmed)"],
            "technical_considerations": "Vercel deployment",
            "assumptions": ["Branding style needs confirmation"],
            "to_be_confirmed_items": ["Budget ceiling (To Be Confirmed)"],
            "target_timeline": "July 15, 2026",
            "budget_and_constraints": "To be confirmed",
            "content_ownership": "Client provides project photos",
            "definition_of_done": "Mobile QA passed",
            "checklist": [
                {
                    "id": "d1",
                    "title": "Portfolio homepage and case grid",
                    "status": "Confirmed",
                    "source_ref": "Explicit client quote",
                    "checked": True,
                }
            ],
            "questions": [
                {
                    "id": "q1",
                    "priority": "High",
                    "category": "Timeline & Budget",
                    "question": "Please confirm your target budget band.",
                    "reason": "Needed prior to sprint scheduling.",
                    "related_to": "Budget ceiling",
                    "resolved": False,
                }
            ],
        },
        "confirmed_items": [
            {
                "id": "c1",
                "category": "Scope & Deliverables",
                "statement": "5-page portfolio website",
                "exact_quote": "5-page portfolio website",
                "span": None,
            }
        ],
        "unclear_items": [],
        "missing_items": [],
        "warnings": [],
    }

    pdf_res = client.post("/api/export/pdf", headers=headers, json=export_payload)
    assert pdf_res.status_code == 200
    assert pdf_res.headers["content-type"].startswith("application/pdf")
    assert pdf_res.content.startswith(b"%PDF")

    docx_res = client.post("/api/export/docx", headers=headers, json=export_payload)
    assert docx_res.status_code == 200
    assert docx_res.content.startswith(b"PK")

    doc = Document(BytesIO(docx_res.content))
    all_text = "\n".join([p.text for p in doc.paragraphs] + [
        cell.text for tbl in doc.tables for row in tbl.rows for cell in row.cells
    ])
    assert "Custom Studio Redesign" in all_text
    assert "Portfolio homepage and case grid" in all_text
    assert "Please confirm your target budget band." in all_text


class _KeywordStubEmbedder:
    """Fast deterministic embedder matching BriefReady doc terms without disk/HF model loads."""

    KEYWORDS = (
        "paste",
        "request",
        "confirmed",
        "unclear",
        "missing",
        "vague",
        "completeness",
        "question",
        "brief",
        "checklist",
        "export",
        "assistant",
        "privacy",
    )

    def encode(self, texts: list[str]) -> np.ndarray:
        rows: list[list[float]] = []
        for text in texts:
            lower = text.lower()
            vec = [1.0 if kw in lower else 0.0 for kw in self.KEYWORDS]
            rows.append(vec)
        return np.asarray(rows, dtype=np.float32)


def test_contextual_help_with_brief_snapshot_and_refusal() -> None:
    chunks = load_help_chunks(Path("docs/help"))
    index = HelpIndex(chunks=chunks, embedder=_KeywordStubEmbedder())
    settings = Settings()

    snapshot = HelpBriefContext(
        project_goal="Salon Booking Website",
        settled_dimensions=2,
        total_dimensions=6,
        completeness_percentage=33,
        confirmed_statements=["Calendar scheduling"],
        unclear_phrases=['"ASAP": Urgent phrasing without exact calendar date'],
        missing_decisions=["[Timeline & Budget] Fixed budget cap"],
        pending_questions=["[High] What exact launch date do you need?"],
    )

    in_scope = asyncio.run(
        answer_help_question(
            question="What should I ask the client for this brief?",
            current_view="dashboard",
            settings=settings,
            index=index,
            use_llm=False,
            brief_context=snapshot,
        )
    )
    assert in_scope.grounded is True
    assert "Active Workspace Snapshot (read-only)" in in_scope.sources
    assert "Salon Booking Website" in in_scope.answer
    assert "What exact launch date do you need?" in in_scope.answer

    out_of_scope = asyncio.run(
        answer_help_question(
            question="What is the live Bitcoin price right now in USD?",
            current_view="dashboard",
            settings=settings,
            index=index,
            use_llm=False,
            brief_context=snapshot,
        )
    )
    assert out_of_scope.grounded is False
    assert out_of_scope.answer == REFUSAL_ANSWER
