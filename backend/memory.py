"""
memory.py - a thin wrapper around the real Hindsight SDK (hindsight-client 1.3.2).

IncidentMemory (incident bank):
  ensure_bank()       -> make sure our memory bank exists (safe to call every startup)
  retain_incident()   -> store one incident in Hindsight
  recall_incidents()  -> search stored incidents with a natural-language question

InvestigationStore (separate investigations bank):
  ensure_bank()       -> create the bank only if it is missing; never reconfigure it
  save()              -> store one investigation record as an exact JSON document
  list()              -> newest-first page of stored records
  get()               -> one stored record, or None

We use the SDK's async methods (acreate_bank, aretain, arecall) because FastAPI
already runs an event loop; the SDK's sync methods would crash inside it.
"""

import asyncio
import json
from datetime import datetime, timezone
from typing import Any

from hindsight_client import Hindsight
from hindsight_client_api.exceptions import NotFoundException

from config import Settings

# Tells Hindsight what is worth extracting when we store an incident.
RETAIN_MISSION = (
    "These are software incident reports from monitored services. "
    "Extract the affected service, symptoms, severity, root cause, "
    "resolution steps, and when it happened. "
    "Do not assume an environment such as production or staging "
    "unless it is explicitly provided."
)

class IncidentMemory:
    def __init__(self, settings: Settings):
        self.bank_id = settings.hindsight_bank_id
        # Constructor signature from the installed SDK:
        # Hindsight(base_url, api_key=None, timeout=300.0, user_agent=None, max_attempts=3)
        self.client = Hindsight(
            base_url=settings.hindsight_base_url,
            api_key=settings.hindsight_api_key,
            timeout=120.0,
        )
        # Same client and credentials, different bank.
        self.investigations = InvestigationStore(self.client, settings.hindsight_investigations_bank_id)

    async def ensure_bank(self) -> dict[str, Any]:
        """Create the bank, or update it if it already exists (the SDK sends an HTTP PUT)."""
        profile = await self.client.acreate_bank(
            bank_id=self.bank_id,
            retain_mission=RETAIN_MISSION,
        )
        return {"bank_id": profile.bank_id, "name": profile.name}

    async def retain_incident(self, incident: dict[str, Any]) -> dict[str, Any]:
        """
        Store one incident.

        `incident` is a plain dict built by main.py from the request body.
        document_id = incident_id, so retaining the same ID again updates that incident.
        """
        content = _incident_to_text(incident)

        # Hindsight requires every metadata value to be a string.
        metadata = {
            "incident_id": incident["incident_id"],
            "service": incident["service"],
            "severity": incident["severity"],
            "status": incident["status"],
        }

        # Tags let us filter recall by service/severity later.
        tags = [
            f"service:{incident['service']}",
            f"severity:{incident['severity']}",
            *incident.get("tags", []),
        ]

        response = await self.client.aretain(
            bank_id=self.bank_id,
            content=content,
            timestamp=incident.get("occurred_at") or datetime.now(timezone.utc),
            context="software incident report",
            document_id=incident["incident_id"],
            metadata=metadata,
            tags=tags,
            retain_async=False,  # wait until Hindsight has processed it, so recall can find it
        )
        # Return exactly what Hindsight told us - nothing invented.
        return {
            "success": response.success,
            "bank_id": response.bank_id,
            "items_count": response.items_count,
            "document_id": incident["incident_id"],
        }


    async def recall_incidents(
        self, query: str, service: str | None = None, max_tokens: int = 4096
    ) -> list[dict[str, Any]]:
        """Search Hindsight and remove duplicate evidence records."""
        kwargs: dict[str, Any] = {
            "bank_id": self.bank_id,
            "query": query,
            "max_tokens": max_tokens,
        }

        if service:
            kwargs["tags"] = [f"service:{service}"]
            kwargs["tags_match"] = "any_strict"

        response = await self.client.arecall(**kwargs)

        results: list[dict[str, Any]] = []
        seen: set[str] = set()

        for r in response.results:
            original_text = r.text or ""
            core_text = original_text.split(" | When:", 1)[0]
            dedup_key = " ".join(core_text.lower().split())

            if not dedup_key or dedup_key in seen:
                continue

            seen.add(dedup_key)

            results.append({
                "id": r.id,
                "text": original_text,
                "type": r.type,
                "document_id": r.document_id,
                "occurred_start": r.occurred_start,
                "metadata": r.metadata,
                "tags": r.tags,
            })

        return results

    async def close(self) -> None:
        await self.client.aclose()


INVESTIGATION_TAG = "kind:investigation"


class StoredRecordError(Exception):
    """A stored document exists but is not a valid investigation record."""


class InvalidCursorError(Exception):
    """The pagination cursor was not one this API issued."""


class InvestigationStore:
    """
    Saved investigation reports, one Hindsight document per run.

    The bank uses retain_extraction_mode="chunks" (stores text verbatim, never
    calls an LLM) with observations off, so saving costs no extraction. Records
    are read back with get_document, whose original_text is the exact JSON we
    saved. Nothing is rebuilt from recall.
    """

    def __init__(self, client: Hindsight, bank_id: str):
        self.client = client
        self.bank_id = bank_id

    async def ensure_bank(self) -> dict[str, Any]:
        """Create the bank only if it does not exist. An existing bank is left exactly as it is."""
        found = await self.client.banks.list_banks(q=self.bank_id, limit=100)
        if any(b.bank_id == self.bank_id for b in found.banks):
            return {"bank_id": self.bank_id, "created": False}
        await self.client.acreate_bank(
            bank_id=self.bank_id,
            retain_extraction_mode="chunks",
            enable_observations=False,
        )
        return {"bank_id": self.bank_id, "created": True}

    async def save(self, record: dict[str, Any]) -> None:
        """Store the record as exact JSON. retain_async: don't wait for indexing."""
        request = record.get("request") or {}
        await self.client.aretain(
            bank_id=self.bank_id,
            content=json.dumps(record, ensure_ascii=False),
            timestamp=record["created_at"],
            context="resolveiq investigation record (exact JSON)",
            document_id=record["run_id"],
            # Hindsight requires every metadata value to be a string.
            metadata={
                "kind": "investigation",
                "run_id": record["run_id"],
                "incident_id": str(request.get("incident_id") or ""),
                "service": str(request.get("service") or ""),
                "created_at": record["created_at"],
            },
            tags=[INVESTIGATION_TAG],
            retain_async=True,
        )

    async def list(self, limit: int, cursor: str | None = None) -> dict[str, Any]:
        """
        Newest first by created_at (a stable order), paginated.

        Our cursor is opaque to callers: "c:<hindsight cursor>" when Hindsight
        returns one, else "o:<offset>" (Hindsight 1.3.2 often returns no
        next_cursor). New runs are added at the front, so offset paging can
        repeat an item on the next page but never skip one.
        """
        kwargs: dict[str, Any] = {}
        offset = 0
        if cursor:
            kind, _, value = cursor.partition(":")
            if kind == "c" and value:
                kwargs["cursor"] = value
            elif kind == "o" and value.isdigit():
                offset = int(value)
                kwargs["offset"] = offset
            else:
                raise InvalidCursorError("Invalid cursor.")
        page = await self.client.alist_documents(
            bank_id=self.bank_id,
            tags=[INVESTIGATION_TAG],
            time_field="created_at",
            limit=limit,
            **kwargs,
        )
        if page.next_cursor:
            next_cursor = f"c:{page.next_cursor}"
        elif "cursor" not in kwargs and page.items and offset + len(page.items) < page.total:
            next_cursor = f"o:{offset + len(page.items)}"
        else:
            next_cursor = None
        sem = asyncio.Semaphore(8)

        async def fetch(doc_id: str):
            async with sem:
                try:
                    return await self.get(doc_id)
                except StoredRecordError:
                    return None

        records = await asyncio.gather(*(fetch(item.id) for item in page.items))
        items = [r for r in records if r is not None]
        items.sort(key=lambda r: r["created_at"], reverse=True)
        return {
            "items": items,
            "total": page.total,
            "next_cursor": next_cursor,
            # Listed documents that were missing or not valid records.
            "skipped": len(records) - len(items),
        }

    async def get(self, run_id: str) -> dict[str, Any] | None:
        """The exact stored record, or None if there is no such document."""
        try:
            doc = await self.client.documents.get_document(self.bank_id, run_id)
        except NotFoundException:
            return None
        try:
            record = json.loads(doc.original_text or "")
        except ValueError:
            raise StoredRecordError(f"Stored document {run_id} is not valid JSON.")
        if not isinstance(record, dict) or record.get("run_id") != run_id:
            raise StoredRecordError(f"Stored document {run_id} is not an investigation record.")
        return record


def _incident_to_text(i: dict[str, Any]) -> str:
    """Turn the incident fields into readable text - Hindsight extracts facts from this."""
    lines = [
        f"Incident {i['incident_id']}: {i['title']}",
        f"Service: {i['service']}. Severity: {i['severity']}. Status: {i['status']}.",
        f"Description: {i['description']}",
    ]
    if i.get("root_cause"):
        lines.append(f"Root cause: {i['root_cause']}")
    if i.get("resolution"):
        lines.append(f"Resolution: {i['resolution']}")
    return "\n".join(lines)
