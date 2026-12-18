# ResolveIQ – System Architecture Document

**Version:** 1.0  
**Project:** ResolveIQ  
**Architecture Style:** Modular Monolith with Clean Architecture principles  
**Date:** 2026-12-18

---

## 1. System Overview

ResolveIQ is an AI-assisted incident investigation platform designed to investigate software incidents using historical team memory and evidence-grounded AI reasoning.

**Core Value Proposition:** An AI system that remembers your team's incidents, retrieves relevant evidence, identifies previously failed fixes, generates traceable hypotheses, and requires human verification.

---

## 2. Architectural Goals

| Goal | Description |
|------|-------------|
| **Modularity** | Clear module boundaries with dependency inversion |
| **Testability** | All business logic unit-testable with mocked externals |
| **Provider Independence** | Swap AI (Groq→OpenAI) or Memory (Hindsight→PostgreSQL) without changing domain logic |
| **Traceability** | Every AI claim references verifiable evidence IDs |
| **Human-in-the-Loop** | Verification required before production action |
| **Observability** | Structured logging, trace IDs, latency tracking |
| **Reliability** | Timeouts, retries, circuit breakers for external calls |

---

## 3. Core Components

```
┌─────────────────────────────────────────────────────────────────┐
│                    PRESENTATION LAYER                           │
│  React 19 + TypeScript + Vite + Motion + React Flow            │
│  Pages: Overview, Investigate, Report, Memory, History         │
└──────────────────────────┬──────────────────────────────────────┘
                           │ HTTPS /api/*
┌──────────────────────────▼──────────────────────────────────────┐
│                      API GATEWAY (FastAPI)                      │
│  Validation • Auth • Rate Limiting • Request/Response Contracts │
│  Routes: /health, /incidents, /incidents/search, /investigate  │
└──────────────────────────┬──────────────────────────────────────┘
                           │
        ┌──────────────────┼──────────────────┐
        ▼                  ▼                  ▼
┌───────────────┐  ┌───────────────┐  ┌───────────────┐
│  APPLICATION  │  │    DOMAIN     │  │INFRASTRUCTURE │
│  (Use Cases)  │  │  (Entities,   │  │  (Adapters)   │
│               │  │  Value Objs,  │  │               │
│Investigation  │  │  Interfaces)  │  │ Hindsight     │
│Service        │  │               │  │ Adapter       │
│               │  │ Incident      │  │               │
│Verification   │  │ Investigation │  │ Groq          │
│Service        │  │ Evidence      │  │ Adapter       │
└───────────────┘  └───────────────┘  └───────────────┘
                           │
                    ┌──────┴──────┐
                    ▼             ▼
            ┌───────────┐  ┌───────────┐
            │ PERSISTENCE│  │  EXTERNAL │
            │  LAYER    │  │  SERVICES │
            │           │  │           │
            │PostgreSQL │  │ Hindsight │
            │(Phase 4)  │  │   API     │
            └───────────┘  │ Groq API  │
                           └───────────┘
```

---

## 4. Data Flow

### 4.1 Incident Investigation Flow

```
1. Engineer submits incident via UI (POST /api/incidents/investigate)
        │
        ▼
2. API Gateway validates request (Pydantic schema)
        │
        ▼
3. InvestigationService.orchestrate()
        │
        ├─► MemoryProvider.search_incidents(query, service, max_tokens)
        │       │
        │       ▼
        │  HindsightAdapter.arecall() → EvidenceRecord[]
        │       │
        │       ▼
        │  Deduplication (exact normalized text)
        │
        ├─► AIProvider.investigate(request, evidence)
        │       │
        │       ▼
        │  GroqAdapter.chat.completions.create()
        │       │
        │       ▼
        │  Structured JSON output (function calling / JSON mode)
        │       │
        │       ▼
        │  Validation: Evidence references checked against retrieved IDs
        │
        ▼
4. Returns InvestigationResult (structured hypotheses, actions, failed fixes)
        │
        ▼
5. UI displays with provenance badges (Evidence vs Hypothesis vs Unverified)
        │
        ▼
6. Human verifies → POST /api/investigations/{id}/verify (Phase 4)
        │
        ▼
7. Verified outcome stored for future retrieval
```

### 4.2 Incident Recording Flow

```
1. Engineer records incident via UI (POST /api/incidents)
        │
        ▼
2. MemoryProvider.retain_incident()
        │
        ▼
3. HindsightAdapter.aretain() with retain_async=false
        │
        ▼
3. Hindsight extracts facts, indexes for recall
        │
        ▼
4. Returns RetainResult with success, items_count, document_id
```

---

## 5. Reliability and Security

### 5.1 External Service Resilience

| Service | Timeout | Retries | Circuit Breaker |
|---------|---------|---------|-----------------|
| Hindsight | 120s | 3 | Planned |
| Groq | 60s | 2 | Planned |

### 5.2 Security Measures

- **Authentication**: JWT with refresh tokens (Phase 4)
- **Authorization**: Role-based access (Phase 4)
- **Rate Limiting**: 60 req/min per IP (configured)
- **Input Validation**: Pydantic schemas on all endpoints
- **Prompt Injection Resistance**: Strict system prompt, evidence-only reasoning
- **Secrets**: Environment variables only (no .env in repo)
- **CORS**: Configured for production origins

### 5.3 Observability

- **Structured Logging**: JSON in production, pretty in dev (structlog)
- **Trace IDs**: Propagated via `x-trace-id` header
- **Latency Tracking**: Per-stage (recall, AI reasoning, total)
- **Token Usage**: Prompt/completion tokens logged per investigation

---

## 6. Architectural Limitations

| Limitation | Mitigation |
|------------|------------|
| No PostgreSQL yet (Phase 4) | History in localStorage; investigation persistence planned |
| No auth yet (Phase 4) | Single-user dev mode; auth designed in interfaces |
| No streaming AI responses | Structured output returned as single response; SSE planned |
| Single Groq model | Provider interface allows multi-model |
| Hindsight single bank | Multi-tenant via separate banks |

---

## 7. Future Enhancements

- **Multi-user support** with PostgreSQL + Auth
- **Background investigation processing** (Celery/Redis)
- **Advanced evidence graph** (React Flow in UI)
- **Additional AI providers** (OpenAI, Anthropic, local LLMs)
- **Alerting integration** (PagerDuty, Opsgenie)
- **Advanced analytics** (MTTR trends, fix effectiveness)