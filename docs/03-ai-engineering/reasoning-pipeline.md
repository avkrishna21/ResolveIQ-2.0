# AI Reasoning Pipeline

## Overview

The ResolveIQ AI reasoning pipeline transforms an incident investigation request into structured, evidence-grounded hypotheses with actionable recommendations.

```
Incident Request + Retrieved Evidence
         │
         ▼
┌─────────────────────────────────────┐
│        PROMPT CONSTRUCTION          │
│  • System prompt (rules, schema)    │
│  • User prompt (incident + evidence)│
└─────────────────────────────────────┘
         │
         ▼
┌─────────────────────────────────────┐
│         GROQ INFERENCE              │
│  • Model: openai/gpt-oss-120b       │
│  • Temperature: 0.2                 │
│  • JSON mode + schema               │
└─────────────────────────────────────┘
         │
         ▼
┌─────────────────────────────────────┐
│      RESPONSE VALIDATION            │
│  • JSON schema validation           │
│  • Evidence reference check         │
│  • Confidence label validation      │
│  • Hallucination logging            │
└─────────────────────────────────────┘
         │
         ▼
┌─────────────────────────────────────┐
│      DOMAIN OBJECT MAPPING          │
│  • Hypothesis[]                     │
│  • RankedAction[]                   │
│  • FailedFix[]                      │
│  • Overall confidence, etc.         │
└─────────────────────────────────────┘
```

---

## Stage 1: Prompt Construction

### System Prompt (Immutable Rules)

The system prompt encodes the "constitution" of ResolveIQ's AI behavior:

```python
SYSTEM_PROMPT = """You are ResolveIQ, an AI software incident investigation assistant.
Your role is to analyze incidents using ONLY the provided historical evidence from Hindsight memory.

CRITICAL RULES:
1. NEVER invent facts, evidence IDs, historical incidents, or confidence scores.
2. Every hypothesis MUST reference specific evidence IDs from the provided evidence.
3. Only use confidence labels: "High", "Medium", or "Low" (exactly these, no variations).
4. Distinguish historical incidents from the current incident being investigated.
5. Identify previously failed fixes from the evidence.
6. Recommend practical investigation steps in priority order.
7. State what evidence is still missing.
8. Human verification is ALWAYS required - never claim production changes were made.
9. Treat environment labels (production, staging, etc.) in Hindsight memories as UNVERIFIED.
10. Return ONLY valid JSON matching the specified schema."""
```

### User Prompt (Dynamic)

```python
def build_user_prompt(request: InvestigationRequest, evidence: list[EvidenceRecord]) -> str:
    evidence_text = "\n\n".join(
        f"Evidence {i+1} (ID: {e.id}):\n{e.text}"
        for i, e in enumerate(evidence)
    )
    return f"""Investigate this incident using ONLY the evidence below.

Current Incident ID: {request.incident_id.value}
Investigation Question: {request.query}
Service Filter: {request.service.value if request.service else "None (all services)"}

Historical Evidence from Hindsight:
{evidence_text if evidence else "NO EVIDENCE FOUND"}

Return your analysis as JSON matching the schema."""
```

---

## Stage 2: Groq Inference

### Model Configuration

| Parameter | Value | Rationale |
|-----------|-------|-----------|
| Model | `openai/gpt-oss-120b` | Strong reasoning, open weights |
| Temperature | 0.2 | Low = consistent, factual output |
| Max Tokens | 4096 | Sufficient for structured output |
| Response Format | `{"type": "json_object"}` | Enforces valid JSON |
| Timeout | 60s | Prevents hanging |

### JSON Schema Enforcement

Groq's JSON mode ensures output matches the schema, but we also validate programmatically:

```python
RESPONSE_SCHEMA = {
    "type": "object",
    "properties": {
        "hypotheses": {"type": "array", "items": HYPOTHESIS_SCHEMA},
        "actions": {"type": "array", "items": ACTION_SCHEMA},
        "failed_fixes": {"type": "array", "items": FAILED_FIX_SCHEMA},
        "missing_information": {"type": "array", "items": {"type": "string"}},
        "overall_confidence": {"type": ["string", "null"], "enum": ["High", "Medium", "Low"]},
        "most_likely_hypothesis": {"type": ["string", "null"]},
    },
    "required": ["hypotheses", "actions", "failed_fixes", "missing_information", "overall_confidence", "most_likely_hypothesis"],
}
```

---

## Stage 3: Response Validation

### Validation Steps

```python
def validate_and_transform(parsed: dict, evidence: list[EvidenceRecord]) -> AIResponse:
    valid_evidence_ids = {e.id for e in evidence}
    
    # 1. Validate hypotheses
    for h in parsed["hypotheses"]:
        # Check evidence references
        mentioned_ids = extract_evidence_ids(h["supporting_evidence"] + h["refuting_evidence"])
        hallucinated = mentioned_ids - valid_evidence_ids
        if hallucinated:
            logger.warning("hallucinated_evidence", ids=hallucinated)
        
        # Validate confidence label
        conf = h["confidence"]
        if conf not in ("High", "Medium", "Low"):
            logger.warning("invalid_confidence", value=conf)
            h["confidence"] = None  # Will be treated as "Not stated"
    
    # 2. Validate actions
    for a in parsed["actions"]:
        if not a["priority"] or not a["action"]:
            raise ValidationError("Action missing priority or description")
    
    # 3. Overall confidence
    overall = parsed.get("overall_confidence")
    if overall not in ("High", "Medium", "Low", None):
        overall = None
    
    return AIResponse(...)
```

### Evidence Reference Validation

Every evidence ID cited by the model MUST exist in the retrieved evidence set:

```python
def extract_evidence_ids(text: str) -> set[str]:
    """Extract INC-XXX or EV-XXX pattern IDs from text."""
    return set(re.findall(r'\b([A-Z0-9]+-[A-Z0-9]+)\b', text))

# In validation:
for hypothesis in hypotheses:
    supporting_ids = extract_evidence_ids(hypothesis.supporting_evidence)
    refuting_ids = extract_evidence_ids(hypothesis.refuting_evidence)
    all_cited = supporting_ids | refuting_ids
    hallucinated = all_cited - valid_evidence_ids
    
    if hallucinated:
        logger.warning(
            "ai_hallucinated_evidence",
            hypothesis=hypothesis.label,
            hallucinated=list(hallucinated),
            valid=list(valid_evidence_ids),
        )
        # Don't fail - log and continue. The UI shows warnings.
```

---

## Stage 4: Domain Object Mapping

### Mapping to Domain Value Objects

```python
hypotheses = [
    Hypothesis(
        label=h["label"],
        title=h["title"],
        body=h.get("body"),
        supporting_evidence=h.get("supporting_evidence"),
        refuting_evidence=h.get("refuting_evidence"),
        confidence=ConfidenceLevel(h["confidence"]) if h.get("confidence") in ("High", "Medium", "Low") else None,
        confidence_raw=h.get("confidence") if h.get("confidence") not in ("High", "Medium", "Low") else None,
        extra_fields=h.get("extra_fields", {}),
    )
    for h in parsed["hypotheses"]
]

actions = [
    RankedAction(
        priority=a["priority"],
        action=a["action"],
        rationale=a.get("rationale"),
        extra_fields=a.get("extra_fields", {}),
    )
    for a in parsed["actions"]
]

failed_fixes = [
    FailedFix(
        fix_description=f["fix_description"],
        source_incident_id=f.get("source_incident_id"),
        outcome=f.get("outcome"),
    )
    for f in parsed["failed_fixes"]
]
```

---

## Confidence Calibration

### Current Approach: Model-Stated Confidence

The model explicitly states confidence per hypothesis and overall. We do NOT:
- Average confidence scores
- Infer confidence from language patterns
- Assign confidence based on evidence count

### Future: Measured Calibration

| Metric | Target | Method |
|--------|--------|--------|
| **Grounded Claim Rate** | > 90% | % of hypothesis claims with valid evidence citations |
| **Unsupported Claim Rate** | < 5% | % of claims citing hallucinated/non-existent evidence |
| **Root Cause Accuracy** | > 75% | On labeled test set, % where model's "most likely" matches ground truth |
| **Failed Fix Detection Precision** | > 80% | Precision of failed fix identification on labeled set |
| **Confidence Calibration** | ECE < 0.1 | Expected Calibration Error on confidence labels |

---

## Error Handling

| Error Type | Handling |
|------------|----------|
| JSON Parse Error | Return `GroqError("Invalid JSON response")` |
| Schema Validation Error | Log details, attempt partial recovery |
| Evidence Hallucination | Log warning, don't fail (UI shows provenance) |
| Groq Timeout | Return `GroqTimeoutError` (504) |
| Groq Rate Limit | Return `GroqRateLimitError` (429) |
| Groq Auth Error | Return `GroqError` (502) |

---

## Monitoring & Observability

### Key Metrics Logged

```python
logger.info("groq_investigation_complete", 
    incident_id=request.incident_id.value,
    hypotheses_count=len(hypotheses),
    actions_count=len(actions),
    latency_ms=latency_ms,
    prompt_tokens=usage.prompt_tokens,
    completion_tokens=usage.completion_tokens,
    total_tokens=usage.total_tokens,
    hallucinated_count=len(hallucinated_ids),
)
```

### Alerts to Configure

- `latency_ms > 30000` → PagerDuty (investigation timeout)
- `hallucinated_count > 0` → Warning (monitor trend)
- `total_tokens > 10000` → Cost alert
- `error_rate > 5%` → PagerDuty