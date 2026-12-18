"""
Domain value objects - immutable objects defined by their values.
No identity, no lifecycle, pure data with validation.
"""
from dataclasses import dataclass
from datetime import datetime, timezone
from enum import Enum
from typing import Any


class Severity(str, Enum):
    LOW = "low"
    MEDIUM = "medium"
    HIGH = "high"
    CRITICAL = "critical"

    @property
    def rank(self) -> int:
        return {"low": 1, "medium": 2, "high": 3, "critical": 4}[self.value]


class IncidentStatus(str, Enum):
    OPEN = "open"
    INVESTIGATING = "investigating"
    RESOLVED = "resolved"


class ConfidenceLevel(str, Enum):
    HIGH = "High"
    MEDIUM = "Medium"
    LOW = "Low"

    @classmethod
    def from_string(cls, value: str) -> "ConfidenceLevel | None":
        normalized = value.strip().capitalize()
        try:
            return cls(normalized)
        except ValueError:
            return None


@dataclass(frozen=True, slots=True)
class IncidentId:
    """Unique incident identifier."""
    value: str

    def __post_init__(self):
        if not self.value or len(self.value) < 3:
            raise ValueError("Incident ID must be at least 3 characters")
        if not self.value.startswith("INC-"):
            raise ValueError("Incident ID must start with 'INC-'")


@dataclass(frozen=True, slots=True)
class ServiceName:
    """Service name value object."""
    value: str

    def __post_init__(self):
        if not self.value or len(self.value.strip()) == 0:
            raise ValueError("Service name cannot be empty")
        if len(self.value) > 100:
            raise ValueError("Service name too long (max 100 chars)")


@dataclass(frozen=True, slots=True)
class EvidenceRecord:
    """Single evidence record from Hindsight memory."""
    id: str
    text: str
    type: str | None
    document_id: str | None
    occurred_start: str | None
    metadata: dict[str, str]
    tags: list[str]

    @property
    def incident_id(self) -> str | None:
        return self.metadata.get("incident_id") or self.document_id

    @property
    def service(self) -> str | None:
        return self.metadata.get("service")

    @property
    def severity(self) -> Severity | None:
        sev = self.metadata.get("severity", "").lower()
        try:
            return Severity(sev)
        except ValueError:
            return None

    @property
    def status(self) -> IncidentStatus | None:
        st = self.metadata.get("status", "").lower()
        try:
            return IncidentStatus(st)
        except ValueError:
            return None


@dataclass(frozen=True, slots=True)
class InvestigationRequest:
    """Request to investigate an incident."""
    incident_id: IncidentId
    query: str
    service: ServiceName | None
    max_tokens: int = 4096

    def __post_init__(self):
        if len(self.query.strip()) < 3:
            raise ValueError("Query must be at least 3 characters")
        if not 256 <= self.max_tokens <= 16384:
            raise ValueError("max_tokens must be between 256 and 16384")


@dataclass(frozen=True, slots=True)
class Hypothesis:
    """AI-generated root cause hypothesis."""
    label: str | None
    title: str
    body: str | None
    supporting_evidence: str | None
    refuting_evidence: str | None
    confidence: ConfidenceLevel | None
    confidence_raw: str | None
    extra_fields: dict[str, str]


@dataclass(frozen=True, slots=True)
class RankedAction:
    """Recommended investigation action."""
    priority: str
    action: str
    rationale: str | None
    extra_fields: dict[str, str]


@dataclass(frozen=True, slots=True)
class FailedFix:
    """Previously failed fix from historical evidence."""
    fix_description: str
    source_incident_id: str | None
    outcome: str | None
    corroborated: bool = False


@dataclass(frozen=True, slots=True)
class InvestigationResult:
    """Complete investigation result."""
    incident_id: IncidentId
    evidence: list[EvidenceRecord]
    hypotheses: list[Hypothesis]
    actions: list[RankedAction]
    failed_fixes: list[FailedFix]
    missing_information: list[str]
    overall_confidence: ConfidenceLevel | None
    most_likely_hypothesis: str | None
    production_verified: bool = False
    investigation_text: str = ""
    duration_ms: int = 0
    created_at: datetime = datetime.now(timezone.utc)