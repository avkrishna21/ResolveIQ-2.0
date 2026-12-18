# Product Requirements Document (PRD)

## Product: ResolveIQ
**Version:** 1.0  
**Status:** Active Development  
**Owner:** Engineering Team

---

## 1. Executive Summary

ResolveIQ is an AI-powered incident investigation platform that helps software engineering teams investigate production incidents faster by leveraging their historical incident memory. Unlike generic AI tools, ResolveIQ grounds every hypothesis in retrieved evidence, identifies previously failed fixes, and requires human verification before any production action.

---

## 2. User Personas

| Persona | Role | Primary Needs | Pain Points |
|---------|------|---------------|-------------|
| **On-Call Engineer** | Responds to alerts at 3 AM | Rapid access to similar past incidents; clear next steps | No time to search wikis; tribal knowledge in heads |
| **SRE/Platform Engineer** | Deep investigations | Evidence-grounded hypotheses; failed fix detection | Repeating failed fixes; inconsistent investigation quality |
| **Incident Commander** | Coordinates response | Situational awareness; timeline of investigation | Black-box AI; no verification trail |
| **Engineering Manager** | Process improvement | Investigation quality metrics; MTTR trends | No visibility into investigation effectiveness |

---

## 3. Functional Requirements

### FR-1: Incident Memory Management
| ID | Requirement | Priority |
|----|-------------|----------|
| FR-1.1 | Store incident with title, description, service, severity, status, root cause, resolution, tags | P0 |
| FR-1.2 | Auto-extract facts via Hindsight mission on retain | P0 |
| FR-1.3 | Semantic search by natural language query | P0 |
| FR-1.4 | Filter by service, severity, tags | P1 |
| FR-1.5 | Deduplicate similar memories | P1 |

### FR-2: AI Investigation
| ID | Requirement | Priority |
|----|-------------|----------|
| FR-2.1 | Accept incident ID, query, optional service filter, max tokens | P0 |
| FR-2.2 | Recall relevant evidence from Hindsight | P0 |
| FR-2.3 | Generate structured hypotheses with evidence citations | P0 |
| FR-2.4 | Validate all evidence references against retrieved set | P0 |
| FR-2.5 | Provide ranked recommended actions | P0 |
| FR-2.6 | Identify previously failed fixes from evidence | P0 |
| FR-2.7 | State missing information gaps | P0 |
| FR-2.8 | Assign confidence (High/Medium/Low) per hypothesis | P0 |
| FR-2.9 | Never claim production changes executed | P0 |

### FR-3: Human Verification
| ID | Requirement | Priority |
|----|-------------|----------|
| FR-3.1 | Display verification status (Pending/Verified/Rejected) | P0 |
| FR-3.2 | Record verifier identity and timestamp | P1 |
| FR-3.3 | Verified investigations feed back into memory | P2 |

### FR-4: Investigation History & Reporting
| ID | Requirement | Priority |
|----|-------------|----------|
| FR-4.1 | Local history of all investigations in browser | P0 |
| FR-4.2 | Filter by status, search by text | P0 |
| FR-4.3 | Structured report with hypotheses, actions, evidence, failed fixes | P0 |
| FR-4.4 | Export report as Markdown/PDF | P1 |
| FR-4.5 | Dashboard with stats, trends, service signals | P1 |

### FR-5: Observability
| ID | Requirement | Priority |
|----|-------------|----------|
| FR-5.1 | Health endpoint with dependency status | P0 |
| FR-5.2 | Structured JSON logging with trace IDs | P0 |
| FR-5.3 | Latency tracking per stage (recall, AI, total) | P0 |
| FR-5.4 | Token usage and cost logging | P1 |

---

## 4. Non-Functional Requirements

| Category | Requirement | Target |
|----------|-------------|--------|
| **Performance** | Investigation end-to-end latency | < 30s (p95) |
| **Performance** | Health check latency | < 500ms |
| **Reliability** | Uptime | 99.9% |
| **Reliability** | Graceful degradation when Hindsight/Groq unavailable | Degraded mode |
| **Security** | Rate limiting | 60 req/min/IP |
| **Security** | Input validation on all endpoints | 100% |
| **Security** | No secrets in logs or repo | Enforced |
| **Usability** | Mobile-responsive UI | Breakpoints: 375px, 768px, 1024px |
| **Accessibility** | WCAG 2.1 AA | Semantic HTML, ARIA, contrast |
| **Maintainability** | Test coverage (unit) | > 90% |
| **Maintainability** | TypeScript strict mode | Zero errors |

---

## 5. User Stories

### Epic: Incident Investigation

**As an On-Call Engineer, I want to investigate a new alert so that I can find the root cause quickly.**

| Story | Acceptance Criteria |
|-------|---------------------|
| US-1: Submit investigation | Given an incident description, when I submit, then I get structured hypotheses within 30s |
| US-2: See evidence | When I view the report, then I see all recalled evidence with source incident IDs |
| US-3: Check failed fixes | When I view failed fixes, then I see which fixes didn't work before with corroboration status |
| US-4: Verify investigation | When I confirm the root cause, then the investigation is marked verified |

### Epic: Incident Memory

**As an SRE, I want to record resolved incidents so that future investigations can learn from them.**

| Story | Acceptance Criteria |
|-------|---------------------|
| US-5: Record incident | Given a resolved incident, when I store it, then Hindsight extracts facts and it's searchable |
| US-6: Search memory | When I search with natural language, then I get semantically relevant results |
| US-7: Filter by service | When I filter by service, then only that service's memories appear |

### Epic: Dashboard & Insights

**As an Engineering Manager, I want to see investigation trends so that I can improve our process.**

| Story | Acceptance Criteria |
|-------|---------------------|
| US-8: View stats | When I open dashboard, then I see total investigations, evidence recalled, verification rate |
| US-9: Service signals | When I view service signals, then I see which services have open incidents |
| US-10: Confidence trends | When I view confidence distribution, then I see model calibration over time |

---

## 6. UI/UX Requirements

### Pages
1. **Overview** - Command center with workspace, pipeline, stats, activity
2. **Investigate** - New investigation form with real-time pipeline
3. **Report** - Structured investigation result with verification
4. **Memory** - Search/record incidents (dual tab)
5. **History** - Timeline of all investigations with filters

### Design Principles
- **Provenance First**: Every piece of content labeled (Evidence/Hypothesis/Unverified)
- **No Fake Progress**: Pipeline stages only advance on real backend events
- **Data Honesty**: All numbers from real responses; no mock data
- **Keyboard Friendly**: All actions accessible via keyboard

---

## 7. Technical Constraints

| Constraint | Detail |
|-----------|--------|
| **Hindsight API** | Required for memory; SaaS dependency |
| **Groq API** | Required for AI; rate limited |
| **No Database (v1)** | History in localStorage only |
| **No Auth (v1)** | Single-user; Phase 4 adds auth |
| **Browser Storage** | localStorage (100 entries max) |

---

## 8. Success Metrics

| Metric | Target | Measurement |
|--------|--------|-------------|
| **Investigation Success Rate** | > 90% | % of investigations with evidence found |
| **Grounded Claim Rate** | > 90% | % of AI claims with valid evidence citations |
| **Root Cause Accuracy** | > 75% | On labeled test set |
| **MTTR Reduction** | > 30% | vs baseline (post-launch) |
| **Verification Rate** | > 50% | % of investigations verified by human |
| **User Satisfaction** | > 4/5 | Quarterly survey |

---

## 9. Out of Scope (v1.0)

- Multi-user collaboration
- Real-time streaming investigation updates
- PostgreSQL persistence
- Authentication/Authorization
- Alerting integrations (PagerDuty, etc.)
- Mobile app
- Advanced analytics/ML insights
- Custom model fine-tuning