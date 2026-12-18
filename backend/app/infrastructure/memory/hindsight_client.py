"""
Hindsight memory provider implementation.
Wraps the hindsight-client SDK with resilience patterns.
"""
import asyncio
from datetime import datetime, timezone
from typing import Any

from hindsight_client import Hindsight
from hindsight_client_api.exceptions import ApiException

from app.core.config import settings
from app.core.exceptions import HindsightError
from app.core.logging import get_logger
from app.domain.interfaces import MemoryProvider, MemorySearchResult, RetainResult
from app.domain.value_objects import EvidenceRecord, IncidentId, ServiceName

logger = get_logger(__name__)

# Mission statement for Hindsight extraction
RETAIN_MISSION = (
    "These are software incident reports from monitored services. "
    "Extract the affected service, symptoms, severity, root cause, "
    "resolution steps, and when it happened. "
    "Do not assume an environment such as production or staging "
    "unless it is explicitly provided."
)


class HindsightMemoryProvider(MemoryProvider):
    """Hindsight implementation of the MemoryProvider interface."""

    def __init__(self):
        self._client: Hindsight | None = None
        self._bank_id = settings.hindsight_bank_id
        self._ready = False
        self._error: str | None = None

    async def _get_client(self) -> Hindsight:
        """Get or create Hindsight client with connection pooling."""
        if self._client is None:
            self._client = Hindsight(
                base_url=settings.hindsight_base_url,
                api_key=settings.hindsight_api_key,
                timeout=settings.hindsight_timeout,
                max_attempts=settings.hindsight_max_retries,
            )
        return self._client

    async def ensure_bank(self) -> dict[str, Any]:
        """Create or update the memory bank."""
        client = await self._get_client()
        try:
            profile = await client.acreate_bank(
                bank_id=self._bank_id,
                retain_mission=RETAIN_MISSION,
            )
            self._ready = True
            self._error = None
            logger.info("hindsight_bank_ready", bank_id=profile.bank_id, name=profile.name)
            return {"bank_id": profile.bank_id, "name": profile.name}
        except ApiException as e:
            self._ready = False
            self._error = self._describe_error(e)
            logger.error("hindsight_bank_failed", error=self._error)
            raise HindsightError(self._error, status_code=e.status or 502)
        except Exception as e:
            self._ready = False
            self._error = str(e)
            logger.error("hindsight_bank_unexpected_error", error=str(e))
            raise HindsightError(f"Unexpected error: {e}")

    async def retain_incident(
        self,
        incident_id: IncidentId,
        title: str,
        description: str,
        service: ServiceName,
        severity: str,
        status: str,
        root_cause: str | None = None,
        resolution: str | None = None,
        occurred_at: str | None = None,
        tags: list[str] | None = None,
    ) -> RetainResult:
        """Store an incident in Hindsight."""
        client = await self._get_client()

        content = self._incident_to_text(
            incident_id.value, title, description, service.value, severity, status, root_cause, resolution
        )

        metadata = {
            "incident_id": incident_id.value,
            "service": service.value,
            "severity": severity,
            "status": status,
        }

        tag_list = [
            f"service:{service.value}",
            f"severity:{severity}",
            *(tags or []),
        ]

        try:
            response = await client.aretain(
                bank_id=self._bank_id,
                content=content,
                timestamp=datetime.fromisoformat(occurred_at) if occurred_at else datetime.now(timezone.utc),
                context="software incident report",
                document_id=incident_id.value,
                metadata=metadata,
                tags=tag_list,
                retain_async=False,  # Wait for indexing so recall can find it
            )
            logger.info(
                "hindsight_retain_success",
                incident_id=incident_id.value,
                success=response.success,
                items_count=response.items_count,
            )
            return RetainResult(
                success=response.success,
                bank_id=response.bank_id,
                items_count=response.items_count,
                document_id=incident_id.value,
            )
        except ApiException as e:
            error_msg = self._describe_error(e)
            logger.error("hindsight_retain_failed", incident_id=incident_id.value, error=error_msg)
            raise HindsightError(f"Retain failed: {error_msg}", status_code=e.status or 502)
        except Exception as e:
            logger.error("hindsight_retain_unexpected", incident_id=incident_id.value, error=str(e))
            raise HindsightError(f"Retain failed: {e}")

    async def search_incidents(
        self,
        query: str,
        service: ServiceName | None = None,
        max_tokens: int = 4096,
    ) -> MemorySearchResult:
        """Search Hindsight for relevant historical incidents."""
        client = await self._get_client()

        kwargs: dict[str, Any] = {
            "bank_id": self._bank_id,
            "query": query,
            "max_tokens": max_tokens,
        }

        if service:
            kwargs["tags"] = [f"service:{service.value}"]
            kwargs["tags_match"] = "any_strict"

        try:
            response = await client.arecall(**kwargs)

            results: list[EvidenceRecord] = []
            seen: set[str] = set()

            for r in response.results:
                original_text = r.text or ""
                core_text = original_text.split(" | When:", 1)[0]
                dedup_key = " ".join(core_text.lower().split())

                if not dedup_key or dedup_key in seen:
                    continue

                seen.add(dedup_key)

                results.append(
                    EvidenceRecord(
                        id=r.id,
                        text=original_text,
                        type=r.type,
                        document_id=r.document_id,
                        occurred_start=r.occurred_start,
                        metadata=r.metadata or {},
                        tags=r.tags or [],
                    )
                )

            logger.info(
                "hindsight_search_complete",
                query=query[:100],
                service=service.value if service else None,
                results_count=len(results),
                total_returned=len(response.results),
            )

            return MemorySearchResult(
                query=query,
                records=results,
                total_count=len(results),
            )
        except ApiException as e:
            error_msg = self._describe_error(e)
            logger.error("hindsight_search_failed", query=query[:100], error=error_msg)
            raise HindsightError(f"Recall failed: {error_msg}", status_code=e.status or 502)
        except Exception as e:
            logger.error("hindsight_search_unexpected", query=query[:100], error=str(e))
            raise HindsightError(f"Recall failed: {e}")

    async def close(self) -> None:
        """Close the Hindsight client."""
        if self._client:
            await self._client.aclose()
            self._client = None
            logger.info("hindsight_client_closed")

    def _incident_to_text(
        self,
        incident_id: str,
        title: str,
        description: str,
        service: str,
        severity: str,
        status: str,
        root_cause: str | None,
        resolution: str | None,
    ) -> str:
        """Convert incident to text for Hindsight extraction."""
        lines = [
            f"Incident {incident_id}: {title}",
            f"Service: {service}. Severity: {severity}. Status: {status}.",
            f"Description: {description}",
        ]
        if root_cause:
            lines.append(f"Root cause: {root_cause}")
        if resolution:
            lines.append(f"Resolution: {resolution}")
        return "\n".join(lines)

    def _describe_error(self, e: ApiException) -> str:
        """Create safe error description without leaking credentials."""
        body = (e.body or "")[:300] if isinstance(e.body, str) else ""
        return f"Hindsight API error {e.status} {e.reason}: {body}".strip()