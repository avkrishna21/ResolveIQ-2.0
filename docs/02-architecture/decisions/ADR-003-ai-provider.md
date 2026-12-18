# ADR-003: Groq as Primary AI Provider with Structured Output

**Status:** Accepted  
**Date:** 2026-12-18  
**Decision Makers:** Principal Architect

## Context

ResolveIQ needs an LLM for incident reasoning with strict requirements:

1. **Structured Output**: Validated JSON matching domain schema (not free-form text)
2. **Evidence Grounding**: Model must cite specific evidence IDs from retrieval
3. **Confidence Calibration**: Explicit High/Medium/Low labels only
4. **Low Latency**: Interactive investigation (< 30s end-to-end)
5. **Cost-Effective**: High volume of investigation requests
6. **Provider Independence**: Ability to swap without changing business logic

## Decision

Use **Groq** with **`openai/gpt-oss-120b`** model as the primary AI provider, with structured JSON output mode.

### Why Groq?

| Requirement | Groq Support |
|-------------|--------------|
| Structured JSON output | ✅ `response_format={"type": "json_object"}` |
| Function calling | ✅ Native support |
| Low latency | ✅ LPU inference, ~100-500ms |
| Cost | ✅ Competitive pricing |
| Open models | ✅ `gpt-oss-120b`, `llama-3.3-70b` |
| Async SDK | ✅ `AsyncGroq` client |

### Integration Pattern

```python
# Domain interface (port)
class AIProvider(ABC):
    async def investigate(self, request, evidence) -> AIResponse

# Infrastructure adapter
class GroqAIProvider(AIProvider):
    def __init__(self):
        self.client = AsyncGroq(api_key=settings.groq_api_key, timeout=60s)
        self.model = "openai/gpt-oss-120b"
    
    async def investigate(self, request, evidence):
        # System prompt enforces evidence-only reasoning
        # User prompt includes evidence + structured output schema
        response = await self.client.chat.completions.create(
            model=self.model,
            messages=[system, user],
            temperature=0.2,
            response_format={"type": "json_object"},
        )
        # Validate against evidence IDs
        return AIResponse(...)
```

### Structured Output Schema

```json
{
  "hypotheses": [
    {
      "label": "A",
      "title": "Database connection exhaustion",
      "body": "Detailed explanation...",
      "supporting_evidence": "EV-001, EV-004 show connection pool exhaustion",
      "refuting_evidence": "EV-002 shows CPU normal",
      "confidence": "High",
      "extra_fields": {}
    }
  ],
  "actions": [
    {
      "priority": "1",
      "action": "Inspect active database connections",
      "rationale": "Connection pool exhaustion confirmed",
      "extra_fields": {}
    }
  ],
  "failed_fixes": [
    {
      "fix_description": "Restart application service",
      "source_incident_id": "INC-0981",
      "outcome": "Did not resolve - pool exhaustion persisted"
    }
  ],
  "missing_information": ["Exact query causing exhaustion"],
  "overall_confidence": "High",
  "most_likely_hypothesis": "A"
}
```

### Validation Pipeline

1. **Schema Validation**: JSON must match Pydantic schema
2. **Evidence Reference Check**: Every cited ID must exist in retrieved evidence
3. **Confidence Label Check**: Only "High"/"Medium"/"Low" accepted
4. **Hallucination Detection**: Log warnings for invalid references (don't fail)

---

## Alternatives Considered

### 1. OpenAI GPT-4o
**Pros:** High quality, function calling, structured output
**Cons:** Higher latency (~2-5s), higher cost, rate limits

### 2. Anthropic Claude 3.5 Sonnet
**Pros:** Excellent reasoning, structured output
**Cons:** Higher latency, higher cost, no native JSON mode (requires prompting)

### 3. Local LLMs (Ollama, vLLM)
**Pros:** Data privacy, no API costs, full control
**Cons:** Hardware requirements, model quality variance, operational burden

### 4. Groq (Chosen)
**Pros:** Low latency, low cost, open models, structured output, async SDK
**Cons:** External API dependency, model selection limited to Groq's offerings

---

## Consequences

### Positive
- **Sub-second inference** enables interactive investigations
- **Structured output** eliminates fragile markdown parsing
- **Cost-effective** for high-volume usage
- **Provider interface** allows future swap to OpenAI/Anthropic/local

### Trade-offs
- **Model locked to Groq's catalog** (but `gpt-oss-120b` is strong)
- **External dependency** requires API key and connectivity
- **Temperature 0.2** for consistency (less creative, more factual)

---

## Future Considerations

- **Multi-model routing**: Route simple queries to smaller models
- **Confidence calibration**: Measure actual accuracy vs claimed confidence
- **Prompt optimization**: Few-shot examples for better structured output
- **Local fallback**: Cache common investigation patterns
- **Model evaluation**: Regular benchmarking against labeled dataset