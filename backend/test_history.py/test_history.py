from types import SimpleNamespace
from uuid import uuid4

from fastapi.testclient import TestClient

import main

client = TestClient(main.app)


def setup_history(monkeypatch, fake_history):
    fake_memory = SimpleNamespace(investigations=fake_history)
    monkeypatch.setitem(main.state, "memory", fake_memory)
    monkeypatch.setitem(main.state, "history_ready", True)


def test_list_investigations_returns_saved_records(monkeypatch):
    expected = {
        "items": [{"run_id": str(uuid4()), "schema": 1}],
        "next_cursor": None,
    }

    class FakeHistory:
        async def list(self, limit=20, cursor=None):
            return expected

    setup_history(monkeypatch, FakeHistory())
    response = client.get("/investigations")

    assert response.status_code == 200
    assert response.json() == expected


def test_list_investigations_passes_pagination(monkeypatch):
    class FakeHistory:
        async def list(self, limit=20, cursor=None):
            assert limit == 5
            assert cursor == "next-page"
            return {"items": [], "next_cursor": None}

    setup_history(monkeypatch, FakeHistory())
    response = client.get(
        "/investigations",
        params={"limit": 5, "cursor": "next-page"},
    )

    assert response.status_code == 200


def test_list_investigations_rejects_invalid_cursor(monkeypatch):
    class FakeHistory:
        async def list(self, limit=20, cursor=None):
            raise main.InvalidCursorError("Invalid cursor")

    setup_history(monkeypatch, FakeHistory())
    response = client.get("/investigations", params={"cursor": "invalid"})

    assert response.status_code == 422


def test_list_investigations_returns_502_on_storage_error(monkeypatch):
    class FakeHistory:
        async def list(self, limit=20, cursor=None):
            raise RuntimeError("Storage unavailable")

    setup_history(monkeypatch, FakeHistory())
    response = client.get("/investigations")

    assert response.status_code == 502


def test_list_investigations_returns_503_when_history_unavailable(monkeypatch):
    monkeypatch.setitem(main.state, "history_ready", False)
    monkeypatch.setitem(main.state, "history_error", "Test unavailable")

    response = client.get("/investigations")

    assert response.status_code == 503


def test_get_investigation_returns_saved_record(monkeypatch):
    run_id = str(uuid4())
    expected = {
        "run_id": run_id,
        "schema": 1,
        "response": {"production_resolution_verified": False},
    }

    class FakeHistory:
        async def get(self, requested_id):
            assert requested_id == run_id
            return expected

    setup_history(monkeypatch, FakeHistory())
    response = client.get(f"/investigations/{run_id}")

    assert response.status_code == 200
    assert response.json() == expected


def test_get_investigation_rejects_invalid_uuid(monkeypatch):
    response = client.get("/investigations/not-a-valid-uuid")

    assert response.status_code == 404
    assert response.json()["detail"] == "Investigation not found."


def test_get_investigation_returns_404_when_record_missing(monkeypatch):
    class FakeHistory:
        async def get(self, run_id):
            return None

    setup_history(monkeypatch, FakeHistory())
    response = client.get(f"/investigations/{uuid4()}")

    assert response.status_code == 404


def test_get_investigation_returns_502_on_corrupt_record(monkeypatch):
    class FakeHistory:
        async def get(self, run_id):
            raise main.StoredRecordError("Corrupt stored record")

    setup_history(monkeypatch, FakeHistory())
    response = client.get(f"/investigations/{uuid4()}")

    assert response.status_code == 502


def test_get_investigation_returns_502_on_storage_error(monkeypatch):
    class FakeHistory:
        async def get(self, run_id):
            raise RuntimeError("Storage unavailable")

    setup_history(monkeypatch, FakeHistory())
    response = client.get(f"/investigations/{uuid4()}")

    assert response.status_code == 502
