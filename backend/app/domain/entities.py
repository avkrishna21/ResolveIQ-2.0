"""
Domain entities - objects with identity and lifecycle.
These represent core business concepts.
"""
from dataclasses import dataclass, field
from datetime import datetime, timezone
from enum import Enum
from typing import Any
from uuid import uuid4

from app.domain.value_objects import (
    ConfidenceLevel,
    EvidenceRecord,
    FailedFix,
    Hypothesis,
    IncidentId,
    IncidentStatus,
    InvestigationRequest,
    InvestigationResult,
    RankedAction,
    ServiceName,
    Severity,
)


class VerificationStatus(str, Enum):
    """Verification status of an investigation."""
    PENDING = "pending"
    VERIFIED = "verified"
    REJECTED = "rejected"


@dataclass
class Incident:
    """Incident entity - core domain object."""
    id: IncidentId
    title: str
    description: str
    service: ServiceName
    severity: Severity
    status: IncidentStatus = IncidentStatus.OPEN
    root_cause: str | None = None
    resolution: str | None = None
    occurred_at: datetime = field(default_factory=lambda: datetime.now(timezone.utc))
    tags: list[str] = field(default_factory=list)
    created_at: datetime = field(default_factory=lambda: datetime.now(timezone.utc))
    updated_at: datetime = field(default_factory=lambda: datetime.now(timezone.utc))

    def __post_init__(self):
        if len(self.title.strip()) < 3:
            raise ValueError("Title must be at least 3 characters")
        if len(self.description.strip()) < 10:
            raise ValueError("Description must be at least 10 characters")

    def update_status(self, status: IncidentStatus) -> None:
        self.status = status
        self.updated_at = datetime.now(timezone.utc)

    def set_resolution(self, root_cause: str, resolution: str) -> None:
        self.root_cause = root_cause
        self.resolution = resolution
        self.status = IncidentStatus.RESOLVED
        self.updated_at = datetime.now(timezone.utc)


@dataclass
class Investigation:
    """Investigation entity - tracks an investigation lifecycle."""
    id: str = field(default_factory=lambda: str(uuid4()))
    request: InvestigationRequest | None = None
    result: InvestigationResult | None = None
    status: VerificationStatus = VerificationStatus.PENDING
    created_at: datetime = field(default_factory=lambda: datetime.now(timezone.utc))
    completed_at: datetime | None = None
    verified_at: datetime | None = None
    verified_by: str | None = None

    def start(self, request: InvestigationRequest) -> None:
        self.request = request

    def complete(self, result: InvestigationResult) -> None:
        self.result = result
        self.status = VerificationStatus.PENDING
        self.completed_at = datetime.now(timezone.utc)

    def verify(self, verified_by: str) -> None:
        if self.result is None:
            raise ValueError("Cannot verify incomplete investigation")
        self.status = VerificationStatus.VERIFIED
        self.verified_at = datetime.now(timezone.utc)
        self.verified_by = verified_by
        self.result = InvestigationResult(
            **{**self.result.__dict__, "production_verified": True}
        )

    def reject(self, verified_by: str) -> None:
        self.status = VerificationStatus.REJECTED
        self.verified_at = datetime.now(timezone.utc)
        self.verified_by = verified_by


@dataclass
class MemoryBank:
    """Hindsight memory bank representation."""
    bank_id: str
    name: str
    created_at: datetime
    is_ready: bool = False
    last_sync: datetime | None = None
    error: str | None = None