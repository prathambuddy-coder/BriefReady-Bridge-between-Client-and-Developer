"""Authentication and SQLite session persistence tests."""

import sqlite3
import sys
from pathlib import Path

from fastapi.testclient import TestClient
import pytest

BACKEND_ROOT = Path(__file__).resolve().parent.parent / "backend"
if str(BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(BACKEND_ROOT))

from app import config  # noqa: E402
from app.main import app, get_auth_db, rate_limiter  # noqa: E402
from app.services.auth_db import AuthDatabase  # noqa: E402
from app.services.verifier import verify_and_build_response  # noqa: E402
from app.services_types import RawConfirmedItem, RawExtractionOutput, RawMissingItem  # noqa: E402


@pytest.fixture
def auth_client(tmp_path: Path):
    """TestClient wired to a fresh per-test SQLite database with no auth bypass."""
    rate_limiter.reset()
    db_path = tmp_path / "test_auth.db"
    db = AuthDatabase(db_path)
    app.dependency_overrides[get_auth_db] = lambda: db
    try:
        yield TestClient(app), db_path
    finally:
        app.dependency_overrides.pop(get_auth_db, None)


def test_protected_endpoints_reject_unauthenticated_requests(auth_client) -> None:
    client, _ = auth_client

    assert client.get("/api/auth/me").status_code == 401
    assert client.get("/api/history").status_code == 401
    assert (
        client.post(
            "/api/analyze",
            json={"request_text": "Build a modern booking site with calendar and reminders."},
        ).status_code
        == 401
    )
    assert client.post("/api/help", json={"question": "hi"}).status_code == 401


def test_register_stores_salted_hash_and_rejects_duplicates_or_weak_passwords(auth_client) -> None:
    client, db_path = auth_client
    raw_password = "StrongPass!2026"

    res = client.post(
        "/api/auth/register",
        json={
            "full_name": "Alex Rivera",
            "email": "Alex.Rivera@Studio.dev",
            "password": raw_password,
            "role": "Freelancer",
        },
    )
    assert res.status_code == 201
    body = res.json()
    assert body["user"]["email"] == "alex.rivera@studio.dev"
    assert body["user"]["full_name"] == "Alex Rivera"
    assert body["user"]["role"] == "Freelancer"

    # Raw password must never be stored in plaintext inside the SQLite file,
    # and the DB row should store a per-user 16-byte salt (32 hex) + 32-byte scrypt hash (64 hex).
    raw_db_bytes = db_path.read_bytes()
    assert raw_password.encode("utf-8") not in raw_db_bytes
    with sqlite3.connect(db_path) as conn:
        row = conn.execute(
            "SELECT password_salt, password_hash FROM users WHERE email = ?",
            ("alex.rivera@studio.dev",),
        ).fetchone()
    assert row is not None
    salt_hex, pw_hash_hex = row
    assert len(salt_hex) == 32
    assert len(pw_hash_hex) == 64
    assert pw_hash_hex != raw_password

    # Duplicate email (case-insensitive) must be rejected cleanly.
    dup = client.post(
        "/api/auth/register",
        json={
            "full_name": "Duplicate User",
            "email": "alex.rivera@studio.dev",
            "password": raw_password,
            "role": "Small Team / Agency",
        },
    )
    assert dup.status_code == 409

    # Short (<8 char) password or malformed email fails Pydantic validation.
    weak = client.post(
        "/api/auth/register",
        json={
            "full_name": "Short Pass",
            "email": "short@studio.dev",
            "password": "123",
            "role": "Freelancer",
        },
    )
    assert weak.status_code == 422

    bad_email = client.post(
        "/api/auth/register",
        json={
            "full_name": "Bad Email",
            "email": "not-an-email",
            "password": raw_password,
            "role": "Freelancer",
        },
    )
    assert bad_email.status_code == 422


def test_login_verify_protected_routes_and_logout_lifecycle(
    auth_client,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    client, db_path = auth_client

    # Unknown account -> 401
    unknown = client.post(
        "/api/auth/login",
        json={"email": "nobody@studio.dev", "password": "StrongPass!2026"},
    )
    assert unknown.status_code == 401

    # Register account first
    reg = client.post(
        "/api/auth/register",
        json={
            "full_name": "Maya Lin",
            "email": "maya@agency.io",
            "password": "CorrectPassword99",
            "role": "Small Team / Agency",
        },
    )
    assert reg.status_code == 201

    # Wrong password -> 401
    wrong = client.post(
        "/api/auth/login",
        json={"email": "maya@agency.io", "password": "WrongPassword99"},
    )
    assert wrong.status_code == 401

    # Valid credentials -> 200 with bearer token
    login = client.post(
        "/api/auth/login",
        json={"email": "MAYA@agency.io", "password": "CorrectPassword99"},
    )
    assert login.status_code == 200
    auth_body = login.json()
    token = auth_body["access_token"]
    assert auth_body["token_type"] == "bearer"
    assert auth_body["user"]["email"] == "maya@agency.io"
    assert auth_body["user"]["role"] == "Small Team / Agency"

    headers = {"Authorization": f"Bearer {token}"}

    # Reopen AuthDatabase on same path to confirm persistence across instances
    reopened_db = AuthDatabase(db_path)
    persisted_user = reopened_db.get_user_by_token(token)
    assert persisted_user is not None
    assert persisted_user.email == "maya@agency.io"

    # GET /api/auth/me returns user profile
    me = client.get("/api/auth/me", headers=headers)
    assert me.status_code == 200
    assert me.json()["full_name"] == "Maya Lin"

    # Protected POST /api/analyze succeeds when authenticated
    async def fake_analyze(*, request_text: str, settings: config.Settings, http_client=None):
        raw = RawExtractionOutput(
            project_goal="Build a salon booking portal",
            confirmed_items=[
                RawConfirmedItem(
                    category="Features & Functionality",
                    statement="Booking portal",
                    exact_quote="booking site",
                )
            ],
            missing_items=[
                RawMissingItem(
                    category="Timeline & Budget",
                    missing_decision="Target launch date",
                    priority="High",
                    suggested_question="When would you like to launch?",
                )
            ],
        )
        return verify_and_build_response(raw=raw, original_request=request_text, model_used=settings.ollama_model)

    monkeypatch.setattr("app.main.analyze_client_request", fake_analyze)
    analyze = client.post(
        "/api/analyze",
        headers=headers,
        json={"request_text": "Build a salon booking site with SMS appointment alerts."},
    )
    assert analyze.status_code == 200

    # Logout revokes DB session so subsequent /api/auth/me is rejected
    logout = client.post("/api/auth/logout", headers=headers)
    assert logout.status_code == 200
    assert client.get("/api/auth/me", headers=headers).status_code == 401


def test_user_query_history_is_isolated_per_account(
    auth_client,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    client, db_path = auth_client

    async def fake_analyze(*, request_text: str, settings: config.Settings, http_client=None):
        raw = RawExtractionOutput(
            project_goal=f"Project: {request_text[:28]}",
            confirmed_items=[
                RawConfirmedItem(
                    category="Features & Functionality",
                    statement="Core requested flow",
                    exact_quote=request_text.split()[0],
                )
            ],
            missing_items=[
                RawMissingItem(
                    category="Timeline & Budget",
                    missing_decision="Target deadline",
                    priority="High",
                    suggested_question="When do you want this delivered?",
                )
            ],
        )
        return verify_and_build_response(raw=raw, original_request=request_text, model_used=settings.ollama_model)

    async def fake_help(**_kwargs):
        from app.schemas import HelpResponse

        return HelpResponse(
            mode="rag_live",
            answer="Use the Request panel to analyze a pasted client message.",
            grounded=True,
            sources=["01-getting-started.md"],
            refusal_reason=None,
        )

    monkeypatch.setattr("app.main.analyze_client_request", fake_analyze)
    monkeypatch.setattr("app.main.answer_help_question", fake_help)

    # Register & sign in User A
    assert (
        client.post(
            "/api/auth/register",
            json={
                "full_name": "User Alpha",
                "email": "alpha@briefready.dev",
                "password": "AlphaPassword1",
                "role": "Freelancer",
            },
        ).status_code
        == 201
    )
    login_a = client.post(
        "/api/auth/login",
        json={"email": "alpha@briefready.dev", "password": "AlphaPassword1"},
    )
    assert login_a.status_code == 200
    headers_a = {"Authorization": f"Bearer {login_a.json()['access_token']}"}

    # New account starts with zero recorded queries
    empty_a = client.get("/api/history", headers=headers_a).json()
    assert empty_a["total_queries"] == 0
    assert empty_a["analysis_count"] == 0
    assert empty_a["help_count"] == 0
    assert empty_a["items"] == []
    assert empty_a["help_items"] == []

    # User A runs 2 client brief analyses and 1 help question
    assert (
        client.post(
            "/api/analyze",
            headers=headers_a,
            json={"request_text": "Bakery website with menu page and map location."},
        ).status_code
        == 200
    )
    assert (
        client.post(
            "/api/analyze",
            headers=headers_a,
            json={"request_text": "Portfolio website with case study gallery and contact form."},
        ).status_code
        == 200
    )
    assert (
        client.post(
            "/api/help",
            headers=headers_a,
            json={"question": "Where do I paste the client's request?"},
        ).status_code
        == 200
    )

    hist_a = client.get("/api/history", headers=headers_a).json()
    assert hist_a["total_queries"] == 3
    assert hist_a["analysis_count"] == 2
    assert hist_a["help_count"] == 1
    assert len(hist_a["items"]) == 2
    assert len(hist_a["help_items"]) == 1
    # Ordered newest first
    assert "Portfolio" in hist_a["items"][0]["request_text"]
    assert hist_a["items"][0]["analysis"]["original_request"] == hist_a["items"][0]["request_text"]
    entry_a_id = hist_a["items"][0]["id"]

    # User A signs out; User B registers & signs in as a brand new account
    assert client.post("/api/auth/logout", headers=headers_a).status_code == 200
    assert (
        client.post(
            "/api/auth/register",
            json={
                "full_name": "User Beta",
                "email": "beta@briefready.dev",
                "password": "BetaPassword1",
                "role": "Project Coordinator",
            },
        ).status_code
        == 201
    )
    login_b = client.post(
        "/api/auth/login",
        json={"email": "beta@briefready.dev", "password": "BetaPassword1"},
    )
    assert login_b.status_code == 200
    headers_b = {"Authorization": f"Bearer {login_b.json()['access_token']}"}

    # User B must have zero queries registered in the database
    hist_b = client.get("/api/history", headers=headers_b).json()
    assert hist_b["total_queries"] == 0
    assert hist_b["analysis_count"] == 0
    assert hist_b["help_count"] == 0
    assert hist_b["items"] == []

    # User B must not be able to delete User A's history entry
    cross_delete = client.delete(f"/api/history/{entry_a_id}", headers=headers_b)
    assert cross_delete.status_code == 404

    # User B submits 1 analysis
    assert (
        client.post(
            "/api/analyze",
            headers=headers_b,
            json={"request_text": "Dental clinic booking flow with calendar reminders."},
        ).status_code
        == 200
    )
    assert client.get("/api/history", headers=headers_b).json()["total_queries"] == 1

    # Re-login User A against the persisted SQLite DB: all 3 queries must remain intact
    assert client.post("/api/auth/logout", headers=headers_b).status_code == 200
    relogin_a = client.post(
        "/api/auth/login",
        json={"email": "alpha@briefready.dev", "password": "AlphaPassword1"},
    )
    assert relogin_a.status_code == 200
    headers_a2 = {"Authorization": f"Bearer {relogin_a.json()['access_token']}"}

    reopened_db = AuthDatabase(db_path)
    assert reopened_db.get_user_query_counts(relogin_a.json()["user"]["id"]) == (2, 1)

    hist_a2 = client.get("/api/history", headers=headers_a2).json()
    assert hist_a2["total_queries"] == 3

    # Deleting 1 entry & clearing User A history only removes User A's entries
    del_one = client.delete(f"/api/history/{entry_a_id}", headers=headers_a2)
    assert del_one.status_code == 200
    assert client.get("/api/history", headers=headers_a2).json()["total_queries"] == 2

    clear_a = client.delete("/api/history", headers=headers_a2)
    assert clear_a.status_code == 200
    assert client.get("/api/history", headers=headers_a2).json()["total_queries"] == 0

    # User B's entry in SQLite must still be untouched
    relogin_b = client.post(
        "/api/auth/login",
        json={"email": "beta@briefready.dev", "password": "BetaPassword1"},
    )
    assert reopened_db.get_user_query_counts(relogin_b.json()["user"]["id"]) == (1, 0)
