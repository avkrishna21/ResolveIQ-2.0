"""
API integration tests for health endpoints.
"""
import pytest


def test_health_endpoint(test_client):
    """Test health endpoint returns expected structure."""
    response = test_client.get("/api/health")
    assert response.status_code == 200
    data = response.json()
    assert data["status"] in ("healthy", "degraded")
    assert data["service"] == "ResolveIQ"
    assert "dependencies" in data
    assert "memory" in data["dependencies"]
    assert "ai" in data["dependencies"]


def test_readiness_endpoint(test_client):
    """Test readiness endpoint."""
    response = test_client.get("/api/health/ready")
    assert response.status_code == 200
    data = response.json()
    assert "ready" in data


def test_liveness_endpoint(test_client):
    """Test liveness endpoint."""
    response = test_client.get("/api/health/live")
    assert response.status_code == 200
    data = response.json()
    assert data["alive"] is True


if __name__ == "__main__":
    pytest.main([__file__, "-v"])