# Test Strategy

## Testing Pyramid

```
                    E2E Tests (Few)
                   /                 \
              Integration Tests      \
             /                         \
        Unit Tests (Many)              \
       (Services, Validation,          \
        Domain Logic, Utils)           \
```

## Coverage Targets

| Test Category | Target | Rationale |
|---------------|--------|-----------|
| **Unit Tests** | 90%+ | Core business logic, pure functions, value objects |
| **Integration Tests** | 85%+ | API endpoints, external adapter behavior |
| **API Tests** | 100% critical endpoints | All public contract endpoints |
| **Frontend Component Tests** | Critical components | Investigation form, EvidenceCard, ReportPage |
| **E2E Tests** | Critical user journeys | Investigate → Report → Verify |
| **AI Evaluation** | 50+ labeled cases | Groundedness, accuracy, calibration |

---

## Backend Testing

### Unit Tests (`app/tests/unit/`)

**What to test:**
- Value object validation (`IncidentId`, `ServiceName`, `Severity`, etc.)
- Domain entity behavior (`Investigation`, `Incident`)
- Evidence deduplication logic
- Confidence label parsing/validation
- Exception hierarchy

**Tools:** `pytest`, `pytest-mock`

**Example:**
```python
def test_incident_id_validation():
    # Valid
    IncidentId("INC-20261218-ABC123")
    # Invalid - no prefix
    with pytest.raises(ValueError, match="must start with 'INC-'"):
        IncidentId("20261218-ABC123")
    # Invalid - too short
    with pytest.raises(ValueError, match="at least 3 characters"):
        IncidentId("AB")
```

### Integration Tests (`app/tests/integration/`)

**What to test:**
- Memory provider with mocked Hindsight client
- AI provider with mocked Groq client
- Investigation service orchestration
- Verification service

**Tools:** `pytest`, `pytest-asyncio`, `unittest.mock.AsyncMock`

**Example:**
```python
async def test_investigation_orchestrates_recall_and_reasoning(
    mock_memory_provider, mock_ai_provider
):
    service = InvestigationService(
        memory_provider=mock_memory_provider,
        ai_provider=mock_ai_provider,
    )
    
    request = InvestigationRequest(
        incident_id=IncidentId("INC-001"),
        query="Why did it fail?",
        service=ServiceName("test-api"),
    )
    
    outcome = await service.investigate(request)
    
    # Verify memory was called
    mock_memory_provider.search_incidents.assert_awaited_once()
    # Verify AI was called with evidence
    mock_ai_provider.investigate.assert_awaited_once()
    # Verify result structure
    assert outcome.result.hypotheses
    assert outcome.result.actions
```

### API Tests (`app/tests/api/`)

**What to test:**
- All endpoint responses (200, 400, 404, 500)
- Request validation (Pydantic)
- Response schema compliance
- Error format consistency

**Tools:** `fastapi.testclient.TestClient`

**Example:**
```python
def test_health_endpoint_returns_correct_structure(test_client):
    response = test_client.get("/api/health")
    assert response.status_code == 200
    data = response.json()
    assert data["service"] == "ResolveIQ"
    assert "dependencies" in data
    assert "memory" in data["dependencies"]
    assert "ai" in data["dependencies"]
```

### Contract Tests

**What to test:**
- OpenAPI schema matches implementation
- Request/response schemas are backwards compatible
- Breaking changes detected

**Tools:** `schemathesis` (planned)

---

## Frontend Testing

### Component Tests (`frontend/src/**/*.test.tsx`)

**What to test:**
- Investigation form validation and submission
- EvidenceCard rendering with provenance badges
- HypothesisCard confidence display
- ReportPage structured vs legacy format handling
- History filtering and search

**Tools:** `vitest`, `@testing-library/react`, `@testing-library/user-event`

**Example:**
```tsx
import { render, screen, fireEvent } from '@testing-library/react';
import { InvestigatePage } from '../pages/InvestigatePage';

test('shows validation error for short query', async () => {
  render(<InvestigatePage />);
  
  fireEvent.change(screen.getByLabelText(/incident id/i), {
    target: { value: 'INC-001' }
  });
  fireEvent.change(screen.getByLabelText(/investigate/i), {
    target: { value: 'Hi' } // Too short
  });
  fireEvent.click(screen.getByText(/run investigation/i));
  
  expect(screen.getByText(/at least 3 characters/i)).toBeInTheDocument();
});
```

### E2E Tests (`frontend/e2e/`)

**What to test:**
- Full investigation flow: Form → Loading → Report
- History navigation: Overview → History → Report
- Memory search: Memory page → Search → Results

**Tools:** `playwright`

**Example:**
```typescript
// e2e/investigation.spec.ts
test('complete investigation flow', async ({ page }) => {
  await page.goto('/investigate');
  
  await page.fill('[name="incidentId"]', 'INC-20261218-TEST');
  await page.fill('[name="query"]', 'Payments API timing out after deploy');
  await page.click('button:has-text("Run investigation")');
  
  // Wait for navigation to report
  await page.waitForURL(/\/investigations\//);
  
  // Verify report elements
  await expect(page.locator('text=Root-cause hypotheses')).toBeVisible();
  await expect(page.locator('text=Ranked recommended actions')).toBeVisible();
  await expect(page.locator('text=Recalled historical evidence')).toBeVisible();
});
```

---

## AI Evaluation Tests (`app/tests/evaluation/`)

**What to test:**
- Grounded claim rate on labeled dataset
- Root cause accuracy
- Failed fix detection
- Confidence calibration (ECE)
- Hallucination detection

**Tools:** Custom evaluation harness, `pytest`

**Example:**
```python
@pytest.mark.parametrize("case", EVALUATION_CASES)
async def test_ai_groundedness(case, ai_provider, memory_provider):
    """Test that AI hypotheses cite valid evidence IDs."""
    evidence = await memory_provider.search_incidents(
        query=case.query, service=case.incident.service
    )
    
    request = InvestigationRequest(
        incident_id=IncidentId(case.incident.incident_id),
        query=case.query,
    )
    response = await ai_provider.investigate(request, evidence.records)
    
    # Every cited evidence ID must exist in retrieved evidence
    valid_ids = {e.id for e in evidence.records}
    for hyp in response.hypotheses:
        cited = extract_evidence_ids(hyp.supporting_evidence or "")
        cited.update(extract_evidence_ids(hyp.refuting_evidence or ""))
        hallucinated = cited - valid_ids
        assert not hallucinated, f"Hallucinated IDs: {hallucinated}"
```

---

## CI/CD Integration

### GitHub Actions Pipeline

```yaml
# .github/workflows/ci.yml
jobs:
  backend:
    steps:
      - name: Run backend tests
        run: pytest app/tests/ -v --cov=app --cov-report=xml
      
      - name: Upload coverage
        uses: codecov/codecov-action@v4

  frontend:
    steps:
      - name: Run frontend tests
        run: npm run test -- --coverage
      
      - name: Run E2E tests
        run: npx playwright test
      
      - name: Upload coverage
        uses: codecov/codecov-action@v4
```

### Quality Gates

| Check | Threshold | Action on Fail |
|-------|-----------|----------------|
| Unit test coverage | 90% | Block merge |
| Integration test coverage | 85% | Block merge |
| API test pass rate | 100% | Block merge |
| TypeScript strict | No errors | Block merge |
| E2E critical paths | All pass | Block merge |
| AI grounded claim rate | > 90% | Warning |
| AI root cause accuracy | > 75% | Warning |

---

## Test Data Management

### Fixtures

- **Backend**: `app/tests/fixtures/` - Sample incidents, evidence, responses
- **Frontend**: `frontend/src/test/fixtures/` - Mock API responses

### Test Doubles

- **Memory Provider**: `AsyncMock` with configurable responses
- **AI Provider**: `AsyncMock` with structured responses
- **Database**: In-memory SQLite for integration tests (Phase 4)

---

## Running Tests Locally

### Backend
```bash
cd backend
python -m pytest app/tests/ -v --cov=app --cov-report=term-missing
```

### Frontend
```bash
cd frontend
npm run test          # Component tests
npm run test:e2e      # E2E tests (requires running servers)
```

### Full Suite
```bash
# From repo root
docker compose -f docker-compose.yml -f docker-compose.test.yml up --abort-on-container-exit
```