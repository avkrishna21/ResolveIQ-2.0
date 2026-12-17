import { useMemo, useRef, useState, type FormEvent, type ReactNode } from "react";
import { Link, useNavigate } from "react-router";
import {
  Activity,
  ArrowRight,
  BarChart3,
  Database,
  Gauge,
  History,
  Inbox,
  Layers,
  Lock,
  ScanSearch,
  Server,
  ShieldCheck,
  Sparkles,
  Workflow,
} from "lucide-react";
import { ActivityChart } from "../components/domain/ActivityChart";
import { ConfidenceChip } from "../components/domain/ConfidenceChip";
import { CONFIDENCE_COLORS } from "../components/domain/ConfidenceMeter";
import { ConnectionMatrix } from "../components/domain/ConnectionMatrix";
import { Pipeline } from "../components/domain/Pipeline";
import { SeverityBadge } from "../components/domain/SeverityBadge";
import { VerificationBadge } from "../components/domain/VerificationBadge";
import { PageHeader } from "../components/layout/PageHeader";
import { Badge } from "../components/ui/Badge";
import { Banner, ErrorBanner } from "../components/ui/Banner";
import { Button } from "../components/ui/Button";
import { Card } from "../components/ui/Card";
import { EmptyState } from "../components/ui/EmptyState";
import { StatTile } from "../components/ui/StatTile";
import { useHealth } from "../hooks/useHealth";
import { isBrowserOnly, useHistory, type HistoryEntry } from "../lib/history";
import { formatRelative, pluralize } from "../lib/format";
import { computeStats, confidenceOf, type ServiceSignal } from "../lib/stats";
import { aggregateStages, type StageAggregate, type StageId, type StageMap } from "../lib/workflow";

export function OverviewPage() {
  const history = useHistory();
  const stats = useMemo(() => computeStats(history), [history]);
  const agg = useMemo(() => aggregateStages(history), [history]);
  const navigate = useNavigate();

  return (
    <>
      <PageHeader
        eyebrow={
          <>
            <Workflow aria-hidden style={{ width: 13, height: 13 }} /> Incident command center
          </>
        }
        title="Command center"
        description="Investigate incidents against your team's memory, and track every AI conclusion until a human verifies it."
        actions={
          <>
            <Button icon={<History aria-hidden />} onClick={() => navigate("/history")}>
              History
            </Button>
            <Button variant="primary" icon={<ScanSearch aria-hidden />} onClick={() => navigate("/investigate")}>
              New investigation
            </Button>
          </>
        }
      />

      <HealthBanner />

      <Workspace history={history} />

      <div className="section-label">Investigation workflow</div>
      <Card
        title="7-stage pipeline"
        icon={<Workflow aria-hidden />}
        subtitle={
          agg.submitted === 0
            ? "How every investigation flows. Stage metrics appear after your first run."
            : `Real counts across ${pluralize(agg.submitted, "investigation")} in your history.`
        }
        actions={
          agg.submitted > 0 &&
          agg.unattributedFailures > 0 && (
            <Badge title="Timeouts or cancellations: the backend didn't say which stage stopped">
              {agg.unattributedFailures} unattributed failure{agg.unattributedFailures === 1 ? "" : "s"}
            </Badge>
          )
        }
      >
        <Pipeline statuses={overviewStatuses(agg)} metrics={overviewMetrics(agg)} />
      </Card>

      <div className="section-label">Signals</div>
      <div className="grid grid--stats">
        <StatTile
          label="Investigations"
          icon={<Activity aria-hidden />}
          value={stats.total}
          hint={stats.failed > 0 ? `${stats.succeeded} completed · ${stats.failed} failed` : "Saved and browser-only runs"}
          accent="var(--blue)"
        />
        <StatTile
          label="Evidence recalled"
          icon={<Database aria-hidden />}
          value={stats.evidenceRecalled}
          hint="Hindsight records returned across runs"
          accent="var(--violet)"
        />
        <StatTile
          label="Services seen"
          icon={<Layers aria-hidden />}
          value={stats.services.length}
          hint="From requests + evidence metadata"
          accent="var(--text-faint)"
        />
        <StatTile
          label="Backend-verified"
          icon={<ShieldCheck aria-hidden />}
          value={
            <>
              {stats.backendVerified}
              <span className="faint" style={{ fontSize: 15, fontWeight: 500 }}>
                {" "}
                / {stats.succeeded}
              </span>
            </>
          }
          hint={stats.succeeded - stats.backendVerified > 0 ? `${stats.succeeded - stats.backendVerified} awaiting human verification` : "Resolutions confirmed by the backend"}
          accent={stats.succeeded > 0 && stats.backendVerified < stats.succeeded ? "var(--amber)" : "var(--green)"}
        />
      </div>

      <div className="grid grid--main-side">
        <div className="stack">
          <Card title="Investigation activity" icon={<BarChart3 aria-hidden />} subtitle="Investigations per day · last 14 days">
            {history.length === 0 ? (
              <EmptyState icon={<BarChart3 aria-hidden />} title="No activity yet">
                Daily investigation volume will chart here once you run one.
              </EmptyState>
            ) : (
              <ActivityChart history={history} />
            )}
          </Card>
          <RecentInvestigations entries={history.slice(0, 6)} />
        </div>
        <div className="stack">
          <ConfidenceDistribution dist={stats.confidence} total={stats.succeeded} />
          <ServiceSignals services={stats.services} />
        </div>
      </div>
    </>
  );
}

/* ---------------- Workflow aggregation (real data only) ---------------- */

function overviewStatuses(a: StageAggregate): StageMap {
  const ranAny = a.completed > 0;
  const st = (id: StageId) => (ranAny ? "done" : a.failuresByStage[id] ? "failed" : "idle");
  return {
    intake: a.submitted > 0 ? (a.failuresByStage.intake && !ranAny ? "failed" : "done") : "idle",
    recall: st("recall"),
    dedup: ranAny ? "done" : "idle",
    reasoning: st("reasoning"),
    hypotheses: ranAny ? "done" : "idle",
    actions: ranAny ? "done" : "idle",
    verification: !ranAny ? "idle" : a.awaitingVerification > 0 ? "awaiting" : "verified",
  };
}

function overviewMetrics(a: StageAggregate): Partial<Record<StageId, ReactNode>> {
  if (a.submitted === 0) return {};
  const fail = (id: StageId) =>
    a.failuresByStage[id] ? <span style={{ color: "var(--red)" }}> · {a.failuresByStage[id]} failed</span> : null;
  return {
    intake: (
      <>
        <b>{a.submitted}</b> submitted{fail("intake")}
      </>
    ),
    recall: (
      <>
        <b>{a.evidenceRecalled}</b> records{fail("recall")}
      </>
    ),
    dedup: <span className="faint">Server-side · count not exposed</span>,
    reasoning: (
      <>
        <b>{a.completed}</b> completed{fail("reasoning")}
      </>
    ),
    hypotheses: (
      <>
        <b>{a.withStatedConfidence}</b>/{a.completed} with confidence
      </>
    ),
    actions: (
      <>
        <b>{a.rankedActions}</b> ranked actions
      </>
    ),
    verification: (
      <>
        <b>{a.verified}</b> verified · {a.awaitingVerification} awaiting
      </>
    ),
  };
}

/* ---------------- Workspace hero ---------------- */

function Workspace({ history }: { history: HistoryEntry[] }) {
  const navigate = useNavigate();
  const [query, setQuery] = useState("");
  const [service, setService] = useState("");
  const ref = useRef<HTMLTextAreaElement>(null);
  const valid = query.trim().length >= 3;

  function submit(e?: FormEvent) {
    e?.preventDefault();
    if (!valid) {
      ref.current?.focus();
      return;
    }
    const p = new URLSearchParams({ q: query.trim(), run: "1" });
    if (service.trim()) p.set("service", service.trim());
    navigate(`/investigate?${p}`);
  }

  return (
    <section className="workspace" aria-labelledby="ws-title">
      <form className="workspace__main" onSubmit={submit}>
        <div className="workspace__kicker">
          <span className="ai-chip">
            <Sparkles aria-hidden />
          </span>
          ResolveIQ AI investigation workspace
        </div>
        <h2 id="ws-title" className="workspace__title">
          What's breaking? <em>Ask your incident memory.</em>
        </h2>
        <p className="workspace__sub">
          Describe symptoms, timing and recent changes. ResolveIQ recalls similar past incidents from Hindsight, then has
          Groq reason strictly from that evidence.
        </p>
        <div className="composer">
          <label htmlFor="ws-query" className="sr-only">
            Incident description
          </label>
          <textarea
            id="ws-query"
            ref={ref}
            rows={3}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="e.g. payments-api checkout requests timing out after 30s since the 14:05 deploy, error rate 18%"
            onKeyDown={(e) => {
              if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) submit();
            }}
          />
          <div className="composer__bar">
            <label className="composer__service" title="Optional: restrict memory recall to this service">
              <Server aria-hidden />
              <span className="sr-only">Service (optional)</span>
              <input value={service} onChange={(e) => setService(e.target.value)} placeholder="service (optional)" spellCheck={false} />
            </label>
            <span className="topbar__spacer" />
            <span className="xsmall faint hide-sm">
              <kbd>⌘</kbd> <kbd>↵</kbd>
            </span>
            <Button type="submit" variant="primary" icon={<ScanSearch aria-hidden />} disabled={!valid}>
              Investigate
            </Button>
          </div>
        </div>
        <div className="workspace__foot">
          <span>
            <Database aria-hidden /> Grounded in Hindsight memory
          </span>
          <span>
            <Lock aria-hidden /> Nothing is executed in production
          </span>
          <span>
            <ShieldCheck aria-hidden /> Human verification required
          </span>
        </div>
      </form>
      <aside className="workspace__side" aria-label="Connection status">
        <ConnectionMatrix history={history} />
      </aside>
    </section>
  );
}

/* ---------------- Panels ---------------- */

function HealthBanner() {
  const { state, refresh } = useHealth();
  if (state.phase === "error") {
    return (
      <ErrorBanner
        error={state.error}
        onRetry={refresh}
        hint={
          <>
            Start it with <code>uvicorn main:app --reload</code> in the <code>backend</code> folder.
          </>
        }
      />
    );
  }
  if (state.phase === "ok" && !state.data.bank_ready) {
    return (
      <Banner tone="warning" title="Hindsight memory bank is not ready">
        Investigations and memory search will fail until this is fixed. Backend reported:{" "}
        <span className="mono">{state.data.bank_error ?? "no error detail"}</span>
      </Banner>
    );
  }
  return null;
}

function RecentInvestigations({ entries }: { entries: HistoryEntry[] }) {
  const navigate = useNavigate();
  return (
    <Card
      title="Recent investigations"
      icon={<Activity aria-hidden />}
      flush
      actions={
        entries.length > 0 && (
          <Link to="/history" className="btn btn--ghost btn--sm">
            Timeline <ArrowRight aria-hidden />
          </Link>
        )
      }
    >
      {entries.length === 0 ? (
        <EmptyState
          icon={<Inbox aria-hidden />}
          title="No investigations yet"
          actions={
            <Button variant="primary" size="sm" icon={<ScanSearch aria-hidden />} onClick={() => navigate("/investigate")}>
              Start one
            </Button>
          }
        >
          Use the workspace above. Each completed run is saved by the backend with its exact response.
        </EmptyState>
      ) : (
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>Incident</th>
                <th className="hide-sm">Service</th>
                <th className="hide-sm">Evidence</th>
                <th>Confidence</th>
                <th>Verification</th>
                <th className="hide-sm">When</th>
              </tr>
            </thead>
            <tbody>
              {entries.map((e) => (
                <tr
                  key={e.id}
                  className="is-link"
                  tabIndex={0}
                  onClick={() => navigate(`/investigations/${e.id}`)}
                  onKeyDown={(ev) => ev.key === "Enter" && navigate(`/investigations/${e.id}`)}
                >
                  <td>
                    <div className="cell-primary mono">{e.request.incident_id}</div>
                    <div className="cell-sub">{e.request.query}</div>
                    {isBrowserOnly(e) && (
                      <div className="cell-sub" title="Not saved by the backend. Kept only in this browser.">
                        <Badge tone="amber">This browser only</Badge>
                      </div>
                    )}
                  </td>
                  <td className="hide-sm">{e.request.service ? <span className="mono">{e.request.service}</span> : <span className="faint">—</span>}</td>
                  <td className="hide-sm">{e.outcome === "succeeded" ? e.response.evidence_count : "—"}</td>
                  <td>{e.outcome === "succeeded" ? <ConfidenceChip level={confidenceOf(e)} /> : <span className="faint">—</span>}</td>
                  <td>
                    <VerificationBadge
                      failed={e.outcome === "failed"}
                      verified={e.outcome === "succeeded" ? e.response.production_resolution_verified : undefined}
                    />
                  </td>
                  <td className="hide-sm faint">{formatRelative(e.createdAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}

const SIGNAL_UI: Record<ServiceSignal["signal"], { tone: "red" | "green" | "slate"; label: string }> = {
  open: { tone: "red", label: "Open incidents recalled" },
  clear: { tone: "green", label: "None open" },
  unknown: { tone: "slate", label: "No status data" },
};

function ServiceSignals({ services }: { services: ServiceSignal[] }) {
  return (
    <Card
      title="Service health signals"
      icon={<Server aria-hidden />}
      subtitle="Incident status stored in Hindsight, from evidence recalled in your investigations. Not live telemetry."
      flush
    >
      {services.length === 0 ? (
        <EmptyState icon={<Server aria-hidden />} title="No service data yet">
          Services appear once an investigation names one or recalls evidence tagged with one.
        </EmptyState>
      ) : (
        <ul className="svc-list">
          {services.map((s) => {
            const ui = SIGNAL_UI[s.signal];
            return (
              <li key={s.service} className="svc">
                <span className={`svc__dot tone-${ui.tone}`} aria-hidden />
                <span className="svc__main">
                  <span className="svc__name mono">{s.service}</span>
                  <span className="svc__sub">
                    {pluralize(s.incidents, "incident")} recalled · {pluralize(s.investigations, "investigation")}
                  </span>
                </span>
                <span className="svc__side">
                  {s.highestSeverity && <SeverityBadge severity={s.highestSeverity} />}
                  <Badge tone={ui.tone} dot>
                    {s.signal === "open" ? `${s.openIncidents} open` : ui.label}
                  </Badge>
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
}

function ConfidenceDistribution({ dist, total }: { dist: Record<string, number>; total: number }) {
  const segments = [
    { key: "High", color: CONFIDENCE_COLORS.High },
    { key: "Medium", color: CONFIDENCE_COLORS.Medium },
    { key: "Low", color: CONFIDENCE_COLORS.Low },
    { key: "Not stated", color: "var(--conf-none)" },
  ];
  return (
    <Card title="Model confidence mix" icon={<Gauge aria-hidden />} subtitle={`Across ${pluralize(total, "completed investigation")}`}>
      {total === 0 ? (
        <EmptyState icon={<Gauge aria-hidden />} title="No confidence data yet">
          The Low / Medium / High labels the model states will be tallied here.
        </EmptyState>
      ) : (
        <div className="stack">
          <div className="dist dist--lg" role="img" aria-label={segments.map((s) => `${s.key}: ${dist[s.key] ?? 0}`).join(", ")}>
            {segments.map((s) =>
              (dist[s.key] ?? 0) > 0 ? (
                <span key={s.key} style={{ flexGrow: dist[s.key], background: s.color }} title={`${s.key}: ${dist[s.key]}`} />
              ) : null,
            )}
          </div>
          <div className="conf-legend">
            {segments.map((s) => (
              <div key={s.key} className="conf-legend__row">
                <i className="swatch" style={{ background: s.color }} />
                <span>{s.key}</span>
                <b>{dist[s.key] ?? 0}</b>
                <span className="faint">{total ? Math.round(((dist[s.key] ?? 0) / total) * 100) : 0}%</span>
              </div>
            ))}
          </div>
          <p className="xsmall faint">The model's own labels, not measured accuracy.</p>
        </div>
      )}
    </Card>
  );
}
