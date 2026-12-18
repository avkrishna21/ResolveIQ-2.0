# Roadmap

## Vision

Transform ResolveIQ into the industry-standard AI incident investigation platform that engineering teams trust to remember their history, reason from evidence, and continuously improve.

---

## Phase 1: Foundation (Complete) ✅

**Target:** 2026-12-18  
**Status:** Complete

- [x] Modular Monolith backend with Clean Architecture
- [x] Provider interfaces (Memory, AI, Repository)
- [x] Structured AI output with evidence validation
- [x] Groq integration with AsyncGroq, timeouts, retries
- [x] Hindsight integration with deduplication
- [x] FastAPI with dependency injection, structured logging
- [x] React 19 + TypeScript 7 + Vite 8 frontend
- [x] Structured report display with provenance
- [x] Unit tests (19 passing), API integration tests
- [x] CI/CD with GitHub Actions
- [x] Comprehensive documentation (ADRs, API, Architecture, AI Pipeline)

---

## Phase 2: Persistence & Auth (In Progress) 🚧

**Target:** 2027-01-15

### Database Layer
- [ ] PostgreSQL with SQLAlchemy 2.0 + asyncpg
- [ ] Alembic migrations for investigation schema
- [ ] Repository implementations (`SQLAlchemyInvestigationRepository`)
- [ ] Connection pooling (PgBouncer ready)

### Authentication & Authorization
- [ ] JWT access/refresh tokens
- [ ] Role-based access (Admin, Investigator, Viewer)
- [ ] Protected endpoints (verify, list, get)
- [ ] Session management

### Security Hardening
- [ ] Rate limiting middleware (slowapi)
- [ ] CORS configuration for production
- [ ] Input sanitization / prompt injection resistance
- [ ] Security headers (CSP, HSTS, etc.)

### Verification Loop
- [ ] `POST /investigations/{id}/verify` endpoint
- [ ] Verification feeds back to memory (optional)
- [ ] Audit log for verification actions

---

## Phase 3: Advanced AI (Planned) 📋

**Target:** 2027-02-28

### AI Quality Improvements
- [ ] Confidence calibration (measured ECE on labeled set)
- [ ] Multi-model routing (simple→small, complex→large)
- [ ] Few-shot prompt optimization
- [ ] Hallucination detection with UI warnings
- [ ] Evidence ranking by relevance/reliability

### Evaluation Framework
- [ ] Expand to 200+ labeled evaluation cases
- [ ] Automated evaluation in CI
- [ ] Regression detection on model/prompt changes
- [ ] Human evaluation protocol

### Advanced Features
- [ ] Failed-fix semantic matching (embeddings)
- [ ] Cross-incident pattern detection
- [ ] Investigation similarity clustering

---

## Phase 4: Real-Time & Collaboration (Planned) 📋

**Target:** 2027-03-31

### Live Updates
- [ ] Server-Sent Events for investigation progress
- [ ] Real-time pipeline stage updates
- [ ] Collaborative investigation (multiple viewers)

### Evidence Graph
- [ ] React Flow interactive evidence graph
- [ ] Incident ↔ Evidence ↔ Hypothesis visualization
- [ ] Click-through exploration

### Notification & Integration
- [ ] Slack/Teams notifications for new investigations
- [ ] PagerDuty/Opsgenie integration
- [ ] Webhook system for custom integrations

---

## Phase 5: Scale & Enterprise (Planned) 📋

**Target:** 2027-06-30

### Multi-Tenancy
- [ ] Organization/workspace isolation
- [ ] Per-workspace Hindsight banks
- [ ] Shared memory with access control

### Advanced Analytics
- [ ] MTTR trends by service/team
- [ ] Fix effectiveness tracking
- [ ] Knowledge gap identification
- [ ] On-call load balancing insights

### Operational Excellence
- [ ] Kubernetes deployment manifests
- [ ] Helm charts
- [ ] Observability stack (Prometheus, Grafana, Jaeger)
- [ ] Disaster recovery procedures
- [ ] SOC 2 compliance preparation

---

## Success Metrics by Phase

| Phase | Key Metrics |
|-------|-------------|
| **1** | Architecture complete, tests passing, docs complete ✅ |
| **2** | Auth working, investigations persisted, 99.9% uptime |
| **3** | Grounded claim rate > 95%, ECE < 0.1, accuracy > 80% |
| **4** | Real-time working, 5+ integrations, team adoption |
| **5** | 10+ organizations, SOC 2 ready, < 15s p95 latency |

---

## Resource Requirements

| Phase | Engineering | Infrastructure |
|-------|-------------|----------------|
| 1 | 1 backend, 1 frontend, 1 AI | Hindsight, Groq, Docker |
| 2 | +1 DevOps, +1 Security | PostgreSQL, Redis, CDN |
| 3 | +1 ML Engineer | Evaluation compute |
| 4 | +1 Fullstack | WebSocket infrastructure |
| 5 | +2 Platform | K8s cluster, Monitoring |

---

## Risk Mitigation

| Risk | Likelihood | Impact | Mitigation |
|------|------------|--------|------------|
| Hindsight API changes | Medium | High | Provider interface abstraction; local cache fallback |
| Groq model deprecation | Low | Medium | Multi-provider interface; test with alternatives |
| AI hallucination regression | Medium | High | Automated evaluation in CI; hallucination logging |
| Data privacy concerns | Medium | High | On-prem Hindsight option; local model support |
| Team scaling challenges | Medium | Medium | Clear module boundaries; documented architecture |