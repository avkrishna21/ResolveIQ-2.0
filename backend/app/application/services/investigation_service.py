"""
Investigation orchestration service.
Coordinates the complete investigation workflow: intake → recall → dedup → reasoning → output.
"""
import time
from dataclasses import dataclass
from typing import Any

from app.core.exceptions import NoEvidenceError
from app.core.logging import get_logger
from app.domain.entities import Investigation, VerificationStatus
from app.domain.interfaces import AIProvider, InvestigationRepository, MemoryProvider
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

logger = get_logger(__name__)


@dataclass(frozen=True, slots=True)
class InvestigationOutcome:
    """Result of an investigation execution."""
    investigation: Investigation
    result: InvestigationResult
    evidence: list[EvidenceRecord]
    duration_ms: int


class InvestigationService:
    """Orchestrates the incident investigation workflow."""

    def __init__(
        self,
        memory_provider: MemoryProvider,
        ai_provider: AIProvider,
        # repository: InvestigationRepository | None = None,  # TODO: Add DB repository
    ):
        self._memory = memory_provider
        self._ai = ai_provider
        self._repository = None

    async def investigate(self, request: InvestigationRequest) -> InvestigationOutcome:
        """
        Execute complete investigation workflow.

        Stages:
        1. Intake - Validate request (done at API layer)
        2. Recall - Search Hindsight for relevant historical evidence
        3. Dedup - Remove duplicate evidence (done in memory provider)
        4. Reasoning - Ask AI to analyze evidence
        5. Hypotheses - Parse AI hypotheses
        6. Actions - Parse AI recommended actions
        7. Verification - Mark as pending human verification
        """
        start_time = time.perf_counter()
        investigation = Investigation()
        investigation.start(request)

        logger.info(
            "investigation_started",
            incident_id=request.incident_id.value,
            investigation_id=investigation.id,
        )

        # Stage 2-3: Recall evidence from memory
        try:
            search_result = await self._memory.search_incidents(
                query=request.query,
                service=request.service,
                max_tokens=request.max_tokens,
            )
            evidence = search_result.records
        except Exception as e:
            logger.error("investigation_recall_failed", incident_id=request.incident_id.value, error=str(e))
            raise

        if not evidence:
            logger.warning("investigation_no_evidence", incident_id=request.incident_id.value, query=request.query)
            raise NoEvidenceError(request.query)

        logger.info(
            "investigation_evidence_recalled",
            incident_id=request.incident_id.value,
            evidence_count=len(evidence),
        )

        # Stage 4-6: AI reasoning
        ai_response = await self._ai.investigate(request, evidence)

        # Transform to domain objects
        result = InvestigationResult(
            incident_id=request.incident_id,
            evidence=evidence,
            hypotheses=ai_response.hypotheses,
            actions=ai_response.actions,
            failed_fixes=ai_response.failed_fixes,
            missing_information=ai_response.missing_information,
            overall_confidence=(
                ai_response.overall_confidence
                if ai_response.overall_confidence in ("High", "Medium", "Low")
                else None
            ),
            most_likely_hypothesis=ai_response.most_likely_hypothesis,
            production_verified=False,
            investigation_text=ai_response.raw_response,
            duration_ms=ai_response.latency_ms,
        )

        investigation.complete(result)

        duration_ms = int((time.perf_counter() - start_time) * 1000)

        logger.info(
            "investigation_completed",
            incident_id=request.incident_id.value,
            investigation_id=investigation.id,
            hypotheses_count=len(result.hypotheses),
            actions_count=len(result.actions),
            duration_ms=duration_ms,
            ai_latency_ms=ai_response.latency_ms,
            tokens=ai_response.token_usage,
        )

        # Persist if repository available (TODO: implement with DB)
        # if self._repository:
        #     await self._persist_investigation(investigation, result, duration_ms, request)

        return InvestigationOutcome(
            investigation=investigation,
            result=result,
            evidence=evidence,
            duration_ms=duration_ms,
        )

    async def verify_investigation(self, investigation_id: str, verified_by: str) -> Investigation:
        """Mark an investigation as verified by a human."""
        # TODO: Implement with database repository
        raise NotImplementedError("Verification requires database repository (Phase 4)")

    async def reject_investigation(self, investigation_id: str, verified_by: str) -> Investigation:
        """Mark an investigation as rejected by a human."""
        # TODO: Implement with database repository
        raise NotImplementedError("Rejection requires database repository (Phase 4)")

    async def get_investigation(self, investigation_id: str) -> Investigation | None:
        """Retrieve an investigation by ID."""
        # TODO: Implement with database repository
        return None

    async def list_investigations(self, limit: int = 100) -> list[Investigation]:
        """List recent investigations."""
        # TODO: Implement with database repository
        return []

    async def _persist_investigation(
        self,
        investigation: Investigation,
        result: InvestigationResult,
        duration_ms: int,
        request: InvestigationRequest,
    ) -> None:
        """Persist investigation to repository."""

        await self._repository.save(
            StoredInvestigation(
                id=investigation.id,
                incident_id=request.incident_id.value,
                request_data={
                    "incident_id": request.incident_id.value,
                    "query": request.query,
                    "service": request.service.value if request.service else None,
                    "max_tokens": request.max_tokens,
                },
                result_data={
                    "incident_id": result.incident_id.value,
                    "evidence_count": len(result.evidence),
                    "evidence": [asdict(e) for e in result.evidence],
                    "hypotheses": [asdict(h) for h in result.hypotheses],
                    "actions": [asdict(a) for a in result.actions],
                    "failed_fixes": [asdict(f) for f in result.failed_fixes],
                    "missing_information": result.missing_information,
                    "overall_confidence": result.overall_confidence,
                    "most_likely_hypothesis": result.most_likely_hypothesis,
                    "production_verified": result.production_verified,
                    "investigation_text": result.investigation_text,
                    "duration_ms": result.duration_ms,
                },
                status=investigation.status.value,
                created_at=investigation.created_at.isoformat(),
                completed_at=investigation.completed_at.isoformat() if investigation.completed_at else None,
                verified_at=investigation.verified_at.isoformat() if investigation.verified_at else None,
                verified_by=investigation.verified_by,
            )
        )