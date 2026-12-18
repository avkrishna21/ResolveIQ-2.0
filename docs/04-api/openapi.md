# API Documentation

## Base URL

```
Development: http://localhost:8000/api
Production:  https://api.resolveiq.example.com/api
```

## Authentication

Currently none (Phase 4 will add JWT). All endpoints are public in development.

## Rate Limiting

- **Default**: 60 requests/minute per IP
- **Investigation**: 10 requests/minute per IP (expensive operation)
- **Headers**: `X-RateLimit-Limit`, `X-RateLimit-Remaining`, `X-RateLimit-Reset`

## Error Format

All errors follow a consistent format:

```json
{
  "error": "ERROR_CODE",
  "message": "Human-readable description",
  "details": {
    "field": "field_name",
    "retry_after": 60
  }
}
```

### Common Error Codes

| Code | HTTP Status | Description |
|------|-------------|-------------|
| `VALIDATION_ERROR` | 422 | Request body validation failed |
| `NOT_FOUND` | 404 | Resource not found |
| `NO_EVIDENCE` | 404 | No relevant historical evidence found |
| `HINDSIGHT_ERROR` | 502 | Hindsight API error |
| `GROQ_ERROR` | 502 | Groq AI provider error |
| `GROQ_TIMEOUT` | 504 | Groq request timed out |
| `GROQ_RATE_LIMIT` | 429 | Groq rate limit exceeded |
| `CONFIGURATION_ERROR` | 500 | Server misconfiguration |
| `RATE_LIMIT_EXCEEDED` | 429 | Too many requests |

---

## Endpoints

### Health Check

#### `GET /health`

Overall service health and dependency status.

**Response (200):**
```json
{
  "status": "healthy|degraded",
  "service": "ResolveIQ",
  "version": "1.0.0",
  "trace_id": "uuid",
  "dependencies": {
    "memory": {
      "ready": true,
      "error": null,
      "bank_id": "bank-123"
    },
    "ai": {
      "configured": true
    }
  }
}
```

#### `GET /health/ready`

Kubernetes readiness probe.

**Response (200):**
```json
{"ready": true}
```
or
```json
{"ready": false, "reason": "Memory bank not ready"}
```

#### `GET /health/live`

Kubernetes liveness probe.

**Response (200):**
```json
{"alive": true}
```

---

### Incidents

#### `POST /incidents`

Store an incident in Hindsight memory.

**Request:**
```json
{
  "incident_id": "INC-20261218-ABC123",
  "title": "Checkout payments timing out",
  "description": "Checkout requests to payments-api started timing out after 30s around 14:05 UTC, shortly after a deploy. Error rate 18%.",
  "service": "payments-api",
  "severity": "high",
  "status": "resolved",
  "root_cause": "Long-running database query exhausted connection pool",
  "resolution": "Killed migration query, increased pool size from 20 to 50",
  "occurred_at": "2026-12-18T14:05:00Z",
  "tags": ["deploy", "database", "timeout"]
}
```

**Notes:**
- `incident_id` auto-generated if omitted (format: `INC-YYYYMMDD-XXXXXX`)
- `status` defaults to `resolved`
- `occurred_at` defaults to now
- Re-using an existing `incident_id` updates that incident

**Response (201):**
```json
{
  "incident_id": "INC-20261218-ABC123",
  "hindsight": {
    "success": true,
    "bank_id": "bank-123",
    "items_count": 5,
    "document_id": "INC-20261218-ABC123"
  }
}
```

#### `POST /incidents/search`

Search Hindsight memory for relevant historical incidents.

**Request:**
```json
{
  "query": "Why did checkout payments time out after deploy?",
  "service": "payments-api",
  "max_tokens": 4096
}
```

**Notes:**
- `query`: Natural language, semantic search (not keywords)
- `service`: Optional filter by service tag
- `max_tokens`: Context budget for Hindsight (256-16384)

**Response (200):**
```json
{
  "query": "Why did checkout payments time out after deploy?",
  "count": 3,
  "results": [
    {
      "id": "mem-abc123",
      "text": "Incident INC-20260115-001: Connection pool exhaustion\nService: payments-api. Severity: high. Status: resolved.\nDescription: Long-running migration query exhausted connection pool\nRoot cause: Migration query held connections for 5min\nResolution: Killed migration, increased pool size to 50\n| When: 2026-01-15T10:30:00Z | Where: production",
      "type": "experience",
      "document_id": "INC-20260115-001",
      "occurred_start": "2026-01-15T10:30:00Z",
      "metadata": {
        "incident_id": "INC-20260115-001",
        "service": "payments-api",
        "severity": "high",
        "status": "resolved"
      },
      "tags": ["service:payments-api", "severity:high", "deploy"]
    }
  ]
}
```

---

### Investigations

#### `POST /incidents/investigate`

Execute AI-powered incident investigation using historical memory.

**Request:**
```json
{
  "incident_id": "INC-20261218-XYZ789",
  "query": "Checkout requests to payments-api timing out after 30s around 14:05 UTC, shortly after a deploy. Error rate 18%. What is the most likely cause, and what should we check first?",
  "service": "payments-api",
  "max_tokens": 4096
}
```

**Notes:**
- `incident_id`: Identifier for this investigation (not the historical incident)
- `query`: Investigation question - include symptoms, timing, recent changes, errors
- `service`: Optional filter for evidence recall
- `max_tokens`: Evidence context budget

**Response (200) - Structured Format:**
```json
{
  "incident_id": "INC-20261218-XYZ789",
  "evidence_count": 3,
  "evidence": [...],
  "hypotheses": [
    {
      "label": "A",
      "title": "Database connection pool exhaustion",
      "body": "The evidence shows...",
      "supporting_evidence": "EV-001, EV-004 show connection pool exhaustion patterns",
      "refuting_evidence": "EV-002 shows normal CPU, ruling out compute saturation",
      "confidence": "High",
      "confidence_raw": null,
      "extra_fields": {}
    }
  ],
  "actions": [
    {
      "priority": "1",
      "action": "Inspect active database connections and pool usage",
      "rationale": "Connection pool exhaustion confirmed by historical evidence",
      "extra_fields": {}
    }
  ],
  "failed_fixes": [
    {
      "fix_description": "Restart application service",
      "source_incident_id": "INC-20260115-001",
      "outcome": "Did not resolve - pool exhaustion persisted",
      "corroborated": true
    }
  ],
  "missing_information": ["Exact query causing exhaustion", "Current pool configuration"],
  "overall_confidence": "High",
  "most_likely_hypothesis": "A",
  "production_verified": false,
  "investigation_text": "Full markdown investigation...",
  "ai_latency_ms": 1250,
  "token_usage": {"prompt_tokens": 2450, "completion_tokens": 890, "total_tokens": 3340},
  "duration_ms": 2100
}
```

**Response (200) - Legacy Format (backward compatibility):**
```json
{
  "incident_id": "INC-20261218-XYZ789",
  "evidence_count": 3,
  "evidence": [...],
  "investigation": "Full markdown investigation...",
  "production_resolution_verified": false
}
```

**Errors:**
- `404 NO_EVIDENCE`: No relevant historical evidence found
- `503`: Groq API key not configured
- `502`: Hindsight or Groq upstream error
- `504`: Groq timeout

#### `POST /investigations/{investigation_id}/verify` (Phase 4)

Verify or reject an investigation result.

**Request:**
```json
{
  "action": "verify",
  "verified_by": "engineer@example.com",
  "notes": "Confirmed root cause matches production fix. Pool size increased to 50."
}
```

**Response (200):**
```json
{
  "investigation_id": "uuid",
  "status": "verified",
  "verified_at": "2026-12-18T15:30:00Z",
  "verified_by": "engineer@example.com"
}
```

#### `GET /investigations` (Phase 4)

List recent investigations.

**Response (200):**
```json
{
  "investigations": [
    {"id": "uuid", "incident_id": "INC-001", "status": "verified", "created_at": "..."}
  ],
  "total": 1
}
```

---

## Data Types

### EvidenceRecord
```json
{
  "id": "mem-abc123",
  "text": "Full text with | When: ... | Where: ... fields",
  "type": "experience|observation|world|opinion",
  "document_id": "INC-20260115-001",
  "occurred_start": "2026-01-15T10:30:00Z",
  "metadata": {"incident_id": "...", "service": "...", "severity": "...", "status": "..."},
  "tags": ["service:payments-api", "severity:high", "custom-tag"]
}
```

### HypothesisResponse
```json
{
  "label": "A",
  "title": "Brief title",
  "body": "Detailed explanation",
  "supporting_evidence": "EV-001, EV-004 support this",
  "refuting_evidence": "EV-002 contradicts",
  "confidence": "High|Medium|Low",
  "confidence_raw": "Original text if not standard label",
  "extra_fields": {}
}
```

### RankedActionResponse
```json
{
  "priority": "1",
  "action": "What to do",
  "rationale": "Why",
  "extra_fields": {}
}
```

### FailedFixResponse
```json
{
  "fix_description": "What was tried",
  "source_incident_id": "INC-XXX",
  "outcome": "What happened",
  "corroborated": true
}
```

---

## Provenance System

The UI distinguishes three types of content:

| Badge | Meaning | Source |
|-------|---------|--------|
| 🔵 **Evidence** | Stored memory, verbatim from Hindsight | `evidence` array |
| 🟣 **Hypothesis** | AI-generated, not verified | `hypotheses`, `actions`, `failed_fixes` |
| 🟡 **Unverified** | Environment label from Hindsight, not confirmed | `metadata.environment` |

**Rule**: Never trust a hypothesis without checking its cited evidence IDs.