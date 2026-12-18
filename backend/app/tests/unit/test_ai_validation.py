"""
Unit tests for AI response validation.
"""
import pytest

from app.domain.value_objects import EvidenceRecord, Hypothesis, ConfidenceLevel, RankedAction
from app.infrastructure.ai.groq_client import GroqAIProvider


class MockEvidenceRecord(EvidenceRecord):
    """Mock evidence record for testing."""
    def __init__(self, id: str):
        super().__init__(
            id=id,
            text=f"Evidence {id}",
            type="observation",
            document_id=id,
            occurred_start="2026-01-01T00:00:00Z",
            metadata={"incident_id": id, "service": "test-api"},
            tags=[],
        )


def test_single_label_extraction():
    """Test single confidence label extraction."""
    # Import from the correct location (frontend lib/report.ts equivalent)
    # Since we don't have a Python version, we test the logic directly
    import re

    LABEL_RE = re.compile(r'\b(High|Medium|Low)\b', re.IGNORECASE)

    def singleLabel(text: str):
        if not text:
            return None
        found = set(m.group(1).capitalize() for m in LABEL_RE.finditer(text))
        return found.pop() if len(found) == 1 else None

    # Single label
    assert singleLabel("Confidence: High") == "High"
    assert singleLabel("Overall confidence: Medium") == "Medium"
    assert singleLabel("Low confidence") == "Low"

    # Multiple different labels
    assert singleLabel("High and Low") is None
    assert singleLabel("High, Medium, Low") is None

    # No label
    assert singleLabel("No confidence here") is None


def test_validate_evidence_references():
    """Test evidence reference validation logic."""
    # Test that hallucinated IDs are detected
    evidence = [
        MockEvidenceRecord("EV-001"),
        MockEvidenceRecord("EV-002"),
    ]
    valid_ids = {e.id for e in evidence}

    # Valid references
    text = "Supported by EV-001 and EV-002"
    import re
    mentioned = set(re.findall(r'\b([A-Z0-9]+-[A-Z0-9]+)\b', text))
    hallucinated = mentioned - valid_ids
    assert hallucinated == set()

    # Hallucinated reference
    text = "Supported by EV-001 and EV-999"
    mentioned = set(re.findall(r'\b([A-Z0-9]+-[A-Z0-9]+)\b', text))
    hallucinated = mentioned - valid_ids
    assert "EV-999" in hallucinated


def test_confidence_level_normalization():
    """Test confidence level normalization."""
    # Test normalization logic directly
    def normaliseLabel(v: str):
        l = v.lower()
        if l == "high":
            return "High"
        elif l == "medium":
            return "Medium"
        else:
            return "Low"

    assert normaliseLabel("High") == "High"
    assert normaliseLabel("high") == "High"
    assert normaliseLabel("Medium") == "Medium"
    assert normaliseLabel("medium") == "Medium"
    assert normaliseLabel("Low") == "Low"
    assert normaliseLabel("low") == "Low"


if __name__ == "__main__":
    pytest.main([__file__, "-v"])