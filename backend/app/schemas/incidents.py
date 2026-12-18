"""
Pydantic schemas for incident API requests and responses.
These define the public API contract with validation and OpenAPI documentation.
"""
from datetime import datetime
from typing import Annotated, Any

from pydantic import BaseModel, Field, field_validator

from app.domain.value_objects import EvidenceRecord


# =============================================================================
# Request Schemas
# =============================================================================

class IncidentCreate(BaseModel):
    """Request to create a new incident record."""

    incident_id: str | None = Field(
        None,
        description="Unique incident ID. Auto-generated if not provided (format: INC-YYYYMMDD-XXXXXX)",
        examples=["INC-20261218-A1B2C3"],
        pattern=r"^INC-[A-Z0-9-]+$",
    )
    title: str = Field(
        ...,
        min_length=3,
        max_length=200,
        description="Brief incident title",
        examples=["Checkout payments timing out"],
    )
    description: str = Field(
        ...,
        min_length=10,
        max_length=5000,
        description="Detailed incident description including symptoms, timeline, and impact",
        examples=["Checkout requests to payments-api started timing out after 30s around 14:05 UTC, shortly after a deploy. Error rate 18%."],
    )
    service: str = Field(
        ...,
        min_length=1,
        max_length=100,
        description="Affected service name",
        examples=["payments-api"],
    )
    severity: str = Field(
        ...,
        description="Incident severity level",
        examples=["high"],
    )
    status: str = Field(
        "resolved",
        description="Incident status",
        examples=["resolved"],
    )
    root_cause: str | None = Field(
        None,
        max_length=5000,
        description="Confirmed root cause (only if actually determined)",
        examples=["Long-running database query exhausted connection pool"],
    )
    resolution: str | None = Field(
        None,
        max_length=5000,
        description="Resolution steps taken, including failed attempts",
        examples=["Increased connection pool size from 20 to 50. Added query timeout."],
    )
    occurred_at: datetime | None = Field(
        None,
        description="When the incident occurred (ISO 8601). Defaults to now.",
        examples=["2026-12-18T14:05:00Z"],
    )
    tags: list[str] = Field(
        default_factory=list,
        description="Additional tags for categorization",
        examples=[["deploy", "database", "timeout"]],
    )

    @field_validator("severity")
    @classmethod
    def validate_severity(cls, v: str) -> str:
        valid = {"low", "medium", "high", "critical"}
        if v.lower() not in valid:
            raise ValueError(f"Severity must be one of: {', '.join(valid)}")
        return v.lower()

    @field_validator("status")
    @classmethod
    def validate_status(cls, v: str) -> str:
        valid = {"open", "investigating", "resolved"}
        if v.lower() not in valid:
            raise ValueError(f"Status must be one of: {', '.join(valid)}")
        return v.lower()


class IncidentSearchRequest(BaseModel):
    """Request to search for historical incidents."""

    query: str = Field(
        ...,
        min_length=3,
        max_length=1000,
        description="Natural language search query. Describe symptoms, errors, or context.",
        examples=["Why did checkout payments time out after the deploy?"],
    )
    service: str | None = Field(
        None,
        max_length=100,
        description="Limit results to incidents tagged with this service",
        examples=["payments-api"],
    )
    max_tokens: int = Field(
        4096,
        ge=256,
        le=16384,
        description="Maximum tokens for Hindsight recall context",
        examples=[4096],
    )


# =============================================================================
# Response Schemas
# =============================================================================

class HindsightRetainResponse(BaseModel):
    """Hindsight retain operation result."""

    success: bool = Field(..., description="Whether Hindsight confirmed successful retention")
    bank_id: str = Field(..., description="Hindsight bank ID")
    items_count: int = Field(..., description="Number of fact items extracted")
    document_id: str = Field(..., description="Document ID in Hindsight (matches incident_id)")


class IncidentResponse(BaseModel):
    """Response after creating an incident."""

    incident_id: str = Field(..., description="The incident ID that was stored")
    hindsight: HindsightRetainResponse = Field(..., description="Hindsight retention details")


class IncidentSearchResponse(BaseModel):
    """Response from searching historical incidents."""

    query: str = Field(..., description="The search query used")
    count: int = Field(..., description="Number of evidence records returned")
    results: list[EvidenceRecord] = Field(..., description="Evidence records from Hindsight")