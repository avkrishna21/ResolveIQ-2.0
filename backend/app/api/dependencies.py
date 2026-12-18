"""
FastAPI dependency injection providers.
Wires up domain services with infrastructure implementations.
"""
from contextlib import asynccontextmanager
from typing import AsyncGenerator

from fastapi import Depends, FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware

from app.application.services.investigation_service import InvestigationService
from app.core.config import settings
from app.core.exceptions import (
    ConfigurationError,
    ExternalServiceError,
    NoEvidenceError,
    ValidationError,
)
from app.core.logging import configure_logging, get_logger, set_trace_id, clear_trace_id
from app.domain.interfaces import AIProvider, InvestigationRepository, MemoryProvider
from app.infrastructure.ai.groq_client import GroqAIProvider
from app.infrastructure.memory.hindsight_client import HindsightMemoryProvider

logger = get_logger(__name__)

# Global provider instances (initialized at startup)
_memory_provider: MemoryProvider | None = None
_ai_provider: AIProvider | None = None
_investigation_service: InvestigationService | None = None


async def get_memory_provider() -> MemoryProvider:
    """Get memory provider instance."""
    global _memory_provider
    if _memory_provider is None:
        raise ConfigurationError("Memory provider not initialized")
    return _memory_provider


async def get_ai_provider() -> AIProvider:
    """Get AI provider instance."""
    global _ai_provider
    if _ai_provider is None:
        raise ConfigurationError("AI provider not initialized")
    return _ai_provider


async def get_investigation_service(
    memory: MemoryProvider = Depends(get_memory_provider),
    ai: AIProvider = Depends(get_ai_provider),
    # repository: InvestigationRepository | None = None,  # Will be implemented with DB
) -> InvestigationService:
    """Get investigation service with injected dependencies."""
    global _investigation_service
    if _investigation_service is None:
        _investigation_service = InvestigationService(
            memory_provider=memory,
            ai_provider=ai,
            repository=repository,
        )
    return _investigation_service


async def get_trace_id(request: Request) -> str:
    """Extract or generate trace ID from request headers."""
    trace_id = request.headers.get("x-trace-id") or request.headers.get("x-request-id")
    if not trace_id:
        import uuid
        trace_id = str(uuid.uuid4())
    set_trace_id(trace_id)
    return trace_id


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncGenerator[None, None]:
    """Application lifespan - initialize and cleanup providers."""
    global _memory_provider, _ai_provider, _investigation_service

    # Configure logging first
    configure_logging()
    logger.info("application_starting", app_name=settings.app_name, env=settings.app_env)

    # Initialize providers
    _memory_provider = HindsightMemoryProvider()
    try:
        await _memory_provider.ensure_bank()
        logger.info("memory_provider_initialized")
    except Exception as e:
        # Don't fail startup - allow degraded mode for development
        logger.warning("memory_provider_degraded", error=str(e))

    _ai_provider = GroqAIProvider()
    try:
        if settings.groq_api_key:
            healthy = await _ai_provider.health_check()
            if not healthy:
                logger.warning("ai_provider_health_check_failed")
        logger.info("ai_provider_initialized")
    except Exception as e:
        logger.warning("ai_provider_degraded", error=str(e))

    _investigation_service = InvestigationService(
        memory_provider=_memory_provider,
        ai_provider=_ai_provider,
    )
    logger.info("investigation_service_initialized")

    logger.info("application_ready")

    yield

    # Cleanup
    logger.info("application_shutting_down")
    if _ai_provider:
        await _ai_provider.close()
    if _memory_provider:
        await _memory_provider.close()
    logger.info("application_stopped")


def create_app() -> FastAPI:
    """Create and configure the FastAPI application."""
    app = FastAPI(
        title=settings.app_name,
        description="AI-powered incident investigation platform with historical memory",
        version="1.0.0",
        lifespan=lifespan,
        docs_url="/docs",
        redoc_url="/redoc",
        openapi_url="/openapi.json",
    )

    # CORS middleware
    if settings.cors_origins:
        app.add_middleware(
            CORSMiddleware,
            allow_origins=settings.cors_origins,
            allow_credentials=True,
            allow_methods=["*"],
            allow_headers=["*"],
        )

    # Exception handlers
    @app.exception_handler(ConfigurationError)
    async def config_error_handler(request: Request, exc: ConfigurationError):
        logger.error("configuration_error", error=exc.message, trace_id=get_trace_id(request))
        return HTTPException(status_code=500, detail=exc.to_dict())

    @app.exception_handler(ValidationError)
    async def validation_error_handler(request: Request, exc: ValidationError):
        logger.warning("validation_error", error=exc.message, trace_id=get_trace_id(request))
        return HTTPException(status_code=422, detail=exc.to_dict())

    @app.exception_handler(NoEvidenceError)
    async def no_evidence_error_handler(request: Request, exc: NoEvidenceError):
        logger.info("no_evidence", query=exc.details.get("query"), trace_id=get_trace_id(request))
        return HTTPException(status_code=404, detail=exc.to_dict())

    @app.exception_handler(ExternalServiceError)
    async def external_service_error_handler(request: Request, exc: ExternalServiceError):
        logger.error("external_service_error", service=exc.details.get("service"), error=exc.message, trace_id=get_trace_id(request))
        return HTTPException(status_code=exc.status_code, detail=exc.to_dict())

    # Include routers
    from app.api.routes import health, incidents, investigations

    app.include_router(health.router, prefix="/api", tags=["Health"])
    app.include_router(incidents.router, prefix="/api", tags=["Incidents"])
    app.include_router(investigations.router, prefix="/api", tags=["Investigations"])

    return app