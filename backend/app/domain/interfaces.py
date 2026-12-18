"""
Domain interfaces (ports) for external dependencies.
These define contracts that infrastructure implementations must satisfy.
Enables testing with mocks and swapping providers without changing domain logic.
"""
from abc import ABC, abstractmethod
from dataclasses import dataclass
from typing import Any

from app.domain.value_objects import (
    EvidenceRecord,
    FailedFix,
    Hypothesis,
    IncidentId,
    InvestigationRequest,
    InvestigationResult,
    RankedAction,
    ServiceName,
)


@dataclass(frozen=True, slots=True)
class MemorySearchResult:
    """Result of a memory search operation."""
    query: str
    records: list[EvidenceRecord]
    total_count: int


@dataclass(frozen=True, slots=True)
class RetainResult:
    """Result of retaining an incident in memory."""
    success: bool
    bank_id: str
    items_count: int
    document_id: str


# =============================================================================
# Memory Provider Interface (Port)
# =============================================================================

class MemoryProvider(ABC):
    """Abstract interface for historical incident memory storage and retrieval."""

    @abstractmethod
    async def ensure_bank(self) -> dict[str, Any]:
        """Ensure the memory bank exists and is ready."""
        pass

    @abstractmethod
    async def retain_incident(
        self,
        incident_id: IncidentId,
        title: str,
        description: str,
        service: ServiceName,
        severity: str,
        status: str,
        root_cause: str | None = None,
        resolution: str | None = None,
        occurred_at: str | None = None,
        tags: list[str] | None = None,
    ) -> RetainResult:
        """Store an incident in memory."""
        pass

    @abstractmethod
    async def search_incidents(
        self,
        query: str,
        service: ServiceName | None = None,
        max_tokens: int = 4096,
    ) -> MemorySearchResult:
        """Search for relevant historical incidents."""
        pass

    @abstractmethod
    async def close(self) -> None:
        """Clean up resources."""
        pass


# =============================================================================
# AI Provider Interface (Port)
# =============================================================================

@dataclass(frozen=True, slots=True)
class AIResponse:
    """Structured response from AI provider."""
    hypotheses: list[Hypothesis]
    actions: list[RankedAction]
    failed_fixes: list[FailedFix]
    missing_information: list[str]
    overall_confidence: str | None  # High/Medium/Low or None
    most_likely_hypothesis: str | None
    raw_response: str
    token_usage: dict[str, int] | None = None
    latency_ms: int = 0


class AIProvider(ABC):
    """Abstract interface for AI reasoning providers."""

    @abstractmethod
    async def investigate(
        self,
        request: InvestigationRequest,
        evidence: list[EvidenceRecord],
    ) -> AIResponse:
        """
        Generate investigation hypotheses from evidence.

        Args:
            request: The investigation request with incident details
            evidence: Historical evidence records from memory provider

        Returns:
            Structured AI response with hypotheses, actions, etc.
        """
        pass

    @abstractmethod
    async def health_check(self) -> bool:
        """Check if the AI provider is available."""
        pass

    @abstractmethod
    async def close(self) -> None:
        """Clean up resources."""
        pass


# =============================================================================
# Database Repository Interface (Port)
# =============================================================================

@dataclass(frozen=True, slots=True)
class StoredInvestigation:
    """Investigation record as stored in database."""
    id: str
    incident_id: str
    request_data: dict[str, Any]
    result_data: dict[str, Any] | None
    status: str
    created_at: str
    completed_at: str | None
    verified_at: str | None
    verified_by: str | None


class InvestigationRepository(ABC):
    """Abstract interface for investigation persistence."""

    @abstractmethod
    async def save(self, investigation: StoredInvestigation) -> None:
        """Save or update an investigation record."""
        pass

    @abstractmethod
    async def get_by_id(self, investigation_id: str) -> StoredInvestigation | None:
        """Retrieve investigation by ID."""
        pass

    @abstractmethod
    async def get_by_incident_id(self, incident_id: str) -> list[StoredInvestigation]:
        """Retrieve all investigations for an incident."""
        pass

    @abstractmethod
    async def list_recent(self, limit: int = 100) -> list[StoredInvestigation]:
        """List recent investigations."""
        pass

    @abstractmethod
    async def delete(self, investigation_id: str) -> bool:
        """Delete an investigation record."""
        pass