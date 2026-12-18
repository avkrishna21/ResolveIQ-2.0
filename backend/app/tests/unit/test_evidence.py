"""
Unit tests for evidence processing utilities.
"""
import pytest

from app.domain.value_objects import EvidenceRecord


def test_evidence_record_properties():
    """Test EvidenceRecord computed properties."""
    record = EvidenceRecord(
        id="test-id",
        text="Test evidence",
        type="observation",
        document_id="INC-001",
        occurred_start="2026-01-01T00:00:00Z",
        metadata={
            "incident_id": "INC-001",
            "service": "payments-api",
            "severity": "high",
            "status": "resolved",
        },
        tags=["service:payments-api", "severity:high"],
    )

    assert record.incident_id == "INC-001"
    assert record.service == "payments-api"
    assert record.severity.value == "high"
    assert record.status.value == "resolved"


def test_evidence_record_missing_metadata():
    """Test EvidenceRecord with minimal metadata."""
    record = EvidenceRecord(
        id="test-id",
        text="Test evidence",
        type=None,
        document_id=None,
        occurred_start=None,
        metadata={},
        tags=[],
    )

    assert record.incident_id is None
    assert record.service is None
    assert record.severity is None
    assert record.status is None


if __name__ == "__main__":
    pytest.main([__file__, "-v"])