"""
Incident management endpoints.
Store and search incidents in Hindsight memory.
"""
from datetime import datetime
from typing import Annotated

from fastapi import APIRouter, Body, Depends, HTTPException, Query, Request

from app.api.dependencies import get_memory_provider, get_trace_id
from app.core.exceptions import ValidationError
from app.core.logging import get_logger
from app.domain.interfaces import MemoryProvider
from app.domain.value_objects import IncidentId, IncidentStatus, Severity, ServiceName
from app.schemas.incidents import (
    IncidentCreate,
    IncidentResponse,
    IncidentSearchRequest,
    IncidentSearchResponse,
)

logger = get_logger(__name__)
router = APIRouter()


@router.post("/incidents", response_model=IncidentResponse, status_code=201)
async def create_incident(
    request: Request,
    incident: IncidentCreate = Body(...),
    memory: MemoryProvider = Depends(get_memory_provider),
    trace_id: str = Depends(get_trace_id),
):
    """
    Store an incident in Hindsight memory.
    The incident will be processed and indexed for future recall.
    """
    # Validate severity
    try:
        severity = Severity(incident.severity.lower())
    except ValueError:
        raise ValidationError(
            f"Invalid severity: {incident.severity}. Must be one of: low, medium, high, critical",
            field="severity",
        )

    # Validate status
    try:
        status = IncidentStatus(incident.status.lower())
    except ValueError:
        raise ValidationError(
            f"Invalid status: {incident.status}. Must be one of: open, investigating, resolved",
            field="status",
        )

    # Generate incident ID if not provided
    incident_id = IncidentId(incident.incident_id) if incident.incident_id else IncidentId(f"INC-{datetime.now().strftime('%Y%m%d')}-{__import__('uuid').uuid4().hex[:6].upper()}")

    # Validate service
    service = ServiceName(incident.service)

    # Parse occurred_at
    occurred_at = None
    if incident.occurred_at:
        try:
            occurred_at = incident.occurred_at.isoformat()
        except Exception:
            raise ValidationError("Invalid occurred_at format. Use ISO 8601.", field="occurred_at")

    logger.info(
        "incident_create_requested",
        incident_id=incident_id.value,
        service=service.value,
        severity=severity.value,
        trace_id=trace_id,
    )

    try:
        result = await memory.retain_incident(
            incident_id=incident_id,
            title=incident.title,
            description=incident.description,
            service=service,
            severity=severity.value,
            status=status.value,
            root_cause=incident.root_cause,
            resolution=incident.resolution,
            occurred_at=occurred_at,
            tags=incident.tags,
        )
    except Exception as e:
        logger.error("incident_create_failed", incident_id=incident_id.value, error=str(e), trace_id=trace_id)
        raise

    logger.info(
        "incident_created",
        incident_id=incident_id.value,
        success=result.success,
        items_count=result.items_count,
        trace_id=trace_id,
    )

    return IncidentResponse(
        incident_id=incident_id.value,
        hindsight=result,
    )


@router.post("/incidents/search", response_model=IncidentSearchResponse)
async def search_incidents(
    request: Request,
    search: IncidentSearchRequest = Body(...),
    memory: MemoryProvider = Depends(get_memory_provider),
    trace_id: str = Depends(get_trace_id),
):
    """
    Search Hindsight memory for relevant historical incidents.
    Uses semantic search - natural language queries work best.
    """
    service = ServiceName(search.service) if search.service else None

    logger.info(
        "incident_search_requested",
        query=search.query[:100],
        service=service.value if service else None,
        max_tokens=search.max_tokens,
        trace_id=trace_id,
    )

    try:
        result = await memory.search_incidents(
            query=search.query,
            service=service,
            max_tokens=search.max_tokens,
        )
    except Exception as e:
        logger.error("incident_search_failed", query=search.query[:100], error=str(e), trace_id=trace_id)
        raise

    logger.info(
        "incident_search_completed",
        query=search.query[:100],
        results_count=len(result.records),
        trace_id=trace_id,
    )

    return IncidentSearchResponse(
        query=result.query,
        count=result.total_count,
        results=result.records,
    )