"""
Pytest configuration and shared fixtures.
"""
import pytest
from unittest.mock import AsyncMock, MagicMock
from fastapi.testclient import TestClient

from app.main import app
from app.domain.interfaces import MemoryProvider, AIProvider, MemorySearchResult, RetainResult, AIResponse


@pytest.fixture
def mock_memory_provider():
    """Mock memory provider for testing."""
    provider = AsyncMock(spec=MemoryProvider)
    provider.search_incidents = AsyncMock(return_value=MemorySearchResult(
        query="test",
        records=[],
        total_count=0,
    ))
    provider.retain_incident = AsyncMock(return_value=RetainResult(
        success=True,
        bank_id="test-bank",
        items_count=1,
        document_id="INC-001",
    ))
    provider.ensure_bank = AsyncMock(return_value={"bank_id": "test-bank", "name": "Test Bank"})
    provider.close = AsyncMock()
    # Add internal attributes for health check
    provider._ready = True
    provider._bank_id = "test-bank"
    provider._error = None
    return provider


@pytest.fixture
def mock_ai_provider():
    """Mock AI provider for testing."""
    provider = AsyncMock(spec=AIProvider)
    provider.investigate = AsyncMock(return_value=AIResponse(
        hypotheses=[],
        actions=[],
        failed_fixes=[],
        missing_information=[],
        overall_confidence=None,
        most_likely_hypothesis=None,
        raw_response="{}",
        token_usage={"prompt_tokens": 100, "completion_tokens": 50, "total_tokens": 150},
        latency_ms=1000,
    ))
    provider.health_check = AsyncMock(return_value=True)
    provider.close = AsyncMock()
    return provider


@pytest.fixture
def test_client(mock_memory_provider, mock_ai_provider):
    """Create test client with mocked dependencies."""
    from app.api.dependencies import get_memory_provider, get_ai_provider, get_investigation_service
    from app.application.services.investigation_service import InvestigationService

    app.dependency_overrides[get_memory_provider] = lambda: mock_memory_provider
    app.dependency_overrides[get_ai_provider] = lambda: mock_ai_provider
    app.dependency_overrides[get_investigation_service] = lambda: InvestigationService(
        memory_provider=mock_memory_provider,
        ai_provider=mock_ai_provider,
    )

    with TestClient(app) as client:
        yield client

    app.dependency_overrides.clear()


if __name__ == "__main__":
    pytest.main([__file__, "-v"])