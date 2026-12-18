# ADR-001: Adopt Modular Monolith Architecture

**Status:** Accepted  
**Date:** 2026-12-18  
**Decision Makers:** Principal Architect

## Context

ResolveIQ currently contains frontend, backend, memory integration, and AI reasoning components in a single repository. The original backend was a single `main.py` file (~214 lines) with all responsibilities mixed together:

- HTTP routing and validation
- Business logic (investigation orchestration)
- External service integration (Hindsight, Groq)
- Configuration management
- Error handling

This creates tight coupling, makes testing difficult, and prevents independent evolution of components.

## Decision

Adopt a **Modular Monolith** architecture with **Clean Architecture** principles and **Domain-Driven Design** concepts.

### Structure

```
backend/app/
├── api/                    # Presentation/Interface layer
│   ├── routes/             # HTTP endpoints
│   ├── dependencies.py     # Dependency injection
│   └── middleware/         # Cross-cutting concerns
├── domain/                 # Core business logic (no external deps)
│   ├── entities/           # Incident, Investigation, MemoryBank
│   ├── value_objects/      # IncidentId, EvidenceRecord, Hypothesis
│   └── interfaces/         # MemoryProvider, AIProvider, Repository
├── application/            # Use cases / orchestration
│   ├── services/           # InvestigationService, VerificationService
│   └── use_cases/          # Specific business operations
├── infrastructure/         # External adapters
│   ├── ai/                 # GroqAIProvider
│   ├── memory/             # HindsightMemoryProvider
│   ├── database/           # SQLAlchemyRepository (Phase 4)
│   └── observability/      # Logging, metrics
├── schemas/                # Pydantic request/response contracts
└── core/                   # Shared kernel
    ├── config.py           # Pydantic Settings
    ├── exceptions.py       # Exception hierarchy
    └── logging.py          # Structured logging
```

### Principles

1. **Dependency Inversion**: Domain defines interfaces; infrastructure implements them
2. **No Circular Dependencies**: Inner layers never import outer layers
3. **Single Responsibility**: Each module has one reason to change
4. **Testability**: All domain logic testable with mocked providers

## Alternatives Considered

### 1. Traditional Layered Architecture
```
Controller → Service → Repository → Database
```
**Pros:** Familiar, simple
**Cons:** Business logic leaks into services; database-centric; hard to test without DB

### 2. Microservices Architecture
```
API Gateway → Investigation Service → Memory Service → AI Service
```
**Pros:** Independent scaling, technology diversity
**Cons:** Distributed system complexity; network latency; operational overhead; overkill for current scale

### 3. Modular Monolith (Chosen)
**Pros:** Clear boundaries without distributed complexity; single deployment; easy refactoring to microservices later; testable
**Cons:** Requires discipline to maintain boundaries; single deployment unit

## Consequences

### Positive
- **Easier Unit Testing**: Domain logic completely isolated from Hindsight/Groq
- **Better Separation**: API routes thin; business logic in application services
- **Provider Swappability**: Add OpenAI provider without touching investigation logic
- **Future Migration Path**: Can extract modules to services if needed
- **Developer Experience**: Clear where to put new code

### Trade-offs
- **Discipline Required**: Team must not bypass interfaces
- **Still Single Deploy**: Cannot scale modules independently
- **Initial Overhead**: More files than single `main.py`

## Validation

This decision will be validated through:
1. Automated tests passing with mocked providers
2. Module dependency checks (no `domain` → `infrastructure` imports)
3. Maintainability reviews (cyclomatic complexity, coupling metrics)
4. Successful provider swap demonstration (Groq → mock OpenAI)