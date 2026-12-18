"""
Pydantic schemas for investigation API requests and responses.
Structured output for AI investigation results.
"""
from datetime import datetime
from typing import Annotated, Any

from pydantic import BaseModel, Field

from app.domain.value_objects import ConfidenceLevel, EvidenceRecord, FailedFix, Hypothesis, RankedAction


# =============================================================================
# Request Schemas
# =============================================================================

class InvestigationRequest(BaseModel):
    """Request to investigate an incident."""

    incident_id: str = Field(
        ...,
        min_length=3,
        description="Incident ID to investigate",
        examples=["INC-20261218-A1B2C3"],
    )
    query: str = Field(
        ...,
        min_length=3,
        max_length=2000,
        description="Investigation question. Include symptoms, timing, recent changes, errors.",
        examples=["Checkout requests to payments-api started timing out after 30s around 14:05 UTC, shortly after a deploy. Error rate 18%. What is the most likely cause, and what should we check first?"],
    )
    service: str | None = Field(
        None,
        max_length=100,
        description="Limit evidence recall to this service",
        examples=["payments-api"],
    )
    max_tokens: int = Field(
        4096,
        ge=256,
        le=16384,
        description="Maximum tokens for Hindsight recall context",
        examples=[4096],
    )


class VerificationRequest(BaseModel):
    """Request to verify or reject an investigation."""

    action: str = Field(
        ...,
        description="Verification action: 'verify' or 'reject'",
        examples=["verify"],
    )
    verified_by: str = Field(
        ...,
        min_length=1,
        max_length=100,
        description="Identifier of the person verifying",
        examples=["engineer@example.com"],
    )
    notes: str | None = Field(
        None,
        max_length=2000,
        description="Optional verification notes",
        examples=["Confirmed root cause matches production fix. Pool size increased to 50."],
    )


# =============================================================================
# Response Schemas (Structured AI Output)
# =============================================================================

class HypothesisResponse(BaseModel):
    """AI-generated hypothesis."""

    label: str | None = Field(None, description="Hypothesis label (A, B, C or 1, 2, 3)")
    title: str = Field(..., description="Brief hypothesis title")
    body: str | None = Field(None, description="Detailed explanation")
    supporting_evidence: str | None = Field(None, description="Evidence IDs supporting this hypothesis")
    refuting_evidence: str | None = Field(None, description="Evidence contradicting or gaps")
    confidence: ConfidenceLevel | None = Field(None, description="Confidence level: High, Medium, Low")
    confidence_raw: str | None = Field(None, description="Original confidence text if not a standard label")
    extra_fields: dict[str, str] = Field(default_factory=dict, description="Additional fields from AI")


class RankedActionResponse(BaseModel):
    """Recommended investigation action."""

    priority: str = Field(..., description="Priority as stated by AI (1, 2, 3 or P1, P2, P3)")
    action: str = Field(..., description="Action description")
    rationale: str | None = Field(None, description="Why this action is recommended")
    extra_fields: dict[str, str] = Field(default_factory=dict, description="Additional fields from AI")


class FailedFixResponse(BaseModel):
    """Previously failed fix from historical evidence."""

    fix_description: str = Field(..., description="What fix was attempted")
    source_incident_id: str | None = Field(None, description="Source incident ID if mentioned")
    outcome: str | None = Field(None, description="What happened when this was tried")
    corroborated: bool = Field(False, description="Whether stored memory corroborates this")


class InvestigationResponse(BaseModel):
    """Complete structured investigation response."""

    incident_id: str = Field(..., description="Investigated incident ID")
    evidence_count: int = Field(..., description="Number of evidence records recalled")
    evidence: list[EvidenceRecord] = Field(..., description="Historical evidence from Hindsight")
    hypotheses: list[HypothesisResponse] = Field(..., description="Root cause hypotheses")
    actions: list[RankedActionResponse] = Field(..., description="Ranked recommended actions")
    failed_fixes: list[FailedFixResponse] = Field(..., description="Previously failed fixes")
    missing_information: list[str] = Field(..., description="Information gaps identified")
    overall_confidence: ConfidenceLevel | None = Field(None, description="Overall confidence if stated")
    most_likely_hypothesis: str | None = Field(None, description="Label of most likely hypothesis")
    production_verified: bool = Field(False, description="Whether production resolution verified")
    investigation_text: str = Field(..., description="Full AI response text (markdown)")
    ai_latency_ms: int = Field(0, description="AI provider latency in milliseconds")
    token_usage: dict[str, int] | None = Field(None, description="Token usage (prompt, completion, total)")
    duration_ms: int = Field(..., description="Total investigation duration in milliseconds")
    created_at: datetime = Field(default_factory=datetime.now, description="Investigation timestamp")


class InvestigationListResponse(BaseModel):
    """List of investigations."""

    investigations: list[dict[str, Any]] = Field(..., description="Investigation summaries")
    total: int = Field(..., description="Total count")


class VerificationResponse(BaseModel):
    """Verification action response."""

    investigation_id: str = Field(..., description="Investigation ID")
    status: str = Field(..., description="New status: verified or rejected")
    verified_at: datetime = Field(default_factory=datetime.now, description="Verification timestamp")
    verified_by: str = Field(..., description="Who verified")