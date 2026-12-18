# Changelog

All notable changes to ResolveIQ will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

---

## [1.0.0] - 2026-12-18

### Added - Architecture Transformation
- **Modular Monolith Backend**: Restructured from single `main.py` to Clean Architecture with domain, application, infrastructure layers
- **Dependency Injection**: FastAPI dependency overrides for testable provider wiring
- **Provider Interfaces**: `MemoryProvider`, `AIProvider`, `InvestigationRepository` ports for swappable implementations
- **Structured AI Output**: Groq responses validated against JSON schema with evidence reference checking
- **Exception Hierarchy**: Standardized error codes (`VALIDATION_ERROR`, `HINDSIGHT_ERROR`, `GROQ_ERROR`, etc.)

### Added - AI Engineering
- **Evidence-Grounded Reasoning**: Every hypothesis must cite retrieved evidence IDs
- **Hallucination Detection**: Logs warnings for cited evidence IDs not in retrieved set
- **Confidence Validation**: Only "High"/"Medium"/"Low" accepted; others treated as "Not stated"
- **Failed-Fix Intelligence**: Semantic detection of previously unsuccessful fixes with corroboration against stored memory
- **Structured Investigation Schema**: Hypotheses, actions, failed fixes, missing info, overall confidence

### Added - Frontend Enhancement
- **Structured Report Display**: New report format with hypothesis cards, action tables, failed fix sections
- **Backward Compatibility**: Legacy markdown parsing still supported for old investigations
- **Provenance System**: Visual badges distinguishing Evidence (blue) vs Hypothesis (violet) vs Unverified (amber)
- **TypeScript Strict Mode**: Full type safety across API contracts and components
- **Modern Stack**: React 19, TypeScript 7, Vite 8, Motion

### Added - Testing Infrastructure
- **Backend Unit Tests**: Value objects, evidence processing, AI validation (19 passing)
- **API Integration Tests**: Health endpoints with mocked providers
- **Frontend Type Checking**: `npm run typecheck` passes
- **Frontend Build**: `npm run build` produces optimized production bundle
- **CI/CD Pipeline**: GitHub Actions with test execution, coverage, Docker builds

### Added - Documentation
- **System Architecture Document**: Component diagram, data flows, reliability patterns
- **ADR-001**: Modular Monolith architecture decision
- **ADR-002**: Hindsight as memory provider
- **ADR-003**: Groq as AI provider with structured output
- **AI Reasoning Pipeline**: Prompt construction, validation, mapping
- **Evaluation Methodology**: 50-case dataset, groundedness, accuracy, calibration metrics
- **API Documentation**: OpenAPI-style endpoint specs with examples
- **Deployment Guide**: Docker Compose, Kubernetes planning, troubleshooting
- **Test Strategy**: Pyramid, coverage targets, CI integration

### Changed - Backward Compatibility
- **API Response Format**: New structured format; legacy format still accepted by frontend
- **Health Endpoint**: New dependency structure (`dependencies.memory.ready` vs old `bank_ready`)
- **Investigation History**: Frontend handles both structured and legacy response formats

### Fixed
- **Groq Client**: Now uses `AsyncGroq` with connection pooling, timeouts, retries
- **Hindsight Client**: Proper async SDK usage with deduplication
- **Event Loop Blocking**: Removed sync Groq call from async function
- **Global State**: Replaced `state` dict with dependency injection

---

## [0.1.0] - 2026-12-17 (Pre-Transformation)

### Added - Original Implementation
- FastAPI backend with Hindsight integration
- React frontend with investigation workflow
- Basic incident storage and search
- Groq-powered investigation (free-form markdown)
- LocalStorage history
- Docker deployment

---

## Upcoming - [1.1.0] - Phase 4

### Planned
- PostgreSQL persistence for investigations
- JWT authentication with role-based access
- Rate limiting middleware
- Investigation verification endpoint
- Human feedback loop for AI improvement
- Advanced evidence graph (React Flow)
- Live investigation timeline (SSE)

---

## Upcoming - [1.2.0] - AI Enhancement

### Planned
- Confidence calibration with measured ECE
- Multi-model routing (simple → small model, complex → large)
- Prompt optimization with few-shot examples
- Production feedback integration
- Evaluation dataset expansion to 200+ cases