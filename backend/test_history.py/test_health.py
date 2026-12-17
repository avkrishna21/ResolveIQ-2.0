
from fastapi.testclient import TestClient

from main import app, state

client = TestClient(app)


def test_health_endpoint_returns_200():
    response = client.get("/health")

    assert response.status_code == 200

    data = response.json()

    assert "status" in data
    assert "bank_ready" in data
    assert "history_ready" in data


def test_api_health_alias_returns_200():
    response = client.get("/api/health")

    assert response.status_code == 200


def test_health_reports_memory_not_ready():
    original = state["bank_ready"]
    original_error = state["bank_error"]

    try:
        state["bank_ready"] = False
        state["bank_error"] = "Test memory unavailable"

        response = client.get("/health")

        assert response.status_code == 200
        assert response.json()["bank_ready"] is False

    finally:
        state["bank_ready"] = original
        state["bank_error"] = original_error
