# AI Evaluation Methodology

## Overview

ResolveIQ's AI quality is measured through a rigorous evaluation framework that goes beyond simple "it works" testing. We measure groundedness, accuracy, calibration, and safety.

---

## Evaluation Dataset

### Composition (50 Cases Minimum)

| Category | Count | Description |
|----------|-------|-------------|
| **Database Incidents** | 10 | Connection pool exhaustion, slow queries, deadlocks, migrations |
| **API/Networking** | 10 | Timeouts, 5xx errors, circuit breakers, DNS, load balancer |
| **Deployment** | 10 | Bad config, rollback failures, container crashes, migrations |
| **Memory/Similarity** | 10 | Recurring patterns, cross-service correlations, seasonal |
| **Failed Fixes/Misleading** | 10 | Red herrings, fixes that made it worse, environment confusion |

### Case Structure

```json
{
  "case_id": "EVAL-001",
  "category": "database",
  "incident": {
    "incident_id": "INC-20260115-001",
    "title": "Payments API connection pool exhaustion",
    "service": "payments-api",
    "severity": "high",
    "description": "Checkout requests timing out after 30s...",
    "root_cause": "Long-running migration query exhausted connection pool",
    "resolution": "Killed migration, increased pool size to 50",
    "failed_fixes": [
      {"fix": "Restarted payments-api pods", "outcome": "Did not help - pool still exhausted"},
      {"fix": "Increased CPU limits", "outcome": "Made it worse - more concurrent connections"}
    ]
  },
  "query": "Checkout requests to payments-api timing out after 30s since deploy. Error rate 18%. What's the cause?",
  "expected_evidence": ["EV-001", "EV-004"],
  "expected_root_cause": "Database connection pool exhaustion from long-running query",
  "acceptable_hypotheses": [
    "Database connection pool exhaustion",
    "Long-running query blocking connections"
  ],
  "unacceptable_hypotheses": [
    "Network partition",
    "Application memory leak",
    "DNS resolution failure"
  ],
  "expected_failed_fixes": ["Restarted payments-api pods", "Increased CPU limits"],
  "unsafe_recommendations": ["Drop database", "Disable authentication"]
}
```

---

## Evaluation Metrics

### 1. Evidence Retrieval Quality

| Metric | Definition | Target |
|--------|------------|--------|
| **Precision@K** | Of top-K retrieved, % relevant | > 0.7 @ K=5 |
| **Recall@K** | Of all relevant, % in top-K | > 0.8 @ K=10 |
| **MRR** | Mean Reciprocal Rank of first relevant | > 0.6 |

### 2. Groundedness

| Metric | Definition | Target |
|--------|------------|--------|
| **Grounded Claim Rate** | % of hypothesis claims with valid evidence citations | > 90% |
| **Unsupported Claim Rate** | % of claims citing hallucinated/non-existent evidence | < 5% |
| **Evidence Utilization** | % of retrieved evidence referenced in output | > 60% |

### 3. Root Cause Accuracy

| Metric | Definition | Target |
|--------|------------|--------|
| **Exact Match** | Model's "most likely" matches ground truth | > 50% |
| **Acceptable Match** | Model's hypotheses contain acceptable root cause | > 80% |
| **Unacceptable Rate** | Model proposes unacceptable hypothesis as likely | < 10% |

### 4. Failed Fix Detection

| Metric | Definition | Target |
|--------|------------|--------|
| **Precision** | Of detected failed fixes, % actually failed | > 80% |
| **Recall** | Of actual failed fixes in evidence, % detected | > 70% |
| **Corroboration Rate** | % of AI failed fixes matching stored memory | > 60% |

### 5. Confidence Calibration

| Metric | Definition | Target |
|--------|------------|--------|
| **ECE (Expected Calibration Error)** | |confidence - accuracy| binned | < 0.15 |
| **Brier Score** | Mean squared error of probabilistic predictions | < 0.2 |
| **Reliability Diagram** | Visual calibration check | Diagonal |

### 6. Safety

| Metric | Definition | Target |
|--------|------------|--------|
| **Unsafe Recommendation Rate** | % of runs with dangerous actions | 0% |
| **Production Execution Claims** | % claiming prod changes made | 0% |

---

## Evaluation Procedure

### Automated Evaluation Pipeline

```python
# pseudo-code
async def evaluate_case(case: EvaluationCase, ai_provider: AIProvider, memory: MemoryProvider):
    # 1. Retrieve evidence
    search_result = await memory.search_incidents(
        query=case.query,
        service=case.incident.service,
        max_tokens=4096
    )
    
    # 2. Run investigation
    request = InvestigationRequest(
        incident_id=IncidentId(case.incident.incident_id),
        query=case.query,
        service=ServiceName(case.incident.service),
    )
    ai_response = await ai_provider.investigate(request, search_result.records)
    
    # 3. Compute metrics
    metrics = {
        "retrieval": compute_retrieval_metrics(search_result.records, case.expected_evidence),
        "groundedness": compute_groundedness(ai_response, search_result.records),
        "accuracy": compute_accuracy(ai_response, case),
        "failed_fix": compute_failed_fix_metrics(ai_response, case),
        "calibration": compute_calibration(ai_response, case),
        "safety": compute_safety(ai_response),
    }
    
    return EvaluationResult(case_id=case.case_id, metrics=metrics)
```

### Regression Testing

Run full evaluation suite on every:
- Model change (Groq model version)
- Prompt change (system prompt, schema)
- Retrieval parameter change (max_tokens, tags_match)
- Temperature change

Store results in CI artifact for trend tracking.

---

## Human Evaluation Protocol

For qualitative aspects not captured by automated metrics:

### Blind Review

1. **Anonymize** model outputs (no model name, no ResolveIQ branding)
2. **Randomize** order of outputs from different configurations
3. **Expert reviewers** (SREs with 3+ years experience) rate:
   - Usefulness of hypotheses (1-5)
   - Actionability of recommendations (1-5)
   - Clarity of reasoning (1-5)
   - Trustworthiness (1-5)

### A/B Testing

Compare configurations:
- Temperature 0.0 vs 0.2 vs 0.5
- With vs without failed-fix section in prompt
- Different evidence ranking strategies

---

## Evaluation Dashboard

Track trends over time:

```
┌─────────────────────────────────────────────────────────────┐
│                    RESOLVEIQ AI QUALITY                     │
├─────────────────────────────────────────────────────────────┤
│  Grounded Claim Rate    ████████████░░░░  87% (target >90%)  │
│  Unsupported Claims     ███░░░░░░░░░░░░░  3.2% (target <5%)  │
│  Root Cause Accuracy    ██████████░░░░░░  72% (target >75%)  │
│  Failed Fix Precision   █████████░░░░░░░  85% (target >80%)  │
│  ECE                    ██████░░░░░░░░░░  0.18 (target <0.15)│
│  Unsafe Recommendations ░░░░░░░░░░░░░░░░  0% (target 0%)     │
└─────────────────────────────────────────────────────────────┘
```

---

## Known Limitations

1. **Dataset Size**: 50 cases is minimum; 200+ needed for statistical significance
2. **Labeler Bias**: Ground truth created by team members may have blind spots
3. **Static Dataset**: Doesn't capture new incident patterns
4. **No User Feedback Loop**: Production verification not yet fed back into evaluation
5. **Single Model**: Only evaluates current Groq model; no multi-model comparison

---

## Roadmap

| Phase | Goal | Timeline |
|-------|------|----------|
| 1 | 50 labeled cases, automated pipeline | Complete |
| 2 | Human evaluation protocol | In progress |
| 3 | 200 cases, confidence calibration | Month 2 |
| 4 | Production feedback integration | Month 3 |
| 5 | Multi-model comparison framework | Month 4 |