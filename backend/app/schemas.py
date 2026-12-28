"""Strict Pydantic v2 schemas for BriefReady API contracts."""

import re
from typing import Literal
from pydantic import BaseModel, ConfigDict, Field, field_validator

from .config import get_settings

RequirementCategory = Literal[
    "Scope & Deliverables",
    "Features & Functionality",
    "Design & UX",
    "Technical Constraints",
    "Timeline & Budget",
    "Ownership & Acceptance",
]

PriorityLevel = Literal["High", "Medium", "Low"]


class AnalyzeRequest(BaseModel):
    """Input payload containing a single pasted informal client request."""

    model_config = ConfigDict(str_strip_whitespace=True)

    request_text: str = Field(
        ...,
        description="Raw client request pasted by the user (20 to 6,000 characters).",
    )

    @field_validator("request_text")
    @classmethod
    def validate_request_length(cls, value: str) -> str:
        settings = get_settings()
        if len(value) < settings.min_request_chars:
            raise ValueError(
                f"Request text must be at least {settings.min_request_chars} non-whitespace characters."
            )
        if len(value) > settings.max_request_chars:
            raise ValueError(
                f"Request text must not exceed {settings.max_request_chars} characters."
            )
        return value


class TextSpan(BaseModel):
    """Character offsets locating an exact quote inside original_request."""

    start: int = Field(..., ge=0)
    end: int = Field(..., ge=0)


class ConfirmedItem(BaseModel):
    """Explicitly stated requirement backed by verbatim source wording."""

    id: str
    category: RequirementCategory
    statement: str = Field(..., min_length=1)
    exact_quote: str = Field(..., min_length=1)
    span: TextSpan | None = None


class UnclearItem(BaseModel):
    """Mentioned wording that is too vague or ambiguous to act on confidently."""

    id: str
    category: RequirementCategory
    vague_phrase: str = Field(..., min_length=1)
    ambiguity_reason: str = Field(..., min_length=1)
    suggested_question: str = Field(..., min_length=1)
    span: TextSpan | None = None


class MissingItem(BaseModel):
    """Relevant project decision absent from the request; quote must remain null."""

    id: str
    category: RequirementCategory
    missing_decision: str = Field(..., min_length=1)
    priority: PriorityLevel
    suggested_question: str = Field(..., min_length=1)
    quote: None = Field(default=None, description="Always null; never fabricate quotes for missing decisions.")


class DimensionStatus(BaseModel):
    """Completeness summary for one of the six core brief dimensions."""

    dimension: RequirementCategory
    confirmed_count: int = Field(..., ge=0)
    unclear_count: int = Field(..., ge=0)
    missing_count: int = Field(..., ge=0)
    status: Literal["Settled", "Needs Clarification", "Missing"]


class CompletenessSummary(BaseModel):
    """Review aid summarizing how many core brief dimensions have settled answers."""

    settled_dimensions: int = Field(..., ge=0, le=6)
    total_dimensions: int = Field(default=6, ge=1)
    percentage: int = Field(..., ge=0, le=100)
    note: str = Field(
        default="Review aid only — shows unresolved categories and does not guarantee exhaustive discovery."
    )
    dimensions: list[DimensionStatus]


class DraftBrief(BaseModel):
    """Structured brief built strictly from confirmed facts; unresolved fields say 'To be confirmed'."""

    project_goal: str
    confirmed_requirements: list[str]
    target_timeline: str = "To be confirmed"
    budget_and_constraints: str = "To be confirmed"
    content_ownership: str = "To be confirmed"
    definition_of_done: str = "To be confirmed"
    unresolved_fields: list[str]


class DeliverableItem(BaseModel):
    """Actionable deliverable row in the generated checklist."""

    id: str
    title: str = Field(..., min_length=1)
    status: Literal["Confirmed", "To be confirmed"]
    source_ref: str


class ClientQuestion(BaseModel):
    """Prioritized clarification question ready to copy and send to the client."""

    id: str
    priority: PriorityLevel
    category: RequirementCategory
    question: str = Field(..., min_length=1)
    reason: str = Field(..., min_length=1)


class BriefAnalysisResponse(BaseModel):
    """Validated top-level response returned by POST /api/analyze."""

    mode: Literal["phase1_stub", "ollama_live", "cloud_api"]
    model_used: str
    original_request: str
    confirmed_items: list[ConfirmedItem]
    unclear_items: list[UnclearItem]
    missing_items: list[MissingItem]
    completeness_summary: CompletenessSummary
    draft_brief: DraftBrief
    deliverables_checklist: list[DeliverableItem]
    prioritized_questions: list[ClientQuestion]
    warnings: list[str] = Field(default_factory=list)
    history_id: int | None = None


class HelpBriefContext(BaseModel):
    """Optional read-only snapshot of the currently open brief for BriefReady Assistant."""

    project_goal: str | None = None
    settled_dimensions: int = Field(default=0, ge=0, le=6)
    total_dimensions: int = Field(default=6, ge=1)
    completeness_percentage: int = Field(default=0, ge=0, le=100)
    confirmed_statements: list[str] = Field(default_factory=list)
    unclear_phrases: list[str] = Field(default_factory=list)
    missing_decisions: list[str] = Field(default_factory=list)
    pending_questions: list[str] = Field(default_factory=list)


class HelpRequest(BaseModel):
    """Input payload for the scoped RAG interactive help widget."""

    model_config = ConfigDict(str_strip_whitespace=True)

    question: str = Field(..., min_length=1, max_length=500)
    current_view: str | None = Field(default=None, max_length=64)
    brief_context: HelpBriefContext | None = None


class HelpResponse(BaseModel):
    """Response from POST /api/help strictly grounded in product docs."""

    mode: Literal["phase1_stub", "rag_live"]
    answer: str
    grounded: bool
    model_used: str | None = None
    sources: list[str] = Field(default_factory=list)
    refusal_reason: str | None = None


class HealthResponse(BaseModel):
    """Service and LLM provider readiness status returned by GET /api/health."""

    status: Literal["ok"]
    service: str
    version: str
    llm_mode: Literal["local_ollama", "adaption_api"]
    ollama_base_url: str
    ollama_model: str
    rag_ollama_model: str = "llama3.2:3b"
    ollama_reachable: bool
    available_models: list[str] = Field(default_factory=list)


_EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")
AccountRole = Literal["Freelancer", "Small Team / Agency", "Project Coordinator"]


class RegisterRequest(BaseModel):
    """Account registration payload stored in the local database."""

    model_config = ConfigDict(str_strip_whitespace=True)

    full_name: str = Field(..., min_length=2, max_length=80)
    email: str = Field(..., min_length=5, max_length=120)
    password: str = Field(..., min_length=8, max_length=128)
    role: AccountRole = "Freelancer"

    @field_validator("email")
    @classmethod
    def validate_email_format(cls, value: str) -> str:
        norm = value.lower()
        if not _EMAIL_RE.match(norm):
            raise ValueError("Please enter a valid email address.")
        return norm


class LoginRequest(BaseModel):
    """Login credential payload verified against the database."""

    model_config = ConfigDict(str_strip_whitespace=True)

    email: str = Field(..., min_length=5, max_length=120)
    password: str = Field(..., min_length=1, max_length=128)

    @field_validator("email")
    @classmethod
    def normalize_email(cls, value: str) -> str:
        norm = value.lower()
        if not _EMAIL_RE.match(norm):
            raise ValueError("Please enter a valid email address.")
        return norm


class UserPublic(BaseModel):
    """Public user profile returned to the frontend (never includes password hashes)."""

    id: int
    full_name: str
    email: str
    role: str
    created_at: str


class RegisterResponse(BaseModel):
    """Account creation confirmation returned by POST /api/auth/register."""

    user: UserPublic
    message: str


class AuthResponse(BaseModel):
    """Authenticated session payload returned by POST /api/auth/login."""

    access_token: str
    token_type: Literal["bearer"] = "bearer"
    user: UserPublic


class LogoutResponse(BaseModel):
    """Session revocation confirmation."""

    message: str


class UpdateProfileRequest(BaseModel):
    """User account settings update payload."""

    model_config = ConfigDict(str_strip_whitespace=True)

    full_name: str = Field(..., min_length=2, max_length=80)
    role: AccountRole = "Freelancer"


class EditableChecklistRow(BaseModel):
    """Interactive deliverable checklist row stored per saved brief."""

    id: str
    title: str
    status: Literal["Confirmed", "To be confirmed"]
    source_ref: str
    checked: bool = False


class EditableQuestionRow(BaseModel):
    """Editable client clarification question stored per saved brief."""

    id: str
    priority: PriorityLevel
    category: RequirementCategory
    question: str
    reason: str
    related_to: str | None = None
    resolved: bool = False


class WorkspaceState(BaseModel):
    """User-edited brief sections, deliverables checklist, and clarification tracking."""

    project_title: str = ""
    project_overview: str = ""
    project_objectives: str = ""
    functional_requirements: list[str] = Field(default_factory=list)
    non_functional_requirements: list[str] = Field(default_factory=list)
    project_scope: str = ""
    out_of_scope_items: list[str] = Field(default_factory=list)
    technical_considerations: str = ""
    assumptions: list[str] = Field(default_factory=list)
    to_be_confirmed_items: list[str] = Field(default_factory=list)
    target_timeline: str = "To be confirmed"
    budget_and_constraints: str = "To be confirmed"
    content_ownership: str = "To be confirmed"
    definition_of_done: str = "To be confirmed"
    checklist: list[EditableChecklistRow] = Field(default_factory=list)
    questions: list[EditableQuestionRow] = Field(default_factory=list)


class UpdateHistoryWorkspaceRequest(BaseModel):
    """Persists inline brief, checklist, and question edits to a saved history entry."""

    project_title: str | None = Field(default=None, max_length=240)
    workspace_state: WorkspaceState


class AnalysisHistoryEntry(BaseModel):
    """Persisted brief analysis owned by the signed-in user."""

    id: int
    request_preview: str
    project_goal: str
    request_text: str
    confirmed_count: int
    unclear_count: int
    missing_count: int
    completeness_percentage: int
    analysis_status: Literal["Completed", "Needs Clarification", "Incomplete"]
    identified_requirements_count: int
    unresolved_questions_count: int
    created_at: str
    updated_at: str
    analysis: BriefAnalysisResponse
    workspace_state: WorkspaceState | None = None


class HelpHistoryEntry(BaseModel):
    """Persisted help assistant query owned by the signed-in user."""

    id: int
    question: str
    answer: str
    grounded: bool
    sources: list[str]
    created_at: str


class UserHistoryResponse(BaseModel):
    """Full per-user query counts, dashboard statistics, and saved history entries."""

    total_queries: int
    analysis_count: int
    help_count: int
    completed_analyses: int
    pending_clarifications: int
    recently_updated_count: int
    items: list[AnalysisHistoryEntry]
    help_items: list[HelpHistoryEntry]


class DeleteHistoryResponse(BaseModel):
    """Confirmation after removing one or all user history entries."""

    deleted_count: int
    message: str


class DocumentExtractResponse(BaseModel):
    """Extracted text payload returned when uploading a client brief file."""

    filename: str
    extracted_text: str
    char_count: int
    truncated: bool = False
    warning: str | None = None


class ExportBriefRequest(BaseModel):
    """Structured brief, evidence, checklist, and questions payload for PDF/DOCX export."""

    project_title: str = Field(..., min_length=1, max_length=240)
    completeness_percentage: int = Field(default=0, ge=0, le=100)
    settled_dimensions: int = Field(default=0, ge=0, le=6)
    total_dimensions: int = Field(default=6, ge=1)
    workspace_state: WorkspaceState
    confirmed_items: list[ConfirmedItem] = Field(default_factory=list)
    unclear_items: list[UnclearItem] = Field(default_factory=list)
    missing_items: list[MissingItem] = Field(default_factory=list)
    warnings: list[str] = Field(default_factory=list)
