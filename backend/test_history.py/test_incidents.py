
from fastapi.testclient import TestClient

from main import app

client = TestClient(app)


def test_search_rejects_short_query():
    response = client.post(
        "/incidents/search",
        json={"query": "ab"}
    )

    assert response.status_code == 422


def test_search_rejects_invalid_max_tokens():
    response = client.post(
        "/incidents/search",
        json={
            "query": "Payment API timeout",
            "max_tokens": 100
        }
    )

    assert response.status_code == 422


def test_investigation_rejects_short_incident_id():
    response = client.post(
        "/incidents/investigate",
        json={
            "incident_id": "ab",
            "query": "Investigate payment failures"
        }
    )

    assert response.status_code == 422


def test_investigation_rejects_short_query():
    response = client.post(
        "/incidents/investigate",
        json={
            "incident_id": "INC-001",
            "query": "ab"
        }
    )

    assert response.status_code == 422
