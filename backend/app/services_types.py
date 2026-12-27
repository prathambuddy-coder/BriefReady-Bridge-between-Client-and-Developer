"""Internal raw Pydantic models representing the compact LLM JSON output."""

from typing import Literal
from pydantic import BaseModel, Field

from .schemas import PriorityLevel, RequirementCategory


class RawConfirmedItem(BaseModel):
    category: RequirementCategory
    statement: str = Field(..., min_length=1)
    exact_quote: str = Field(..., min_length=1)


class RawUnclearItem(BaseModel):
    category: RequirementCategory
    vague_phrase: str = Field(..., min_length=1)
    ambiguity_reason: str = Field(..., min_length=1)
    suggested_question: str = Field(..., min_length=1)


class RawMissingItem(BaseModel):
    category: RequirementCategory
    missing_decision: str = Field(..., min_length=1)
    priority: PriorityLevel
    suggested_question: str = ""


class RawDeliverable(BaseModel):
    title: str = Field(..., min_length=1)
    status: Literal["Confirmed", "To be confirmed"]
    source_ref: str = ""


class RawClientQuestion(BaseModel):
    priority: PriorityLevel
    category: RequirementCategory
    question: str = Field(..., min_length=1)
    reason: str = ""


class RawExtractionOutput(BaseModel):
    """Schema mapped from compact local-model JSON output."""

    project_goal: str = "To be confirmed"
    confirmed_items: list[RawConfirmedItem] = Field(default_factory=list)
    unclear_items: list[RawUnclearItem] = Field(default_factory=list)
    missing_items: list[RawMissingItem] = Field(default_factory=list)
    target_timeline: str = "To be confirmed"
    budget_and_constraints: str = "To be confirmed"
    content_ownership: str = "To be confirmed"
    definition_of_done: str = "To be confirmed"
    deliverables: list[RawDeliverable] = Field(default_factory=list)
    prioritized_questions: list[RawClientQuestion] = Field(default_factory=list)
