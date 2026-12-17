"""
main.py - the FastAPI web server.

Endpoints:
  GET  /health            -> is the server up, and did the bank check succeed?
  POST /incidents         -> store an incident in Hindsight (real retain call)
  POST /incidents/search  -> search incidents in Hindsight (real recall call)
  POST /incidents/investigate -> recall evidence, ask Groq, save the run (best-effort)
  GET  /investigations    -> saved investigation records, newest first (paginated)
  GET  /investigations/{run_id} -> one saved investigation record, exactly as stored

Run it with:  uvicorn main:app --reload
Interactive docs: http://127.0.0.1:8000/docs
"""

import asyncio
import logging
import time
import uuid
from contextlib import asynccontextmanager
from datetime import datetime, timezone
from typing import Literal

from fastapi import FastAPI, HTTPException, Query
from hindsight_client_api.exceptions import ApiException
from pydantic import BaseModel, Field
from groq import Groq

from config import load_settings
from memory import IncidentMemory, InvalidCursorError, StoredRecordError

log = logging.getLogger("resolveiq")

# ---------- Startup / shutdown ----------

# Shared state, filled in when the app starts.
state: dict = {
    "memory": None,
    "bank_ready": False,
    "bank_error": None,
    # Investigation history uses its own bank; a problem there never blocks investigations.
    "history_ready": False,
    "history_error": None,
}


@asynccontextmanager
async def lifespan(app: FastAPI):
    settings = load_settings()  # crashes with a clear ConfigError if .env is wrong
    memory = IncidentMemory(settings)
    state["memory"] = memory
    try:
        await memory.ensure_bank()
        state["bank_ready"] = True
    except Exception as e:  # keep server running so /health can show the problem
        state["bank_error"] = _describe_error(e)
    try:
        await memory.investigations.ensure_bank()
        state["history_ready"], state["history_error"] = True, None
    except Exception as e:  # history is optional: investigations keep working without it
        state["history_ready"], state["history_error"] = False, _describe_error(e)
    yield
    await memory.close()


app = FastAPI(title="ResolveIQ Backend", lifespan=lifespan)


# ---------- Request bodies (Pydantic validates them for us) ----------

class IncidentIn(BaseModel):
    incident_id: str | None = Field(None, description="Leave empty to auto-generate")
    title: str = Field(..., min_length=3)
    description: str = Field(..., min_length=10)
    service: str = Field(..., min_length=1, examples=["payments-api"])
    severity: Literal["low", "medium", "high", "critical"]
    status: Literal["open", "investigating", "resolved"] = "open"
    root_cause: str | None = None
    resolution: str | None = None
    occurred_at: datetime | None = None
    tags: list[str] = []


class SearchIn(BaseModel):
    query: str = Field(..., min_length=3, examples=["Why did checkout payments time out?"])
    service: str | None = Field(None, description="Only return incidents for this service")
    max_tokens: int = Field(4096, ge=256, le=16384)

class InvestigateIn(BaseModel):
    incident_id: str = Field(..., min_length=3)
    query: str = Field(
        ...,
        min_length=3,
        description="What should the AI investigate about this incident?"
    )
    service: str | None = None
    max_tokens: int = Field(4096, ge=256, le=16384)
# ---------- Helpers ----------

def _describe_error(e: Exception) -> str:
    """Short, safe error text. Hindsight error bodies never contain our API key."""
    if isinstance(e, ApiException):
        body = (e.body or "")[:300] if isinstance(e.body, str) else ""
        return f"Hindsight API error {e.status} {e.reason}: {body}".strip()
    return f"{type(e).__name__}: {e}"


def _get_memory() -> IncidentMemory:
    if not state["bank_ready"]:
        raise HTTPException(503, f"Memory bank not ready: {state['bank_error']}")
    return state["memory"]


def _get_history():
    if not state["history_ready"]:
        raise HTTPException(503, f"Investigation history not available: {state['history_error']}")
    return state["memory"].investigations


SAVE_TIMEOUT_S = 10.0


async def _save_investigation(record: dict) -> bool:
    """Best-effort: a save failure is logged and reported as False, never raised."""
    if not state["history_ready"]:
        return False
    try:
        await asyncio.wait_for(state["memory"].investigations.save(record), SAVE_TIMEOUT_S)
        return True
    except Exception as e:
        log.warning("Saving investigation %s failed: %s", record.get("run_id"), _describe_error(e))
        return False


# ---------- Endpoints ----------

@app.get("/health")
@app.get("/api/health")

async def health():
    return {
        "status": "ok",
        "bank_id": state["memory"].bank_id if state["memory"] else None,
        "bank_ready": state["bank_ready"],
        "bank_error": state["bank_error"],
        "history_ready": state["history_ready"],
        "history_error": state["history_error"],
    }

@app.post("/incidents")
@app.post("/api/incidents")
async def create_incident(incident: IncidentIn):
    memory = _get_memory()
    data = incident.model_dump()
    data["incident_id"] = data["incident_id"] or f"INC-{uuid.uuid4().hex[:8].upper()}"
    try:
        result = await memory.retain_incident(data)
    except Exception as e:
        # Report the real failure - never pretend it worked.
        raise HTTPException(502, f"Retain failed: {_describe_error(e)}")
    return {"incident_id": data["incident_id"], "hindsight": result}

@app.post("/incidents/search")
@app.post("/api/incidents/search")
async def search_incidents(body: SearchIn):
    memory = _get_memory()
    try:
        results = await memory.recall_incidents(body.query, body.service, body.max_tokens)
    except Exception as e:
        raise HTTPException(502, f"Recall failed: {_describe_error(e)}")
    return {"query": body.query, "count": len(results), "results": results}

@app.post("/incidents/investigate")
@app.post("/api/incidents/investigate")
async def investigate_incident(body: InvestigateIn):
    memory = _get_memory()
    started = time.monotonic()
    created_at = datetime.now(timezone.utc).isoformat()

    settings = load_settings()
    if not settings.groq_api_key:
        raise HTTPException(503, "Groq API key is not configured.")

    # Retrieve evidence from Hindsight.
    try:
        evidence = await memory.recall_incidents(
            query=body.query,
            service=body.service,
            max_tokens=body.max_tokens,
        )
    except Exception as e:
        raise HTTPException(502, f"Hindsight recall failed: {_describe_error(e)}")

    if not evidence:
        raise HTTPException(
            404,
            "No relevant historical evidence found in Hindsight."
        )

    # Ask Groq to reason only from retrieved evidence.
    client = Groq(api_key=settings.groq_api_key)

    prompt = f"""
You are ResolveIQ, an AI software incident investigation assistant.

Analyze the current incident using the historical evidence from Hindsight.

Current incident ID: {body.incident_id}
Investigation question: {body.query}

Historical evidence:
{evidence}


Rules:
1. Do not invent facts or claim unsupported root causes.
2. Separate confirmed evidence from hypotheses.
3. Identify previously failed fixes.
4. Recommend practical investigation steps in priority order.
5. State what evidence is still missing.
6. Never claim that a production system was changed or fixed.
7. Clearly state that human verification is required.
8. Never assume an environment such as production or staging.
9. Treat all environment labels such as production or staging in Hindsight-generated memories as unverified unless explicitly confirmed in the original incident data.
10. Use only these exact confidence labels: Low, Medium, or High. Never use combinations such as Medium-high, Low-medium, or numerical percentages.
11. Distinguish historical incidents from the current incident.


Return:
- Incident summary
- Relevant historical evidence
- Probable root cause or unknown
- Confidence level and reasoning
- Ranked recommended actions
- Missing information
- Verification status
"""

    try:
        response = client.chat.completions.create(
            model="openai/gpt-oss-120b",
            messages=[
                {
                    "role": "system",
                    "content": "You are a careful, evidence-based SRE incident investigator."
                },
                {"role": "user", "content": prompt},
            ],
            temperature=0.2,
        )
    except Exception as e:
        raise HTTPException(502, f"Groq investigation failed: {type(e).__name__}: {e}")

    run_id = str(uuid.uuid4())
    result = {
        "incident_id": body.incident_id,
        "evidence_count": len(evidence),
        "evidence": evidence,
        "investigation": response.choices[0].message.content,
        "production_resolution_verified": False,
        "run_id": run_id,
    }
    # Exactly what this endpoint returns (minus history_saved), plus the request.
    record = {
        "schema": 1,
        "run_id": run_id,
        "created_at": created_at,
        "duration_ms": int((time.monotonic() - started) * 1000),
        "request": body.model_dump(mode="json"),
        "response": result,
    }
    history_saved = await _save_investigation(record)
    return {**result, "history_saved": history_saved}


@app.get("/investigations")
@app.get("/api/investigations")
async def list_investigations(
    limit: int = Query(20, ge=1, le=50),
    cursor: str | None = Query(None, max_length=512),
):
    history = _get_history()
    try:
        return await history.list(limit=limit, cursor=cursor)
    except InvalidCursorError as e:
        raise HTTPException(422, str(e))
    except Exception as e:
        raise HTTPException(502, f"Listing investigations failed: {_describe_error(e)}")


@app.get("/investigations/{run_id}")
@app.get("/api/investigations/{run_id}")
async def get_investigation(run_id: str):
    # Run ids are canonical UUIDs (we generate them); anything else cannot exist.
    try:
        valid = str(uuid.UUID(run_id)) == run_id
    except ValueError:
        valid = False
    if not valid:
        raise HTTPException(404, "Investigation not found.")
    history = _get_history()
    try:
        record = await history.get(run_id)
    except StoredRecordError as e:
        raise HTTPException(502, str(e))
    except Exception as e:
        raise HTTPException(502, f"Loading investigation failed: {_describe_error(e)}")
    if record is None:
        raise HTTPException(404, "Investigation not found.")
    return record
