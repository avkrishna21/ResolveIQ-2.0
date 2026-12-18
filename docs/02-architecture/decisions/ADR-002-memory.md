# ADR-002: Hindsight as Primary Memory Provider

**Status:** Accepted  
**Date:** 2026-12-18  
**Decision Makers:** Principal Architect

## Context

ResolveIQ needs a memory system to store and retrieve historical incidents for AI-assisted investigation. Requirements:

1. Semantic search (natural language queries, not keyword matching)
2. Fact extraction from incident narratives
3. Metadata filtering (service, severity, tags)
4. Deduplication of similar memories
5. Provenance tracking (source incident IDs)
6. Low-latency recall for interactive investigations

## Decision

Use **Hindsight** (via `hindsight-client` SDK) as the primary memory provider.

### Why Hindsight?

| Requirement | Hindsight Support |
|-------------|-------------------|
| Semantic search | ✅ Vector-based recall with `arecall()` |
| Fact extraction | ✅ Mission-driven extraction on `aretain()` |
| Metadata filtering | ✅ Tags + `tags_match` parameter |
| Deduplication | ✅ Built-in + application-level exact-match removal |
| Provenance | ✅ `document_id` maps to incident ID |
| Async SDK | ✅ `aretain()`, `arecall()`, `aclose()` |

### Integration Pattern

```python
# Domain interface (port)
class MemoryProvider(ABC):
    async def search_incidents(self, query, service, max_tokens) -> MemorySearchResult
    async def retain_incident(self, ...) -> RetainResult

# Infrastructure adapter
class HindsightMemoryProvider(MemoryProvider):
    def __init__(self):
        self.client = Hindsight(base_url, api_key, timeout=120s, max_attempts=3)
    
    async def search_incidents(...):
        response = await self.client.arecall(bank_id, query, ...)
        # Deduplicate by normalized text
        return MemorySearchResult(records=[...])
```

### Retention Mission

```python
RETAIN_MISSION = (
    "These are software incident reports from monitored services. "
    "Extract the affected service, symptoms, severity, root cause, "
    "resolution steps, and when it happened. "
    "Do not assume an environment such as production or staging "
    "unless it is explicitly provided."
)
```

This mission drives Hindsight's fact extraction, ensuring consistent structured data.

---

## Alternatives Considered

### 1. PostgreSQL + pgvector
**Pros:** Full control, ACID, single database
**Cons:** Need to build semantic search, fact extraction, deduplication from scratch

### 2. Elasticsearch/OpenSearch
**Pros:** Mature search, filters
**Cons:** No built-in fact extraction; operational complexity

### 3. Custom Vector DB (Pinecone, Weaviate, Qdrant)
**Pros:** Purpose-built for vectors
**Cons:** Another external dependency; no fact extraction; cost

### 4. Hindsight (Chosen)
**Pros:** Purpose-built for incident memory; handles extraction + search + storage; SDK available
**Cons:** External SaaS dependency; vendor lock-in

---

## Consequences

### Positive
- **Out-of-the-box semantic search** tuned for incidents
- **Automatic fact extraction** reduces manual tagging
- **Provenance tracking** via `document_id` and metadata
- **Async SDK** works naturally with FastAPI event loop
- **Deduplication** handled at application level for exact matches

### Trade-offs
- **External dependency**: Hindsight API must be available
- **Cost**: Per-token pricing for recall
- **Vendor lock-in**: Migration would require re-indexing
- **No direct SQL access**: Can't join with internal PostgreSQL (Phase 4)

---

## Future Considerations

- **Multi-bank support**: Separate banks per team/environment
- **Local fallback**: Cache recent recalls in Redis/PostgreSQL
- **Hybrid search**: Combine Hindsight semantic + PostgreSQL keyword
- **Provider interface** allows swap to custom implementation later