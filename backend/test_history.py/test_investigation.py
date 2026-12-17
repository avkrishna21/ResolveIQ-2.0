

from types import SimpleNamespace

from fastapi.testclient import TestClient

import main

client = TestClient(main.app)


def setup_memory(monkeypatch, fake_memory):
    monkeypatch.setitem(main.state, "memory", fake_memory)
    monkeypatch.setitem(main.state, "bank_ready", True)


def test_investigation_returns_503_when_memory_unavailable(monkeypatch):
    monkeypatch.setitem(main.state, "bank_ready", False)

    response = client.post(
        "/incidents/investigate",
        json={
            "incident_id": "INC-001",
            "query": "Payment API latency increased",
        },
    )

    assert response.status_code == 503


def test_investigation_returns_503_when_groq_key_missing(monkeypatch):
    fake_memory = SimpleNamespace()
    setup_memory(monkeypatch, fake_memory)

    monkeypatch.setattr(
        main,
        "load_settings",
        lambda: SimpleNamespace(groq_api_key=None),
    )

    response = client.post(
        "/incidents/investigate",
        json={
            "incident_id": "INC-002",
            "query": "Payment API latency increased",
        },
    )

    assert response.status_code == 503
    assert response.json()["detail"] == "Groq API key is not configured."


def test_investigation_returns_404_when_no_evidence(monkeypatch):
    class FakeMemory:
        async def recall_incidents(self, **kwargs):
            return []

    setup_memory(monkeypatch, FakeMemory())

    monkeypatch.setattr(
        main,
        "load_settings",
        lambda: SimpleNamespace(groq_api_key="test-key"),
    )

    response = client.post(
        "/incidents/investigate",
        json={
            "incident_id": "INC-003",
            "query": "Payment API latency increased",
        },
    )

    assert response.status_code == 404


def test_investigation_returns_502_when_groq_fails(monkeypatch):
    class FakeMemory:
        async def recall_incidents(self, **kwargs):
            return [{"incident_id": "OLD-001", "summary": "Previous timeout"}]

    class FakeGroq:
        def __init__(self, api_key):
            pass

        class Chat:
            class Completions:
                def create(self, **kwargs):
                    raise RuntimeError("Test Groq failure")

            completions = Completions()

        chat = Chat()

    setup_memory(monkeypatch, FakeMemory())

    monkeypatch.setattr(
        main,
        "load_settings",
        lambda: SimpleNamespace(groq_api_key="test-key"),
    )
    monkeypatch.setattr(main, "Groq", FakeGroq)

    response = client.post(
        "/incidents/investigate",
        json={
            "incident_id": "INC-004",
            "query": "Payment API latency increased",
        },
    )

    assert response.status_code == 502
    assert response.json()["detail"] == (
    "AI investigation service is temporarily unavailable. Please try again."
)


def test_investigation_returns_unverified_success(monkeypatch):
    evidence = [{"incident_id": "OLD-002", "summary": "Previous timeout"}]

    class FakeMemory:
        async def recall_incidents(self, **kwargs):
            return evidence

    class FakeGroq:
        def __init__(self, api_key):
            pass

        class Chat:
            class Completions:
                def create(self, **kwargs):
                    return SimpleNamespace(
                        choices=[
                            SimpleNamespace(
                                message=SimpleNamespace(
                                    content="Confidence level: Medium"
                                )
                            )
                        ]
                    )

            completions = Completions()

        chat = Chat()

    async def fake_save(record):
        return True

    setup_memory(monkeypatch, FakeMemory())

    monkeypatch.setattr(
        main,
        "load_settings",
        lambda: SimpleNamespace(groq_api_key="test-key"),
    )
    monkeypatch.setattr(main, "Groq", FakeGroq)
    monkeypatch.setattr(main, "_save_investigation", fake_save)

    response = client.post(
        "/incidents/investigate",
        json={
            "incident_id": "INC-005",
            "query": "Payment API latency increased",
        },
    )

    assert response.status_code == 200

    data = response.json()
    assert data["incident_id"] == "INC-005"
    assert data["evidence_count"] == 1
    assert data["production_resolution_verified"] is False
    assert data["history_saved"] is True
    assert data["run_id"]
