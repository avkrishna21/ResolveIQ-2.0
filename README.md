# ResolveIQ Frontend

React + TypeScript + Vite UI for the ResolveIQ FastAPI backend.

## Run

```bash
# Terminal 1 — backend
cd ~/Desktop/ResolveIQ/backend
source .venv/bin/activate
uvicorn main:app --reload

# Terminal 2 — frontend
cd ~/Desktop/ResolveIQ/frontend
npm run dev          # http://localhost:5173
```

The dev server proxies `/api/*` → `http://127.0.0.1:8000` (see `vite.config.ts`), because the backend has no
CORS middleware. To point at a different backend: `RESOLVEIQ_BACKEND_URL=http://host:port npm run dev`.

Other scripts: `npm run typecheck`, `npm run build`, `npm run preview` (preview also proxies `/api`).

## Data honesty rules

- Every number and record shown comes from a real backend response. There are no mock responses.
- The backend has no list/metrics endpoint, so dashboard stats and history come from investigations run in
  **this browser** (localStorage key `resolveiq.investigations.v1`), stored with the exact backend response.
- **Retrieved evidence** (blue) = Hindsight recall records, shown verbatim.
  **AI hypothesis** (violet) = Groq model output, never verified.
- "Verified" appears only when the backend returns `production_resolution_verified: true`.
- The model returns free-form markdown; `src/lib/report.ts` splits it into sections best-effort. The full
  unparsed output is always available on the report page.

## Structure

```
src/
  api/          client.ts (fetch + typed errors), types.ts (mirrors backend Pydantic models)
  lib/          history.ts (localStorage store), report.ts (markdown → sections), stats.ts, format.ts
  hooks/        useHealth.ts (polls GET /health)
  components/
    ui/         Button, Card, Badge, Banner/ErrorBanner, Field, EmptyState, Skeleton, StatTile, Markdown
    domain/     EvidenceCard, ConfidenceMeter, VerificationBadge, Provenance, RankedList, Severity/Status badges
    layout/     AppShell (sidebar, topbar, mobile drawer), PageHeader
  pages/        Overview, Investigate, Report, Memory, History
  styles/       tokens.css, base.css, components.css, layout.css
```
