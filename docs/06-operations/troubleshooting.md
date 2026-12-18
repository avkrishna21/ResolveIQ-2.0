# Troubleshooting Guide

## Quick Diagnostic

```bash
# 1. Check all services healthy
curl http://localhost:8000/api/health
curl http://localhost:8080/

# 2. Check backend logs
docker compose logs backend --tail=50

# 3. Check frontend logs
docker compose logs frontend --tail=50
```

---

## Common Issues

### Backend Issues

#### Memory Bank Not Ready
**Symptoms:**
- `/api/health` returns `{"status": "degraded", "dependencies": {"memory": {"ready": false}}}`
- Investigations return 404 "No relevant historical evidence found"

**Causes & Fixes:**
| Cause | Fix |
|-------|-----|
| Invalid Hindsight API key | Verify key in `.env`; test with `curl -H "Authorization: Bearer $KEY" $BASE_URL/v1/banks/$BANK_ID` |
| Bank ID doesn't exist | Create bank in Hindsight dashboard or verify ID |
| Network connectivity | Check firewall/DNS; backend must reach `api.hindsight.ai` |
| Hindsight service down | Check Hindsight status page; retry later |

#### Groq Errors
**Symptoms:**
- Investigation returns 502 "Upstream service failed"
- Error mentions "Groq" or "401 Invalid API Key"

**Causes & Fixes:**
| Cause | Fix |
|-------|-----|
| Invalid Groq API key | Verify key starts with `gsk_`; test at `console.groq.com` |
| Rate limited | Wait; implement exponential backoff |
| Model unavailable | Check Groq status; try different model |
| Timeout | Reduce `max_tokens`; increase timeout |

#### Configuration Errors
**Symptoms:**
- Backend fails to start with `ConfigurationError`
- Missing required environment variables

**Fix:**
```bash
# Check .env exists and has all required values
cat backend/.env

# Required:
HINDSIGHT_API_KEY=...
HINDSIGHT_BASE_URL=https://api.hindsight.ai
HINDSIGHT_BANK_ID=...
GROQ_API_KEY=gsk_...
```

### Frontend Issues

#### Cannot Connect to Backend
**Symptoms:**
- "Backend unreachable" banner
- Investigations fail with network error

**Fixes:**
1. Verify backend is running: `curl http://localhost:8000/api/health`
2. Check Vite proxy config (`vite.config.ts`) matches backend URL
3. In Docker: verify `nginx.conf` proxies `/api/*` to `backend:8000`
4. Check browser dev tools Network tab for failed requests

#### TypeScript Errors
**Symptoms:**
- `npm run typecheck` fails
- Build fails with type errors

**Fixes:**
```bash
# Ensure types are in sync with backend
cd frontend
npm run typecheck

# Common issues:
# - API response types don't match backend schemas
# - Missing imports for new types
# - Strict null checks
```

#### Stale Build
**Symptoms:**
- UI shows old behavior
- New features not appearing

**Fix:**
```bash
cd frontend
rm -rf node_modules dist
npm install
npm run build
```

---

## Docker Issues

### Container Won't Start
```bash
# Check logs
docker compose logs backend
docker compose logs frontend

# Common causes:
# - Port already in use (8000, 8080)
# - Missing .env file
# - Docker build context wrong
```

### Health Check Failing
```bash
# Backend health check command:
python -c "import urllib.request; urllib.request.urlopen('http://127.0.0.1:8000/health', timeout=5)"

# Test manually:
docker compose exec backend python -c "import urllib.request; urllib.request.urlopen('http://127.0.0.1:8000/health', timeout=5)"
```

### Volume/Permission Issues
```bash
# If using bind mounts, check permissions
ls -la backend/.env

# Fix:
chmod 644 backend/.env
```

---

## Investigation Issues

### No Evidence Found (404)
**Symptoms:** Investigation returns 404 "No relevant historical evidence found"

**Fixes:**
1. Check Memory page → Recall tab: search for similar query
2. If no results: record related incidents first
3. Try broader query or remove service filter
4. Verify Hindsight bank has data: check Hindsight dashboard

### Investigation Timeout
**Symptoms:** Request takes > 180s, returns timeout error

**Fixes:**
1. Reduce `max_tokens` (try 2048)
2. Check Groq latency in backend logs
3. Verify Groq API has quota
4. Consider async processing (Phase 4)

### Verification Not Working
**Symptoms:** Verification endpoint returns 404/501

**Cause:** Not implemented yet (Phase 4)
**Workaround:** Track verification manually in investigation notes

---

## Performance Issues

### High Latency
**Diagnosis:**
```bash
# Check backend logs for timing
grep "latency_ms\|duration_ms" backend/logs/*.log

# Check Groq latency specifically
grep "groq_investigation_complete" backend/logs/*.log
```

**Optimization:**
- Reduce `max_tokens` for faster recall
- Enable Hindsight caching (if available)
- Consider connection pooling for Hindsight

### High Memory Usage
**Fixes:**
- Limit Docker memory: `deploy.resources.limits.memory: 1G`
- Reduce `max_tokens` default
- Monitor for memory leaks in long-running processes

---

## Debug Commands

### Backend Debugging
```bash
# Run backend directly with debug
cd backend
python -m uvicorn app.main:app --host 0.0.0.0 --port 8000 --reload --log-level debug

# Test specific endpoint
curl -X POST http://localhost:8000/api/incidents/investigate \
  -H "Content-Type: application/json" \
  -d '{"incident_id":"TEST-001","query":"test query","service":"test-api"}'
```

### Frontend Debugging
```bash
# Run dev server with proxy
cd frontend
npm run dev

# Check browser console for:
# - API request/response
# - TypeScript errors
# - React warnings
```

### Database (Phase 4)
```bash
# Check PostgreSQL connection
docker compose exec db pg_isready -U resolveiq

# Run migrations
docker compose exec backend alembic upgrade head

# Create migration
docker compose exec backend alembic revision --autogenerate -m "description"
```

---

## Log Analysis

### Structured Log Format
```json
{
  "timestamp": "2026-12-18T10:30:00.123Z",
  "level": "info",
  "event": "investigation_completed",
  "incident_id": "INC-001",
  "investigation_id": "uuid",
  "hypotheses_count": 3,
  "ai_latency_ms": 1250,
  "total_tokens": 3340,
  "trace_id": "uuid"
}
```

### Key Log Events
| Event | Meaning |
|-------|---------|
| `application_starting` | Backend boot |
| `memory_provider_initialized` | Hindsight connected |
| `ai_provider_initialized` | Groq connected |
| `investigation_started` | New investigation |
| `investigation_evidence_recalled` | Hindsight recall done |
| `investigation_completed` | Full investigation done |
| `hindsight_bank_unexpected_error` | Hindsight error |
| `groq_health_check_failed` | Groq unavailable |

### Filtering Logs
```bash
# All errors
docker compose logs backend | grep '"level": "error"'

# Specific investigation
docker compose logs backend | grep "INC-001"

# Slow investigations (>10s)
docker compose logs backend | grep -E "duration_ms.*[1-9][0-9]{4,}"
```

---

## Escalation

If issues persist:

1. **Collect:**
   - Backend logs (`docker compose logs backend`)
   - Frontend console errors
   - `.env` configuration (redacted)
   - Steps to reproduce

2. **Check:**
   - Hindsight status page
   - Groq status page
   - GitHub issues for known bugs

3. **Contact:**
   - Create GitHub issue with logs
   - Tag `@resolveiq-team`