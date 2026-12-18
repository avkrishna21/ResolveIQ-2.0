# Deployment Guide

## Overview

ResolveIQ deploys as two Docker containers orchestrated by Docker Compose:

- **Backend**: FastAPI (Python 3.12) on port 8000
- **Frontend**: Nginx serving React build on port 8080 (proxies `/api/*` to backend)

## Prerequisites

- Docker 24+ and Docker Compose 2+
- Hindsight API account with API key and bank ID
- Groq API account with API key
- (Phase 4) PostgreSQL 15+ for investigation persistence

## Quick Start (Development)

```bash
# 1. Clone and configure
git clone https://github.com/yourorg/ResolveIQ
cd ResolveIQ

# 2. Configure backend
cp backend/.env.example backend/.env
# Edit backend/.env with your Hindsight and Groq credentials

# 3. Start services
docker compose up --build

# 4. Access
# Frontend: http://localhost:8080
# Backend API: http://localhost:8000
# API Docs: http://localhost:8000/docs
```

## Configuration

### Backend Environment Variables (`backend/.env`)

```bash
# Hindsight (REQUIRED)
HINDSIGHT_API_KEY=your_hindsight_api_key
HINDSIGHT_BASE_URL=https://api.hindsight.ai
HINDSIGHT_BANK_ID=your_bank_id

# Groq (REQUIRED for AI investigations)
GROQ_API_KEY=gsk_your_groq_api_key
GROQ_MODEL=openai/gpt-oss-120b
GROQ_TEMPERATURE=0.2
GROQ_TIMEOUT=60.0
GROQ_MAX_RETRIES=2

# Application
APP_NAME=ResolveIQ
APP_ENV=production
LOG_LEVEL=INFO
CORS_ORIGINS=https://yourdomain.com

# Phase 4: Database
# DATABASE_URL=postgresql+asyncpg://user:pass@db:5432/resolveiq

# Phase 4: Auth
# JWT_SECRET_KEY=your-secret-key
# JWT_ALGORITHM=HS256
# JWT_ACCESS_TOKEN_EXPIRE_MINUTES=30
```

### Frontend Build-time Configuration

The frontend builds with Vite. API base is proxied via Nginx in production, Vite proxy in dev.

To point at a different backend at build time:
```bash
RESOLVEIQ_BACKEND_URL=https://api.yourdomain.com npm run build
```

## Production Deployment

### Docker Compose (Single Host)

```yaml
# docker-compose.prod.yml
services:
  backend:
    build: ./backend
    env_file: ./backend/.env
    restart: unless-stopped
    healthcheck:
      test: ["CMD", "python", "-c", "import urllib.request; urllib.request.urlopen('http://127.0.0.1:8000/health', timeout=5)"]
      interval: 15s
      timeout: 5s
      retries: 5
      start_period: 30s
    deploy:
      resources:
        limits:
          memory: 1G
        reservations:
          memory: 512M

  frontend:
    build: ./frontend
    ports:
      - "80:80"
    depends_on:
      backend:
        condition: service_healthy
    restart: unless-stopped
    deploy:
      resources:
        limits:
          memory: 256M
        reservations:
          memory: 128M

  # Phase 4: PostgreSQL
  # db:
  #   image: postgres:15
  #   environment:
  #     POSTGRES_DB: resolveiq
  #     POSTGRES_USER: resolveiq
  #     POSTGRES_PASSWORD: ${DB_PASSWORD}
  #   volumes:
  #     - postgres_data:/var/lib/postgresql/data
  #   restart: unless-stopped

# volumes:
#   postgres_data:
```

Deploy:
```bash
docker compose -f docker-compose.yml -f docker-compose.prod.yml up -d --build
```

### Kubernetes (Planned)

See `k8s/` directory for manifests (Phase 4).

Key components:
- `Deployment` for backend (3 replicas, HPA)
- `Deployment` for frontend (2 replicas)
- `Service` for internal backend access
- `Ingress` for frontend with TLS
- `Secret` for API keys
- `ConfigMap` for non-sensitive config
- `HorizontalPodAutoscaler` based on CPU/memory

## Health Checks

| Endpoint | Purpose | Expected |
|----------|---------|----------|
| `GET /api/health` | Overall health + deps | `{"status": "healthy"}` |
| `GET /api/health/ready` | K8s readiness | `{"ready": true}` |
| `GET /api/health/live` | K8s liveness | `{"alive": true}` |

## Monitoring

### Logs

Structured JSON logs (production) via structlog:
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

### Key Metrics to Alert On

| Metric | Warning | Critical |
|--------|---------|----------|
| Investigation latency (p95) | > 15s | > 30s |
| Error rate (5xx) | > 1% | > 5% |
| Groq timeout rate | > 5% | > 10% |
| Hindsight error rate | > 2% | > 5% |
| Memory bank not ready | - | Immediate |

### Tracing

Trace IDs propagate via `x-trace-id` header. All logs include `trace_id` for correlation.

## Backup & Recovery

### Hindsight Data
- Managed by Hindsight service
- Export via Hindsight API if needed

### Investigation Records (Phase 4)
```bash
# Backup PostgreSQL
docker exec db pg_dump -U resolveiq resolveiq > backup_$(date +%F).sql

# Restore
docker exec -i db psql -U resolveiq resolveiq < backup_2026-12-18.sql
```

## Troubleshooting

### Backend Won't Start

1. Check `.env` has valid credentials
2. Verify Hindsight API key: `curl -H "Authorization: Bearer $KEY" $BASE_URL/v1/banks/$BANK_ID`
3. Verify Groq API key: `curl -H "Authorization: Bearer $GROQ_KEY" https://api.groq.com/openai/v1/models`
4. Check logs: `docker compose logs backend`

### Memory Bank Not Ready

```bash
# Check backend health
curl http://localhost:8000/api/health

# Common issues:
# - Invalid Hindsight API key
# - Bank ID doesn't exist
# - Network connectivity to Hindsight API
```

### Investigations Timeout

1. Reduce `max_tokens` in request (default 4096)
2. Check Groq latency in logs
3. Verify Groq API key has quota

### Frontend Can't Reach Backend

1. Verify `nginx.conf` proxies `/api/*` to `http://backend:8000`
2. Check backend health endpoint directly
3. Verify Docker network connectivity

## Security Checklist

- [ ] `.env` not committed to git
- [ ] API keys rotated quarterly
- [ ] CORS origins restricted to production domains
- [ ] Rate limiting enabled
- [ ] JWT secrets strong (Phase 4)
- [ ] TLS termination at load balancer/ingress
- [ ] Security headers in Nginx (`X-Frame-Options`, `CSP`, etc.)

## Rollback Procedure

```bash
# Tag images with version
docker tag resolveiq-backend resolveiq-backend:v1.2.3
docker tag resolveiq-frontend resolveiq-frontend:v1.2.3

# Rollback
docker compose down
docker tag resolveiq-backend:v1.2.2 resolveiq-backend:latest
docker tag resolveiq-frontend:v1.2.2 resolveiq-frontend:latest
docker compose up -d
```

## Scaling Considerations

| Component | Scaling Strategy |
|-----------|------------------|
| Backend | Horizontal (stateless), HPA on CPU > 70% |
| Frontend | Horizontal (static files), CDN for assets |
| Hindsight | Managed service (contact vendor) |
| Groq | API rate limits (contact vendor for increase) |
| PostgreSQL (Phase 4) | Read replicas, connection pooling (PgBouncer) |