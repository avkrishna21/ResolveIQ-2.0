"""
Unit tests for domain value objects.
"""
import pytest

from app.domain.value_objects import (
    IncidentId,
    ServiceName,
    Severity,
    IncidentStatus,
    ConfidenceLevel,
    InvestigationRequest,
)


def test_incident_id_valid():
    """Test valid incident ID creation."""
    incident_id = IncidentId("INC-20261218-ABC123")
    assert incident_id.value == "INC-20261218-ABC123"


def test_incident_id_invalid_no_prefix():
    """Test incident ID without INC- prefix fails."""
    with pytest.raises(ValueError, match="must start with 'INC-'"):
        IncidentId("20261218-ABC123")


def test_incident_id_invalid_too_short():
    """Test incident ID validation."""
    # "INC-" has length 4 and starts with INC-, so it's valid per current logic
    # Test truly too short
    with pytest.raises(ValueError, match="at least 3 characters"):
        IncidentId("AB")

    # Test invalid prefix
    with pytest.raises(ValueError, match="must start with 'INC-'"):
        IncidentId("ABC-001")


def test_service_name_valid():
    """Test valid service name creation."""
    service = ServiceName("payments-api")
    assert service.value == "payments-api"


def test_service_name_invalid_empty():
    """Test empty service name fails."""
    with pytest.raises(ValueError, match="cannot be empty"):
        ServiceName("")


def test_severity_enum():
    """Test severity enum values."""
    assert Severity.LOW.value == "low"
    assert Severity.MEDIUM.value == "medium"
    assert Severity.HIGH.value == "high"
    assert Severity.CRITICAL.value == "critical"
    assert Severity.LOW.rank == 1
    assert Severity.CRITICAL.rank == 4


def test_incident_status_enum():
    """Test incident status enum values."""
    assert IncidentStatus.OPEN.value == "open"
    assert IncidentStatus.INVESTIGATING.value == "investigating"
    assert IncidentStatus.RESOLVED.value == "resolved"


def test_confidence_level_from_string():
    """Test ConfidenceLevel from_string method."""
    assert ConfidenceLevel.from_string("High") == ConfidenceLevel.HIGH
    assert ConfidenceLevel.from_string("high") == ConfidenceLevel.HIGH
    assert ConfidenceLevel.from_string("Medium") == ConfidenceLevel.MEDIUM
    assert ConfidenceLevel.from_string("medium") == ConfidenceLevel.MEDIUM
    assert ConfidenceLevel.from_string("Low") == ConfidenceLevel.LOW
    assert ConfidenceLevel.from_string("low") == ConfidenceLevel.LOW
    assert ConfidenceLevel.from_string("Invalid") is None


def test_investigation_request_valid():
    """Test valid investigation request creation."""
    request = InvestigationRequest(
        incident_id=IncidentId("INC-001"),
        query="Why did it fail?",
        service=ServiceName("payments-api"),
        max_tokens=4096,
    )
    assert request.incident_id.value == "INC-001"
    assert request.query == "Why did it fail?"
    assert request.service.value == "payments-api"
    assert request.max_tokens == 4096


def test_investigation_request_invalid_query():
    """Test investigation request with too short query fails."""
    with pytest.raises(ValueError, match="at least 3 characters"):
        InvestigationRequest(
            incident_id=IncidentId("INC-001"),
            query="Hi",
            service=None,
        )


def test_investigation_request_invalid_max_tokens():
    """Test investigation request with invalid max_tokens fails."""
    with pytest.raises(ValueError, match="between 256 and 16384"):
        InvestigationRequest(
            incident_id=IncidentId("INC-001"),
            query="Why did it fail?",
            service=None,
            max_tokens=100,
        )


if __name__ == "__main__":
    pytest.main([__file__, "-v"])