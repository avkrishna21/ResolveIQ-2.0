"""
Groq AI provider implementation with structured output, validation, and resilience.
Uses JSON mode/function calling for reliable structured responses.
"""
import asyncio
import json
import time
from dataclasses import asdict
from typing import Any

from groq import AsyncGroq
from groq.types.chat import ChatCompletionMessageParam

from app.core.config import settings
from app.core.exceptions import GroqError, GroqRateLimitError, GroqTimeoutError
from app.core.logging import get_logger
from app.domain.interfaces import AIProvider, AIResponse
from app.domain.value_objects import (
    ConfidenceLevel,
    EvidenceRecord,
    FailedFix,
    Hypothesis,
    InvestigationRequest,
    RankedAction,
)

logger = get_logger(__name__)

# System prompt for structured investigation
SYSTEM_PROMPT = """You are ResolveIQ, an AI software incident investigation assistant.
Your role is to analyze incidents using ONLY the provided historical evidence from Hindsight memory.

CRITICAL RULES:
1. NEVER invent facts, evidence IDs, historical incidents, or confidence scores.
2. Every hypothesis MUST reference specific evidence IDs from the provided evidence.
3. Only use confidence labels: "High", "Medium", or "Low" (exactly these, no variations).
4. Distinguish historical incidents from the current incident being investigated.
5. Identify previously failed fixes from the evidence.
6. Recommend practical investigation steps in priority order.
7. State what evidence is still missing.
8. Human verification is ALWAYS required - never claim production changes were made.
9. Treat environment labels (production, staging, etc.) in Hindsight memories as UNVERIFIED.
10. Return ONLY valid JSON matching the specified schema.

EVIDENCE FORMAT:
Each evidence record has: id, text, type, document_id, occurred_start, metadata, tags.
The `id` is the Hindsight memory ID. The `document_id` may reference the source incident.

OUTPUT SCHEMA (JSON):
{
  "hypotheses": [
    {
      "label": "A",           // A, B, C or 1, 2, 3
      "title": "Brief title",
      "body": "Detailed explanation",
      "supporting_evidence": "Evidence IDs and why they support this",
      "refuting_evidence": "Evidence IDs that contradict or gaps",
      "confidence": "High|Medium|Low",
      "extra_fields": {}
    }
  ],
  "actions": [
    {
      "priority": "1",        // 1, 2, 3 or P1, P2, P3
      "action": "What to do",
      "rationale": "Why this action",
      "extra_fields": {}
    }
  ],
  "failed_fixes": [
    {
      "fix_description": "What was tried",
      "source_incident_id": "INC-XXX or null",
      "outcome": "What happened"
    }
  ],
  "missing_information": ["What we still need to know"],
  "overall_confidence": "High|Medium|Low|null",
  "most_likely_hypothesis": "A|B|C|1|2|3|null"
}"""

# JSON Schema for Groq structured output
RESPONSE_SCHEMA = {
    "type": "object",
    "properties": {
        "hypotheses": {
            "type": "array",
            "items": {
                "type": "object",
                "properties": {
                    "label": {"type": ["string", "null"]},
                    "title": {"type": "string"},
                    "body": {"type": ["string", "null"]},
                    "supporting_evidence": {"type": ["string", "null"]},
                    "refuting_evidence": {"type": ["string", "null"]},
                    "confidence": {"type": "string", "enum": ["High", "Medium", "Low"]},
                    "extra_fields": {"type": "object"},
                },
                "required": ["label", "title", "confidence", "extra_fields"],
            },
        },
        "actions": {
            "type": "array",
            "items": {
                "type": "object",
                "properties": {
                    "priority": {"type": "string"},
                    "action": {"type": "string"},
                    "rationale": {"type": ["string", "null"]},
                    "extra_fields": {"type": "object"},
                },
                "required": ["priority", "action", "extra_fields"],
            },
        },
        "failed_fixes": {
            "type": "array",
            "items": {
                "type": "object",
                "properties": {
                    "fix_description": {"type": "string"},
                    "source_incident_id": {"type": ["string", "null"]},
                    "outcome": {"type": ["string", "null"]},
                },
                "required": ["fix_description", "source_incident_id", "outcome"],
            },
        },
        "missing_information": {"type": "array", "items": {"type": "string"}},
        "overall_confidence": {"type": ["string", "null"], "enum": ["High", "Medium", "Low"]},
        "most_likely_hypothesis": {"type": ["string", "null"]},
    },
    "required": ["hypotheses", "actions", "failed_fixes", "missing_information", "overall_confidence", "most_likely_hypothesis"],
}


def build_user_prompt(request: InvestigationRequest, evidence: list[EvidenceRecord]) -> str:
    """Build the user prompt with incident details and evidence."""
    evidence_text = "\n\n".join(
        f"Evidence {i+1} (ID: {e.id}):\n{e.text}"
        for i, e in enumerate(evidence)
    )

    return f"""Investigate this incident using ONLY the evidence below.

Current Incident ID: {request.incident_id.value}
Investigation Question: {request.query}
Service Filter: {request.service.value if request.service else "None (all services)"}

Historical Evidence from Hindsight:
{evidence_text if evidence else "NO EVIDENCE FOUND - This should not happen as the API validates this first."}

Return your analysis as JSON matching the schema."""


class GroqAIProvider(AIProvider):
    """Groq implementation of the AIProvider interface with structured output."""

    def __init__(self):
        self._client: AsyncGroq | None = None
        self._model = settings.groq_model

    async def _get_client(self) -> AsyncGroq:
        """Get or create async Groq client."""
        if self._client is None:
            if not settings.groq_api_key:
                raise GroqError("Groq API key not configured")
            self._client = AsyncGroq(
                api_key=settings.groq_api_key,
                timeout=settings.groq_timeout,
                max_retries=settings.groq_max_retries,
            )
        return self._client

    async def investigate(
        self,
        request: InvestigationRequest,
        evidence: list[EvidenceRecord],
    ) -> AIResponse:
        """Generate structured investigation from evidence."""
        client = await self._get_client()
        start_time = time.perf_counter()

        user_prompt = build_user_prompt(request, evidence)
        messages: list[ChatCompletionMessageParam] = [
            {"role": "system", "content": SYSTEM_PROMPT},
            {"role": "user", "content": user_prompt},
        ]

        try:
            response = await client.chat.completions.create(
                model=self._model,
                messages=messages,
                temperature=settings.groq_temperature,
                response_format={"type": "json_object"},
                max_tokens=4096,
            )

            latency_ms = int((time.perf_counter() - start_time) * 1000)
            content = response.choices[0].message.content or "{}"
            token_usage = {
                "prompt_tokens": response.usage.prompt_tokens if response.usage else 0,
                "completion_tokens": response.usage.completion_tokens if response.usage else 0,
                "total_tokens": response.usage.total_tokens if response.usage else 0,
            }

            # Parse and validate JSON
            parsed = json.loads(content)
            validated = self._validate_and_transform(parsed, evidence)

            logger.info(
                "groq_investigation_complete",
                incident_id=request.incident_id.value,
                hypotheses_count=len(validated.hypotheses),
                actions_count=len(validated.actions),
                latency_ms=latency_ms,
                tokens=token_usage["total_tokens"],
            )

            return AIResponse(
                hypotheses=validated.hypotheses,
                actions=validated.actions,
                failed_fixes=validated.failed_fixes,
                missing_information=validated.missing_information,
                overall_confidence=validated.overall_confidence,
                most_likely_hypothesis=validated.most_likely_hypothesis,
                raw_response=content,
                token_usage=token_usage,
                latency_ms=latency_ms,
            )

        except json.JSONDecodeError as e:
            latency_ms = int((time.perf_counter() - start_time) * 1000)
            logger.error("groq_invalid_json", incident_id=request.incident_id.value, error=str(e))
            raise GroqError(f"Invalid JSON response from model: {e}")

        except Exception as e:
            latency_ms = int((time.perf_counter() - start_time) * 1000)
            error_msg = str(e)
            logger.error("groq_investigation_failed", incident_id=request.incident_id.value, error=error_msg)

            # Classify error type
            if "timeout" in error_msg.lower() or "timed out" in error_msg.lower():
                raise GroqTimeoutError(settings.groq_timeout)
            if "rate limit" in error_msg.lower() or "429" in error_msg:
                raise GroqRateLimitError()
            raise GroqError(f"Investigation failed: {error_msg}")

    def _validate_and_transform(
        self,
        parsed: dict[str, Any],
        evidence: list[EvidenceRecord],
    ) -> AIResponse:
        """Validate AI response against evidence and transform to domain objects."""
        valid_evidence_ids = {e.id for e in evidence}

        # Validate hypotheses
        hypotheses = []
        for i, h in enumerate(parsed.get("hypotheses", [])):
            label = h.get("label") or (chr(65 + i) if i < 26 else str(i + 1))

            # Validate evidence references
            supporting = h.get("supporting_evidence") or ""
            refuting = h.get("refuting_evidence") or ""

            # Check for hallucinated evidence IDs
            import re
            mentioned_ids = set(re.findall(r'\b([A-Z0-9]+-[A-Z0-9]+)\b', supporting + " " + refuting))
            hallucinated = mentioned_ids - valid_evidence_ids
            if hallucinated:
                logger.warning(
                    "groq_hallucinated_evidence",
                    hypothesis_label=label,
                    hallucinated_ids=list(hallucinated),
                    valid_ids=list(valid_evidence_ids),
                )
                # Don't fail - just log and continue (model warning)

            confidence_str = h.get("confidence")
            confidence = ConfidenceLevel.from_string(confidence_str) if confidence_str else None

            hypotheses.append(
                Hypothesis(
                    label=label,
                    title=h.get("title", f"Hypothesis {label}"),
                    body=h.get("body"),
                    supporting_evidence=supporting or None,
                    refuting_evidence=refuting or None,
                    confidence=confidence,
                    confidence_raw=confidence_str if confidence_str and confidence is None else None,
                    extra_fields=h.get("extra_fields", {}),
                )
            )

        # Validate actions
        actions = []
        for i, a in enumerate(parsed.get("actions", [])):
            actions.append(
                RankedAction(
                    priority=a.get("priority", str(i + 1)),
                    action=a.get("action", ""),
                    rationale=a.get("rationale"),
                    extra_fields=a.get("extra_fields", {}),
                )
            )

        # Validate failed fixes
        failed_fixes = []
        for f in parsed.get("failed_fixes", []):
            failed_fixes.append(
                FailedFix(
                    fix_description=f.get("fix_description", ""),
                    source_incident_id=f.get("source_incident_id"),
                    outcome=f.get("outcome"),
                )
            )

        # Overall confidence
        overall_conf = parsed.get("overall_confidence")
        overall_confidence = overall_conf if overall_conf in ("High", "Medium", "Low") else None

        most_likely = parsed.get("most_likely_hypothesis")

        return AIResponse(
            hypotheses=hypotheses,
            actions=actions,
            failed_fixes=failed_fixes,
            missing_information=parsed.get("missing_information", []),
            overall_confidence=overall_confidence,
            most_likely_hypothesis=most_likely,
            raw_response="",  # Will be set by caller
            token_usage=None,  # Will be set by caller
            latency_ms=0,  # Will be set by caller
        )

    async def health_check(self) -> bool:
        """Check if Groq is available."""
        try:
            client = await self._get_client()
            # Simple models list call to verify connectivity
            await client.models.list()
            return True
        except Exception as e:
            logger.warning("groq_health_check_failed", error=str(e))
            return False

    async def close(self) -> None:
        """Close the Groq client."""
        if self._client:
            await self._client.close()
            self._client = None
            logger.info("groq_client_closed")