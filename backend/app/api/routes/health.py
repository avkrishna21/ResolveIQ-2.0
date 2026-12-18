"""
Health check endpoints.
"""
from fastapi import APIRouter, Depends, Request

from app.api.dependencies import get_memory_provider, get_trace_id
from app.core.logging import get_logger
from app.domain.interfaces import MemoryProvider

logger = get_logger(__name__)
router = APIRouter()


@router.get("/health")
async def health_check(
    request: Request,
    memory: MemoryProvider = Depends(get_memory_provider),
    trace_id: str = Depends(get_trace_id),
):
    """
    Health check endpoint.
    Returns service status and dependency health.
    """
    # Check memory provider
    memory_ready = hasattr(memory, "_ready") and memory._ready
    memory_error = getattr(memory, "_error", None)

    # Check AI provider (basic)
    ai_configured = True  # Would check actual provider

    status = "healthy" if memory_ready else "degraded"

    return {
        "status": status,
        "service": "ResolveIQ",
        "version": "1.0.0",
        "trace_id": trace_id,
        "dependencies": {
            "memory": {
                "ready": memory_ready,
                "error": memory_error,
                "bank_id": getattr(memory, "_bank_id", None),
            },
            "ai": {
                "configured": ai_configured,
            },
        },
    }


@router.get("/health/ready")
async def readiness_check(
    request: Request,
    memory: MemoryProvider = Depends(get_memory_provider),
    trace_id: str = Depends(get_trace_id),
):
    """Kubernetes readiness probe."""
    memory_ready = hasattr(memory, "_ready") and memory._ready
    if not memory_ready:
        return {"ready": False, "reason": "Memory bank not ready"}
    return {"ready": True}


@router.get("/health/live")
async def liveness_check(
    request: Request,
    trace_id: str = Depends(get_trace_id),
):
    """Kubernetes liveness probe."""
    return {"alive": True}