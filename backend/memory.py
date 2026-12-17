"""
memory.py - a thin wrapper around the real Hindsight SDK (hindsight-client 1.3.2).

Three jobs:
  ensure_bank()       -> make sure our memory bank exists (safe to call every startup)
  retain_incident()   -> store one incident in Hindsight
  recall_incidents()  -> search stored incidents with a natural-language question

We use the SDK's async methods (acreate_bank, aretain, arecall) because FastAPI
already runs an event loop; the SDK's sync methods would crash inside it.
"""

from datetime import datetime, timezone
from typing import Any

from hindsight_client import Hindsight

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
