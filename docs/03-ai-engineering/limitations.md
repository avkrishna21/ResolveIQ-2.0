# AI Limitations & Known Issues

## Current Limitations

### 1. Evidence Quality Dependency

**Limitation:** AI reasoning quality is entirely dependent on Hindsight recall quality.

- If Hindsight returns irrelevant evidence, AI will reason from noise
- If Hindsight misses critical evidence, AI cannot hallucinate it (by design)
- No mechanism to "search wider" if initial recall is poor

**Mitigation:** 
- Configurable `max_tokens` for deeper recall
- Service filtering to narrow scope
- Future: Iterative recall with query refinement

### 2. Single-Pass Reasoning

**Limitation:** Investigation is a single Groq call with all evidence at once.

- No multi-step reasoning (e.g., "given hypothesis A, what evidence would confirm?")
- No tool use (can't query logs, metrics, run commands)
- Cannot ask clarifying questions

**Mitigation:**
- Structured output includes "missing information" for human follow-up
- Future: Multi-turn investigation with human-in-the-loop refinement

### 3. Confidence Calibration

**Limitation:** Confidence labels (High/Medium/Low) are model-stated, not measured.

- No correlation between stated confidence and actual accuracy
- Model may be overconfident on familiar patterns, underconfident on novel ones
- Expected Calibration Error (ECE) not yet measured

**Mitigation:**
- Evaluation framework tracks calibration
- Future: Temperature scaling, confidence heads

### 4. Failed Fix Detection

**Limitation:** Failed fix detection uses keyword matching on stored text.

- Misses paraphrased failed fixes
- False positives on "fix" mentions that aren't actually failed attempts
- No semantic understanding of "this didn't work"

**Mitigation:**
- Corroboration against stored memory reduces false positives
- Future: Embedding-based semantic similarity for failed fix detection

### 5. No Temporal Reasoning

**Limitation:** AI doesn't explicitly reason about time/ordering.

- Evidence has timestamps but model doesn't do temporal logic
- "Before/after deploy" reasoning is implicit in evidence text
- No explicit timeline construction

**Mitigation:**
- Evidence includes timestamps in text
- Future: Explicit timeline construction as preprocessing step

### 6. Environment Label Unreliability

**Limitation:** Hindsight-generated environment labels (production/staging) are unverified.

- Original incident data has no environment field
- Hindsight infers from context (often incorrectly)
- AI treats all environment labels as unverified (correctly)

**Mitigation:**
- UI flags all environment labels as "unverified"
- Provenance system distinguishes stored vs inferred

### 7. No Production Feedback Loop (Yet)

**Limitation:** Verified investigations don't yet feed back into memory.

- Human verification recorded but not used to improve future retrieval
- No weight adjustment for verified evidence
- No automatic "this hypothesis was correct" signal

**Mitigation:**
- Phase 4: Verification endpoint stores outcome
- Future: Retrain/reweight based on verified outcomes

### 8. Single Model Dependency

**Limitation:** Only Groq `openai/gpt-oss-120b` supported.

- Vendor lock-in to Groq
- No fallback if Groq unavailable
- No model selection for cost/quality tradeoffs

**Mitigation:**
- Provider interface allows swap
- Future: Multi-model routing, local model support

### 9. Context Window Limits

**Limitation:** `max_tokens` caps evidence context (default 4096).

- Large incidents with many evidence records may exceed budget
- Deduplication helps but may remove relevant nuance
- No automatic summarization of excess evidence

**Mitigation:**
- Configurable up to 16384 tokens
- Deduplication removes exact duplicates
- Future: Evidence summarization for overflow

### 10. No Cross-Language Support

**Limitation:** All prompts and responses in English.

- Incident descriptions must be in English
- Non-English teams cannot use effectively
- Hindsight extraction mission is English-only

**Mitigation:**
- Future: Multi-language prompts, translation layer

---

## Honest Assessment

| Capability | Current State | Production Ready? |
|------------|---------------|-------------------|
| Evidence retrieval | ✅ Working | Yes (with Hindsight) |
| Structured output | ✅ Validated | Yes |
| Evidence citation | ✅ Enforced | Yes |
| Hallucination detection | ✅ Logging | Partial (warns only) |
| Confidence calibration | ❌ Not measured | No |
| Failed fix detection | ⚠️ Keyword-based | Partial |
| Verification loop | ❌ Not implemented | No |
| Multi-model | ❌ Groq only | No |
| Streaming/real-time | ❌ Single-shot | No |

---

## What This Means for Judges

ResolveIQ's AI is **evidence-grounded by design**, not by claim:

1. **Every hypothesis cites evidence IDs** - validated at generation time
2. **Hallucinations are logged** - not hidden, not ignored
3. **Confidence is model-stated** - clearly labeled as such, never inferred
4. **Human verification required** - no autonomous production actions
5. **Limitations documented** - this file exists to be transparent

The system is honest about what it can and cannot do. The architecture makes it straightforward to improve each limitation incrementally.