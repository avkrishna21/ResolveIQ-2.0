"""
Investigation endpoints.
Execute AI-powered incident investigations and manage verification.
"""
from typing import Annotated

from fastapi import APIRouter, Body, Depends, HTTPException, Query, Request, status

from app.api.dependencies import get_investigation_service, get_trace_id
from app.application.services.investigation_service import InvestigationService
from app.core.exceptions import NoEvidenceError, ValidationError
from app.core.logging import get_logger
from app.domain.value_objects import IncidentId, ServiceName
from app.schemas.investigations import (
    InvestigationRequest,
    InvestigationResponse,
    InvestigationListResponse,
    VerificationRequest,
    VerificationResponse,
)

logger = get_logger(__name__)
router = APIRouter()


@router.post("/incidents/investigate", response_model=InvestigationResponse)
async def investigate_incident(
    request: Request,
    investigation: InvestigationRequest = Body(...),
    service: InvestigationService = Depends(get_investigation_service),
    trace_id: str = Depends(get_trace_id),
):
    """
    Investigate an incident using historical memory and AI reasoning.

    Workflow:
    1. Validate request
    2. Recall relevant historical evidence from Hindsight
    3. Deduplicate evidence
    4. Generate hypotheses using Groq (structured output)
    5. Validate evidence references
    6. Return structured investigation result
    """
    # Validate and create domain objects
    try:
        incident_id = IncidentId(investigation.incident_id)
        svc = ServiceName(investigation.service) if investigation.service else None
    except ValueError as e:
        raise ValidationError(str(e), field="incident_id" if "Incident ID" in str(e) else "service")

    domain_request = investigation  # Reuse validated pydantic model

    logger.info(
        "investigation_requested",
        incident_id=incident_id.value,
        query=investigation.query[:100],
        service=svc.value if svc else None,
        trace_id=trace_id,
    )

    try:
        outcome = await service.investigate(domain_request)
    except NoEvidenceError:
        raise
    except Exception as e:
        logger.error("investigation_failed", incident_id=incident_id.value, error=str(e), trace_id=trace_id)
        raise

    result = outcome.result

    logger.info(
        "investigation_completed",
        incident_id=incident_id.value,
        investigation_id=outcome.investigation.id,
        hypotheses=len(result.hypotheses),
        actions=len(result.actions),
        trace_id=trace_id,
    )

    # Transform to response schema
    return InvestigationResponse(
        incident_id=result.incident_id.value,
        evidence_count=len(result.evidence),
        evidence=result.evidence,
        hypotheses=[
            {
                "label": h.label,
                "title": h.title,
                "body": h.body,
                "supporting_evidence": h.supporting_evidence,
                "refuting_evidence": h.refuting_evidence,
                "confidence": h.confidence.value if h.confidence else None,
                "confidence_raw": h.confidence_raw,
                "extra_fields": h.extra_fields,
            }
            for h in result.hypotheses
        ],
        actions=[
            {
                "priority": a.priority,
                "action": a.action,
                "rationale": a.rationale,
                "extra_fields": a.extra_fields,
            }
            for a in result.actions
        ],
        failed_fixes=[
            {
                "fix_description": f.fix_description,
                "source_incident_id": f.source_incident_id,
                "outcome": f.outcome,
                "corroborated": f.corroborated,
            }
            for f in result.failed_fixes
        ],
        missing_information=result.missing_information,
        overall_confidence=result.overall_confidence,
        most_likely_hypothesis=result.most_likely_hypothesis,
        production_verified=result.production_verified,
        investigation_text=result.investigation_text,
        ai_latency_ms=result.duration_ms,
        token_usage=None,  # Would be passed from AI response
        duration_ms=outcome.duration_ms,
    )


# TODO: Enable when database repository is implemented (Phase 4)
# @router.post("/investigations/{investigation_id}/verify", response_model=VerificationResponse)
# async def verify_investigation(...):
#     pass

# @router.get("/investigations", response_model=InvestigationListResponse)
# async def list_investigations(...):
#     pass

# @router.get("/investigations/{investigation_id}")
# async def get_investigation(...):
#     pass