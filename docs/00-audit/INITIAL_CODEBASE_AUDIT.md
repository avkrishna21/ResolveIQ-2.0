# ResolveIQ – Initial Codebase Audit

**Date:** 2026-12-18  
**Auditor:** Principal Software Architect  
**Scope:** Complete repository inspection – frontend, backend, CI/CD, Docker, documentation  
**Objective:** Establish baseline before Phase 1 architecture transformation

---

## 1. Repository Overview

```
ResolveIQ/
├── backend/                    # FastAPI application
│   ├── main.py                 # Single-file API (all routes, Groq logic, lifespan)
│   ├── config.py               # Settings validation (.env loading)
│   ├── memory.py               # Hindsight wrapper (retain/recall/dedup)
│   ├── requirements.txt        # 7 dependencies
│   ├── Dockerfile              # python:3.12-slim
│   └── TEST_RESULTS.md         # Integration test log
├── frontend/                   # React 19 + TypeScript + Vite
│   ├── src/
│   │   ├── api/                # client.ts, types.ts (mirrors backend Pydantic)
│   │   ├── components/
│   │   │   ├── ui/             # 10 generic UI primitives
│   │   │   ├── domain/         # 14 incident-specific components
│   │   │   └── layout/         # AppShell, PageHeader
│   │   ├── hooks/              # useHealth (polls /health)
│   │   ├── lib/                # history, report, stats, format, workflow, memory
│   │   └── pages/              # Overview, Investigate, Report, Memory, History
│   ├── package.json            # React 19, TypeScript 7, Vite 8
│   ├── Dockerfile              # Multi-stage (node:22-alpine → nginx:alpine)
│   └── nginx.conf              # Proxies /api/ to backend
├── docker-compose.yml          # 2 services (backend + frontend)
└── .github/workflows/ci.yml    # TypeScript check, build, Docker builds
```

**Tech Stack Verified:**
- ✅ React 19.3.1 + TypeScript 7.0.2 + Vite 8.4.4
- ✅ FastAPI + Python 3.12
- ✅ Groq SDK (`openai/gpt-oss-120b` model)
- ✅ Hindsight Client 1.3.2 (`hindsight-client`)
- ✅ Docker + Docker Compose
- ❌ PostgreSQL – not present
- ❌ Authentication/Authorization – not present
- ❌ Redis/Celery – not present

---

## 2. Existing Architecture Analysis

### 2.1 Backend (`backend/main.py` – 214 lines, single file)

**Current structure:** Monolithic FastAPI app with all logic in one file.

| Aspect | Current State | Issues |
|--------|---------------|--------|
| **Routes** | 4 endpoints: `/health`, `POST /incidents`, `POST /incidents/search`, `POST /incidents/investigate` | No route separation, no API versioning |
| **Groq Integration** | Direct `Groq` client instantiated per-request in `investigate_incident()` | No async, no connection pooling, no retry logic, no timeout config |
| **Hindsight Integration** | `IncidentMemory` class in `memory.py` | Good separation but synchronous patterns, no circuit breaker |
| **Request/Response** | Pydantic models inline in `main.py` | No separate schemas module, no OpenAPI examples |
| **Error Handling** | Ad-hoc `HTTPException` with custom `_describe_error()` | No standardized error format, no exception hierarchy |
| **Configuration** | `config.py` with `Settings` dataclass | Good validation but no typed config hierarchy |
| **Lifecycle** | `lifespan` context manager with global `state` dict | Global mutable state, no dependency injection |
| **Logging** | None (only error strings) | No structured logging, no trace IDs |

**Critical Issues:**
1. **Groq client created per request** (line 154) – no connection reuse, adds latency
2. **Synchronous Groq call** (line 193) – blocks event loop despite `async def`
3. **No request validation middleware** – validation only at Pydantic model level
4. **No rate limiting** – completely exposed to abuse
5. **No CORS middleware** – frontend proxies via Vite/nginx workaround
6. **Single `state` dict** – not testable, no DI container

### 2.2 Backend – Hindsight Wrapper (`backend/memory.py`)

**Strengths:**
- Uses SDK async methods (`acreate_bank`, `aretain`, `arecall`)
- Deduplication logic (lines 107-128) – removes normalized duplicates
- Clean metadata/tag handling
- Proper timeout configuration (120s)

**Issues:**
- No interface/abstraction – tightly coupled to `hindsight_client.Hindsight`
- No retry/timeout policy per-operation
- Deduplication is basic (exact normalized text only)
- No circuit breaker for Hindsight failures
- `retain_async=False` – blocks until Hindsight processes (can be slow)

### 2.3 Frontend Architecture

**Strengths:**
- Excellent data honesty – every number from real backend response
- LocalStorage history with `useSyncExternalStore` (reactive, cross-tab sync)
- Route-level code splitting with `lazy()`
- Comprehensive report parsing (`lib/report.ts` – 500+ lines)
- Strong TypeScript types mirroring backend Pydantic models
- Provenance system (evidence vs hypothesis vs unverified)

**Component Structure:**
```
UI Primitives (10): Button, Card, Badge, Banner/ErrorBanner, Field, EmptyState, Skeleton, StatTile, Markdown, CopyButton
Domain Components (14): EvidenceCard, ConfidenceMeter, VerificationBadge, Provenance, RankedList, SeverityBadge, HypothesisCard, Pipeline, ConnectionMatrix, ActivityChart, BackendStatus, EnvText, ConfidenceChip, ActionTable
Layout (2): AppShell, PageHeader
Pages (5): Overview, Investigate, Report, Memory, History
```

**Frontend Libraries (6):**
- `history.ts` – localStorage store with UUID entries
- `report.ts` – markdown parser for Groq output (structured extraction)
- `stats.ts` – dashboard aggregations from history
- `workflow.ts` – 7-stage pipeline definitions + status mapping
- `memory.ts` – Hindsight record presentation helpers
- `format.ts` – date/duration/ID formatting

---

## 3. Implemented Features (Verified)

| Feature | Status | Location |
|---------|--------|----------|
| Incident CRUD (store in Hindsight) | ✅ Complete | `POST /incidents` + `MemoryPage` Record tab |
| Semantic incident search (Hindsight recall) | ✅ Complete | `POST /incidents/search` + `MemoryPage` Search tab |
| AI investigation (Groq + Hindsight evidence) | ✅ Complete | `POST /incidents/investigate` + `InvestigatePage` |
| Investigation history (localStorage) | ✅ Complete | `lib/history.ts` + `HistoryPage` |
| Dashboard with stats/activity | ✅ Complete | `OverviewPage` + `lib/stats.ts` |
| Evidence display with provenance | ✅ Complete | `EvidenceCard`, `Provenance` |
| Hypothesis parsing & display | ✅ Complete | `lib/report.ts` + `HypothesisCard` |
| Confidence labeling (High/Medium/Low) | ✅ Complete | `ConfidenceMeter`, `ConfidenceChip` |
| Failed-fix detection (keyword-based) | ✅ Complete | `lib/memory.ts:mentionsFailedFix()` |
| Verification tracking (backend-verified) | ✅ Complete | `production_resolution_verified` flag |
| 7-stage workflow visualization | ✅ Complete | `Pipeline`, `lib/workflow.ts` |
| Docker deployment (backend + frontend) | ✅ Complete | `docker-compose.yml` |
| CI pipeline (typecheck, build, Docker) | ✅ Complete | `.github/workflows/ci.yml` |

---

## 4. Missing Features (Gap Analysis)

### 4.1 Architecture & Engineering

| Missing | Priority | Effort | Notes |
|---------|----------|--------|-------|
| Modular backend structure (routes, services, domain, infra) | **Critical** | 2-3 days | Current `main.py` is 214 lines – untestable |
| Dependency injection container | **Critical** | 1 day | Global `state` dict prevents unit testing |
| Interface abstractions for AI/Memory providers | **High** | 1 day | Needed for testability + provider swap |
| Async Groq client with connection pooling | **High** | 0.5 day | Currently sync call in async function |
| Request/response schemas module | **High** | 0.5 day | Pydantic models scattered in `main.py` |
| Standardized exception hierarchy | **High** | 0.5 day | Ad-hoc `HTTPException` everywhere |
| Structured logging with trace IDs | **High** | 0.5 day | Zero logging currently |
| Health check with dependency status | **Medium** | 0.5 day | `/health` exists but basic |
| API versioning | **Medium** | 0.5 day | No version prefix |
| OpenAPI examples & documentation | **Medium** | 1 day | Auto-generated only |

### 4.2 AI Implementation

| Missing | Priority | Effort | Notes |
|---------|----------|--------|-------|
| Structured Pydantic output from Groq | **Critical** | 1 day | Currently free-form markdown parsing |
| Evidence reference validation | **Critical** | 1 day | Model can hallucinate evidence IDs |
| Confidence calibration (measured, not claimed) | **High** | 2 days | Requires evaluation dataset |
| Failed-fix intelligence (beyond keywords) | **High** | 1 day | Semantic matching needed |
| Human feedback loop (record verification) | **High** | 1 day | Backend has flag but no endpoint to set it |
| Retrieval evaluation (Precision@K, Recall@K) | **High** | 2 days | No evaluation framework |
| Prompt injection resistance | **Medium** | 1 day | No input sanitization |
| Token usage tracking & cost monitoring | **Medium** | 0.5 day | No observability |

### 4.3 Testing

| Missing | Priority | Effort | Notes |
|---------|----------|--------|-------|
| Unit tests (backend) | **Critical** | 2 days | Zero tests exist |
| Integration tests (API + Hindsight + Groq) | **Critical** | 2 days | Only manual `TEST_RESULTS.md` |
| Frontend component tests (Vitest + RTL) | **High** | 2 days | Zero tests exist |
| E2E tests (Playwright/Cypress) | **High** | 2 days | No E2E framework |
| AI evaluation dataset (50 labelled cases) | **Critical** | 3 days | Required for competition |
| Contract tests (API schema) | **Medium** | 1 day | No schema validation |
| Performance/load tests | **Medium** | 1 day | No benchmarks |
| Security tests (injection, auth bypass) | **Medium** | 1 day | No auth to test yet |

### 4.4 Persistence & Security

| Missing | Priority | Effort | Notes |
|---------|----------|--------|-------|
| PostgreSQL for investigation records | **High** | 2 days | Currently localStorage only (browser) |
| Authentication (JWT/sessions) | **High** | 2 days | None – anyone can access |
| Authorization (RBAC) | **Medium** | 1 day | No roles |
| Rate limiting | **High** | 0.5 day | Completely open |
| Input validation/sanitization | **High** | 0.5 day | Only Pydantic models |
| Secret management | **Medium** | 0.5 day | `.env` file only |
| Audit logging | **Medium** | 1 day | None |
| CORS configuration | **Medium** | 0.5 day | Dev proxy workaround only |

### 4.5 UI/UX & Demo

| Missing | Priority | Effort | Notes |
|---------|----------|--------|-------|
| Interactive evidence graph (React Flow) | **High** | 2 days | Spec calls for this as #1 animation |
| Live investigation timeline (SSE) | **High** | 1.5 days | Currently no streaming |
| AI observability dashboard | **High** | 1 day | Latency, tokens, evidence count |
| Root cause explorer (click hypothesis → evidence) | **High** | 1.5 days | Partial in `HypothesisCard` |
| Report export (PDF/Markdown) | **Medium** | 1 day | Copy button only |
| Dark mode | **Medium** | 0.5 day | CSS vars exist but no toggle |
| Mobile responsiveness | **Medium** | 1 day | Desktop-first, some mobile gaps |
| Accessibility audit | **Medium** | 1 day | ARIA present but incomplete |

### 4.6 Documentation

| Missing | Priority | Effort | Notes |
|---------|----------|--------|-------|
| SRS / Product Requirements | **High** | 1 day | Only README exists |
| Architecture Decision Records (ADRs) | **High** | 1 day | None |
| API contracts (OpenAPI + examples) | **High** | 1 day | Auto-generated only |
| AI engineering docs (retrieval, reasoning, eval) | **High** | 2 days | None |
| Deployment & operations guide | **Medium** | 1 day | Docker only |
| Troubleshooting guide | **Medium** | 0.5 day | None |
| Changelog | **Low** | 0.5 day | None |

---

## 5. Bugs & Technical Debt

### 5.1 Backend Bugs

| Bug | Severity | Location | Description |
|-----|----------|----------|-------------|
| Groq client per-request | High | `main.py:154` | New `Groq()` each call – no connection reuse, adds ~200ms latency |
| Sync Groq call in async fn | High | `main.py:193` | `client.chat.completions.create()` blocks event loop |
| No timeout on Groq call | High | `main.py:193` | Can hang indefinitely |
| No retry on Hindsight/Groq | Medium | `memory.py`, `main.py` | Transient failures cause 502 immediately |
| Global `state` dict | Medium | `main.py:29` | Not thread-safe, not testable |
| `retain_async=False` | Low | `memory.py:80` | Blocks until Hindsight indexes (can be 10-30s) |
| No request ID propagation | Low | Throughout | Can't trace request across services |

### 5.2 Frontend Bugs

| Bug | Severity | Location | Description |
|-----|----------|----------|-------------|
| No streaming for long investigations | Medium | `InvestigatePage` | 180s timeout, no progress updates |
| Report parsing is fragile | Medium | `lib/report.ts` | Regex-based markdown parsing |
| localStorage only (no backend persistence) | High | `lib/history.ts` | History lost on browser clear/different device |
| No WebSocket/SSE for real-time updates | Medium | Throughout | Pipeline stages fake "active" together |
| Memory leak risk in `useHealth` poller | Low | `hooks/useHealth.ts` | Interval not cleaned on unmount in StrictMode |

### 5.3 CI/CD Gaps

| Gap | Severity | Description |
|-----|----------|-------------|
| No test execution in CI | Critical | CI only typechecks and builds |
| No coverage reporting | High | No `pytest-cov` or `vitest --coverage` |
| No security scanning | Medium | No `bandit`, `safety`, `npm audit` |
| No dependency update automation | Low | No Dependabot/Renovate |

---

## 6. Security Risks

| Risk | Severity | Details |
|------|----------|---------|
| **No authentication** | **Critical** | Anyone with network access can store/recall incidents, run investigations |
| **No authorization** | **Critical** | No role separation – all users can delete history, record incidents |
| **No rate limiting** | **High** | DoS via `/incidents/investigate` (180s timeout, Groq cost) |
| **No input sanitization** | **High** | Prompt injection possible via incident description/query |
| **Secrets in `.env`** | **Medium** | No secret manager, `.env` committed risk |
| **No CORS policy** | **Medium** | Dev proxy bypasses browser CORS; production nginx passes through |
| **No request size limits** | **Low** | Large payloads could OOM |
| **No audit trail** | **Low** | No log of who did what |

---

## 7. Performance Problems

| Problem | Impact | Location |
|---------|--------|----------|
| Groq client per-request | +200-500ms latency | `main.py:154` |
| Sync Groq call blocks event loop | Concurrency limit | `main.py:193` |
| `retain_async=False` blocks retain | +10-30s per incident | `memory.py:80` |
| No connection pooling for Hindsight | Latency under load | `memory.py:34` |
| Frontend polls `/health` every 10s | Unnecessary load | `hooks/useHealth.ts` |
| No caching of Hindsight recalls | Repeated identical queries | `memory.py:91` |
| Large `localStorage` history | Browser storage pressure | `lib/history.ts` (100 entries) |

---

## 8. Test Status

| Test Type | Status | Coverage | Notes |
|-----------|--------|----------|-------|
| Unit (backend) | ❌ None | 0% | No `tests/` directory |
| Unit (frontend) | ❌ None | 0% | No Vitest config |
| Integration | ❌ None | 0% | Manual `TEST_RESULTS.md` only |
| API contract | ❌ None | 0% | No schema validation |
| E2E | ❌ None | 0% | No Playwright/Cypress |
| AI evaluation | ❌ None | 0% | No dataset, no framework |
| Security | ❌ None | 0% | No scanning |
| Performance | ❌ None | 0% | No benchmarks |

---

## 9. Documentation Gaps

| Document | Status | Required For |
|----------|--------|--------------|
| SRS / Product Requirements | ❌ Missing | Competition submission, team alignment |
| Architecture Decision Records | ❌ Missing | Engineering credibility, future maintenance |
| System Architecture Document | ❌ Missing | Judges, onboarding |
| API Contracts (OpenAPI + examples) | ⚠️ Auto-only | Integration, testing |
| AI Engineering Design | ❌ Missing | **Critical for hackathon differentiation** |
| Retrieval & Reasoning Pipeline | ❌ Missing | Technical deep-dive |
| Evaluation Methodology | ❌ Missing | Proof of AI quality |
| Deployment Guide | ⚠️ Docker only | Production readiness |
| Operations/Monitoring Guide | ❌ Missing | Reliability |
| Troubleshooting Guide | ❌ Missing | Support |
| Changelog | ❌ Missing | Release tracking |

---

## 10. Prioritized Recommendations

### Phase 1: Architecture Foundation (Days 1-2) – **BLOCKER for everything else**
1. **Restructure backend** into modular monolith: `api/routes/`, `application/`, `domain/`, `infrastructure/`
2. **Introduce dependency injection** – replace global `state` dict
3. **Create provider interfaces** – `AIProvider`, `MemoryProvider` protocols
4. **Async Groq client** with connection pooling, timeouts, retries
5. **Structured Pydantic schemas** in `schemas/` module
6. **Standardized exception hierarchy** with error codes

### Phase 2: AI Engineering (Days 2-3) – **DIFFERENTIATOR for competition**
7. **Structured output** – Pydantic response models for Groq (function calling / JSON mode)
8. **Evidence reference validation** – every hypothesis cites real evidence IDs
9. **Failed-fix semantic detection** – embeddings-based, not keyword
10. **Human verification endpoint** – `POST /investigations/{id}/verify`
11. **Create AI evaluation dataset** – 50 labelled incidents minimum
12. **Evaluation framework** – Precision@K, grounded claim rate, unsupported claim rate

### Phase 3: Testing & CI/CD (Days 3-4) – **REQUIRED for 9+ score**
13. **Backend unit tests** – `pytest` with DI for mocking providers
14. **API integration tests** – `TestClient` with test doubles
15. **Frontend component tests** – Vitest + React Testing Library
16. **E2E critical paths** – Playwright: investigate → report → verify
17. **GitHub Actions** – lint, typecheck, test, coverage, Docker build
18. **Security scanning** – bandit, safety, npm audit in CI

### Phase 4: Persistence & Security (Day 4)
19. **PostgreSQL integration** – SQLAlchemy + Alembic for investigation records
20. **Authentication** – JWT with refresh tokens
21. **Rate limiting** – slowapi or similar
22. **Input sanitization** – prompt injection resistance
23. **Structured logging** – structlog + trace IDs
24. **CORS configuration** – proper production policy

### Phase 5: Advanced UI (Days 5-6) – **DEMO IMPACT**
25. **Interactive evidence graph** – React Flow (incidents ↔ evidence ↔ hypotheses)
26. **Live investigation timeline** – Server-Sent Events for stage streaming
27. **AI observability dashboard** – latency, tokens, evidence count, cost
28. **Root cause explorer** – click hypothesis → supporting/refuting evidence
29. **Report export** – PDF + Markdown download
30. **Dark mode + accessibility** – WCAG AA

### Phase 6: Documentation (Day 6-7) – **JUDGE PACKET**
31. **SRS + Architecture Document + ADRs** (3 ADRs minimum)
32. **API documentation** with examples
33. **AI engineering docs** – retrieval, reasoning, evaluation, limitations
34. **Test reports** – coverage, AI evaluation results
35. **Operations guide** – deployment, monitoring, troubleshooting
36. **Demo script + Q&A prep** – 5 min demo, 3 anticipated questions

---

## 11. Files Requiring Immediate Attention

| File | Issue | Action |
|------|-------|--------|
| `backend/main.py` | 214-line monolith, sync Groq, global state | **Split immediately** – Phase 1 |
| `backend/memory.py` | No interface, no retries | Extract interface, add resilience |
| `backend/config.py` | Good but needs DI integration | Keep, adapt for new structure |
| `frontend/src/api/client.ts` | Good – keep as-is | Align types with new schemas |
| `frontend/src/lib/report.ts` | Fragile regex parsing | Replace with structured output parsing |
| `frontend/src/hooks/useHealth.ts` | Polling, no SSE | Add SSE support for live updates |
| `.github/workflows/ci.yml` | No tests | Add test stages |
| `docker-compose.yml` | No PostgreSQL, no healthcheck detail | Add db, improve healthchecks |

---

## 12. Verdict

**Current State: ~5.5/10** – Strong frontend, functional backend, but:
- No tests (automated)
- No structured AI output/validation
- No persistence beyond browser localStorage
- No authentication/security
- Monolithic backend not testable
- Documentation minimal

**Target: 9.3/10** achievable in 7 days with disciplined execution of the phased plan above. The frontend is already competition-quality; the backend and AI engineering need the most work. The differentiation will come from **evidence-grounded AI with measurable evaluation** – not just a chat wrapper.

---

**Next Step:** Begin Phase 1 backend restructuring. Create new folder structure, extract interfaces, implement dependency injection, then migrate routes one by one while maintaining backward compatibility.