# Use Cases

## UC-1: Investigate New Production Incident

**Actor:** On-Call Engineer  
**Trigger:** Alert fires for `payments-api` - checkout timeouts spiking  
**Goal:** Identify root cause and next steps within 5 minutes

### Flow

1. **Engineer opens ResolveIQ** → Overview page shows command center
2. **Clicks "New Investigation"** → Investigation form
3. **Fills form:**
   - Incident ID: `INC-20261218-ABC123` (auto-generated)
   - Service: `payments-api`
   - Query: "Checkout requests timing out after 30s since 14:05 deploy. Error rate 18%. Database CPU normal. What's the cause and what should we check first?"
   - Memory depth: Standard (4096 tokens)
4. **Clicks "Run Investigation"**
5. **Pipeline shows progress:**
   - Intake ✓
   - Memory recall → 3 evidence records found
   - Evidence dedup ✓
   - AI reasoning → Structured hypotheses generated
   - Root-cause hypotheses ✓
   - Ranked actions ✓
   - Human verification → Awaiting
6. **Report displays:**
   - **Hypothesis A (High):** "Database connection pool exhaustion" - cites EV-001, EV-004
   - **Hypothesis B (Medium):** "Slow query blocking connections" - cites EV-002
   - **Failed Fix:** "Restarted payments-api pods" (from INC-20260115) - did not help
   - **Actions:** 1) Check active connections, 2) Review pool config, 3) Kill long-running queries
   - **Missing Info:** Current pool size, exact blocking query
7. **Engineer verifies:** Checks DB connections → confirms pool exhaustion → clicks "Verify"
8. **Result:** Investigation marked verified, feeds back to memory

### Success Criteria
- Investigation completes < 30s
- At least one hypothesis has High/Medium confidence
- Failed fixes detected from history
- Human verification recorded

---

## UC-2: Search Historical Incidents

**Actor:** SRE preparing for deployment  
**Trigger:** Planning deploy of `orders-service` v2.3  
**Goal:** Find any past incidents related to this service/deploy pattern

### Flow

1. **Navigate to Memory page** → "Recall" tab
2. **Enter query:** "orders-service deployment issues"
3. **Optional filter:** Service = `orders-service`
4. **Click "Recall"**
5. **Results grouped by incident:**
   - **INC-20260115-001** (2 memories) - Connection pool exhaustion
   - **INC-20260203-007** (1 memory) - Cache invalidation bug
6. **Click incident** → See all facts, metadata, failed fix mentions
7. **Engineer notes:** Previous deploy caused cache issues → adds cache warmup to deploy checklist

### Success Criteria
- Semantic search returns relevant incidents
- Grouped by source incident
- Failed fixes highlighted
- Provenance clear (source incident IDs)

---

## UC-3: Record Resolved Incident

**Actor:** SRE who resolved incident  
**Trigger:** Incident `INC-20261218-ABC123` resolved  
**Goal:** Store for future investigations

### Flow

1. **Navigate to Memory page** → "Record Incident" tab
2. **Fill form:**
   - Incident ID: `INC-20261218-ABC123` (use same ID)
   - Service: `payments-api`
   - Title: "Checkout payments timing out"
   - Severity: High
   - Status: Resolved
   - Description: [full timeline]
   - Root cause: "Database connection pool exhaustion from long-running migration query"
   - Resolution: "Killed migration, increased pool from 20 to 50, added query timeout"
   - Tags: `deploy`, `database`, `timeout`, `migration`
3. **Click "Store Incident"**
4. **Hindsight processes:** Extracts facts, indexes for recall
5. **Confirmation:** Success, 5 facts extracted

### Success Criteria
- Incident stored with full context
- Failed fixes included in resolution
- Searchable immediately after indexing
- Provenance preserved (document_id = incident_id)

---

## UC-4: Review Investigation History

**Actor:** Engineering Manager  
**Trigger:** Weekly ops review  
**Goal:** Understand investigation patterns, verification rates

### Flow

1. **Navigate to History page**
2. **See timeline** grouped by day
3. **Filter:** "Awaiting Verification" → 3 investigations
4. **Click investigation** → Full report
5. **Note:** Two investigations unverified for 48h
6. **Action:** Follow up with engineers to verify

### Success Criteria
- All investigations preserved in localStorage
- Filterable by status
- Verification status prominent
- Cross-browser sync via storage events

---

## UC-5: Dashboard Monitoring

**Actor:** Engineering Manager / Incident Commander  
**Trigger:** Ongoing situational awareness  
**Goal:** Real-time view of investigation health

### Flow

1. **Open Overview page**
2. **Workspace:** Quick investigation entry
3. **Pipeline:** 7-stage visual with real counts
4. **Stats:** Total investigations, evidence recalled, backend verified
5. **Activity Chart:** Daily investigation volume (14 days)
6. **Service Signals:** 
   - `payments-api` 🔴 2 open incidents recalled
   - `orders-service` 🟢 Clear
7. **Confidence Distribution:** High: 45%, Medium: 35%, Low: 20%

### Success Criteria
- All stats from real browser history
- Service signals from recalled evidence metadata
- Confidence from actual model labels

---

## UC-6: Degraded Mode Operation

**Actor:** On-Call Engineer  
**Trigger:** Hindsight API temporarily unavailable  
**Goal:** Still investigate using cached/fallback data

### Flow

1. **Engineer opens Investigate page**
2. **Banner shows:** "Hindsight memory bank not ready"
3. **Engineer submits investigation anyway**
4. **Backend returns 503** with clear error
5. **UI shows error banner** with link to Memory page
6. **Engineer records incident manually** (if Hindsight recovers)
7. **When Hindsight recovers:** Banner clears, full functionality restored

### Success Criteria
- Clear error messaging
- No silent failures
- Graceful degradation
- Automatic recovery

---

## UC-7: Failed Fix Warning

**Actor:** On-Call Engineer investigating `orders-service`  
**Trigger:** Similar symptoms to past incident  
**Goal:** Avoid repeating failed fix

### Flow

1. **Engineer runs investigation** for `orders-service` timeout
2. **AI recalls evidence** including INC-20260301-005
3. **AI detects failed fix:** "Increased CPU limits" from that incident
4. **Report shows:**
   - ⚠️ **Previously Failed Fixes**
   - "Increased CPU limits" (from INC-20260301-005)
   - Outcome: "Made it worse - more concurrent connections exhausted memory"
   - **Corroborated:** ✓ Matches stored memory
5. **Engineer avoids** that fix, tries connection pooling instead

### Success Criteria
- Failed fixes detected from evidence
- Corroboration status shown
- Clear warning in UI
- Source incident traceable

---

## UC-8: Cross-Service Pattern Detection

**Actor:** SRE reviewing multiple incidents  
**Trigger:** Multiple services showing similar symptoms  
**Goal:** Identify systemic issue

### Flow

1. **Engineer searches:** "connection pool exhaustion"
2. **Results show:** 5 incidents across 3 services
   - `payments-api` (2)
   - `orders-service` (1)
   - `inventory-service` (2)
3. **Common pattern:** All after database migration deploys
5. **Action:** Add migration connection pool validation to CI/CD

### Success Criteria
- Cross-service search works
- Patterns visible in grouped results
- Tags enable pattern discovery