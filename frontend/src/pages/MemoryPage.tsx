import { useMemo, useRef, useState, type FormEvent } from "react";
import { CalendarClock, CircleCheck, Database, FileText, Fingerprint, LayoutList, Plus, Rows3, Search, SearchX, Server, Wrench } from "lucide-react";
import { api, ApiError } from "../api/client";
import type { EvidenceRecord, IncidentIn, IncidentStatus, RetainResult, SearchResult, Severity } from "../api/types";
import { EvidenceCard } from "../components/domain/EvidenceCard";
import { Provenance } from "../components/domain/Provenance";
import { SeverityBadge, StatusBadge } from "../components/domain/SeverityBadge";
import { PageHeader } from "../components/layout/PageHeader";
import { Badge } from "../components/ui/Badge";
import { Banner, ErrorBanner } from "../components/ui/Banner";
import { Button } from "../components/ui/Button";
import { Card } from "../components/ui/Card";
import { EmptyState } from "../components/ui/EmptyState";
import { Field } from "../components/ui/Field";
import { SkeletonLines } from "../components/ui/Skeleton";
import { useHistory } from "../lib/history";
import { formatDateTime, formatRelative, generateIncidentId, pluralize } from "../lib/format";
import { groupByIncident, incidentsSeenInHistory, isEnvironmentField, mentionsFailedFix, parseFactText, typeBreakdown, type IncidentGroup } from "../lib/memory";
import { EnvText } from "../components/domain/EnvText";

type Tab = "search" | "record";

export function MemoryPage() {
  const [tab, setTab] = useState<Tab>("search");
  return (
    <>
      <PageHeader
        eyebrow={<Provenance kind="evidence" label="Hindsight persistent memory" />}
        title="Memory"
        description="Everything here is a stored memory returned by Hindsight, not an AI conclusion. Recall what your team learned, or record a new incident so future investigations can use it."
        actions={
          <div className="segmented" role="tablist" aria-label="Memory actions">
            <button role="tab" aria-selected={tab === "search"} aria-pressed={tab === "search"} onClick={() => setTab("search")}>
              <Search aria-hidden style={{ width: 13, height: 13, verticalAlign: -2, marginRight: 6 }} />
              Recall
            </button>
            <button role="tab" aria-selected={tab === "record"} aria-pressed={tab === "record"} onClick={() => setTab("record")}>
              <Plus aria-hidden style={{ width: 13, height: 13, verticalAlign: -2, marginRight: 6 }} />
              Record incident
            </button>
          </div>
        }
      />
      {/* Both stay mounted so switching tabs keeps form state and results. */}
      <div hidden={tab !== "search"}>
        <SearchPanel onRecord={() => setTab("record")} />
      </div>
      <div hidden={tab !== "record"}>
        <RecordPanel />
      </div>
    </>
  );
}

/* ---------------- Recall ---------------- */

type SearchState =
  | { phase: "idle" }
  | { phase: "loading"; query: string }
  | { phase: "done"; result: SearchResult; service: string | null }
  | { phase: "error"; error: ApiError };

type View = "incidents" | "records";

function SearchPanel({ onRecord }: { onRecord: () => void }) {
  const [query, setQuery] = useState("");
  const [service, setService] = useState("");
  const [state, setState] = useState<SearchState>({ phase: "idle" });
  const [view, setView] = useState<View>("incidents");
  const abortRef = useRef<AbortController | null>(null);
  const history = useHistory();
  const known = useMemo(() => incidentsSeenInHistory(history), [history]);

  async function run(q = query, svc = service) {
    if (q.trim().length < 3) return;
    abortRef.current?.abort();
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    setState({ phase: "loading", query: q.trim() });
    const s = svc.trim() || null;
    try {
      const result = await api.searchIncidents({ query: q.trim(), service: s }, { signal: ctrl.signal });
      setState({ phase: "done", result, service: s });
    } catch (err) {
      if (ctrl.signal.aborted && !(err instanceof ApiError && err.kind === "timeout")) return;
      setState({ phase: "error", error: err instanceof ApiError ? err : new ApiError("network", String(err)) });
    }
  }

  function submit(e: FormEvent) {
    e.preventDefault();
    void run();
  }

  return (
    <div className="stack stack--lg">
      <form className="recall" onSubmit={submit} role="search">
        <div className="row row--between">
          <span className="section-label" style={{ flex: 1 }}>
            Semantic recall · POST /incidents/search
          </span>
        </div>
        <div className="recall__bar">
          <div className="recall__input">
            <Search aria-hidden />
            <label htmlFor="recall-q" className="sr-only">
              Recall query
            </label>
            <input
              id="recall-q"
              className="input"
              placeholder="Ask in plain language, e.g. timeouts in checkout after a deploy"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              autoComplete="off"
            />
          </div>
          <label className="sr-only" htmlFor="recall-svc">
            Service filter (optional)
          </label>
          <input
            id="recall-svc"
            className="input input--mono"
            placeholder="service (optional)"
            value={service}
            onChange={(e) => setService(e.target.value)}
            spellCheck={false}
          />
          <Button type="submit" variant="primary" icon={<Search aria-hidden />} loading={state.phase === "loading"} disabled={query.trim().length < 3}>
            Recall
          </Button>
        </div>
        <span className="xsmall faint">Hindsight matches by meaning, not keywords. A service filter only returns memories tagged with that service.</span>
      </form>

      {state.phase === "idle" &&
        (known.length > 0 ? (
          <Card
            title="Incidents your investigations have recalled"
            icon={<Database aria-hidden />}
            subtitle="From evidence returned during investigations in this browser. Select one to recall its memories."
          >
            <div className="known-grid">
              {known.slice(0, 12).map((k) => (
                <button
                  key={k.incidentId}
                  type="button"
                  className="known"
                  onClick={() => {
                    setQuery(k.incidentId);
                    void run(k.incidentId, "");
                  }}
                >
                  <span className="row row--between">
                    <span className="known__id">{k.incidentId}</span>
                    <SeverityBadge severity={k.severity} />
                  </span>
                  <span className="row">
                    {k.service && (
                      <Badge square>
                        <Server aria-hidden /> {k.service}
                      </Badge>
                    )}
                    <StatusBadge status={k.status} />
                  </span>
                  <span className="known__meta">
                    Recalled in {pluralize(k.timesRecalled, "investigation")} · last {formatRelative(k.lastRecalledAt)}
                  </span>
                </button>
              ))}
            </div>
          </Card>
        ) : (
          <Card>
            <EmptyState
              icon={<Database aria-hidden />}
              title="Search your incident memory"
              actions={
                <Button size="sm" icon={<Plus aria-hidden />} onClick={onRecord}>
                  Record an incident
                </Button>
              }
            >
              Results come back verbatim from Hindsight: extracted facts, dates and metadata. Nothing recalled yet in this
              browser.
            </EmptyState>
          </Card>
        ))}

      {state.phase === "loading" && (
        <Card>
          <div className="stack">
            <span className="small muted">
              Recalling memories for “{state.query}”…
            </span>
            <SkeletonLines lines={5} />
          </div>
        </Card>
      )}

      {state.phase === "error" && <ErrorBanner error={state.error} onRetry={() => void run()} />}

      {state.phase === "done" && <Results result={state.result} service={state.service} view={view} setView={setView} />}
    </div>
  );
}

function Results({ result, service, view, setView }: { result: SearchResult; service: string | null; view: View; setView: (v: View) => void }) {
  const groups = useMemo(() => groupByIncident(result.results), [result]);
  const types = useMemo(() => typeBreakdown(result.results), [result]);
  const failed = result.results.filter((r) => mentionsFailedFix(r.text)).length;

  if (result.results.length === 0) {
    return (
      <Card>
        <EmptyState icon={<SearchX aria-hidden />} title="Hindsight returned no matching memories">
          Try a broader query{service ? ", remove the service filter," : ""} or record related incidents first.
        </EmptyState>
      </Card>
    );
  }

  return (
    <div className="stack">
      <div className="toolbar">
        <div className="recall-summary">
          <Provenance kind="evidence" />
          <span>
            <b>{result.count}</b> memories
          </span>
          <span className="recall-summary__sep" />
          <span>
            <b>{groups.filter((g) => g.incidentId).length}</b> incidents
          </span>
          {failed > 0 && (
            <>
              <span className="recall-summary__sep" />
              <span style={{ color: "#f69aa1" }}>
                <b style={{ color: "inherit" }}>{failed}</b> mention a failed fix
              </span>
            </>
          )}
          <span className="recall-summary__sep" />
          <span className="row" style={{ gap: 4 }}>
            {types.map(([t, n]) => (
              <Badge key={t} tone="blue" square>
                {t} · {n}
              </Badge>
            ))}
          </span>
          {service && <Badge square>service: {service}</Badge>}
        </div>
        <div className="segmented" role="group" aria-label="Result view">
          <button type="button" aria-pressed={view === "incidents"} onClick={() => setView("incidents")}>
            <Rows3 aria-hidden style={{ width: 13, height: 13, verticalAlign: -2, marginRight: 6 }} />
            By incident
          </button>
          <button type="button" aria-pressed={view === "records"} onClick={() => setView("records")}>
            <LayoutList aria-hidden style={{ width: 13, height: 13, verticalAlign: -2, marginRight: 6 }} />
            All records
          </button>
        </div>
      </div>

      {view === "incidents"
        ? groups.map((g, i) => <IncidentMemory key={g.key} group={g} rank={i} />)
        : result.results.map((r, i) => <EvidenceCard key={r.id} record={r} index={i} />)}
    </div>
  );
}

function IncidentMemory({ group, rank }: { group: IncidentGroup; rank: number }) {
  const ordered = [...group.records].sort((a, b) => (a.occurred_start ?? "").localeCompare(b.occurred_start ?? ""));
  return (
    <article className="incident-group" style={{ animationDelay: `${Math.min(rank, 8) * 40}ms` }}>
      <header className="incident-group__head">
        <div className="incident-group__id">
          <span className="incident-group__glyph">
            <FileText aria-hidden />
          </span>
          <div style={{ minWidth: 0 }}>
            <div className="mono" style={{ fontWeight: 600, color: "var(--text)" }}>
              {group.incidentId ?? "Hindsight observations · no source document"}
            </div>
            <div className="xsmall faint">
              {pluralize(group.records.length, "memory", "memories")}
              {group.earliest && <> · from {formatDateTime(group.earliest)}</>}
            </div>
          </div>
        </div>
        <div className="row">
          {group.service && (
            <Badge square>
              <Server aria-hidden /> {group.service}
            </Badge>
          )}
          <SeverityBadge severity={group.severity} />
          <StatusBadge status={group.status} />
          {group.failedFixMentions > 0 && (
            <Badge tone="red" icon={<Wrench aria-hidden />}>
              Failed fix mentioned
            </Badge>
          )}
        </div>
      </header>
      <ol className="incident-group__facts">
        {ordered.map((r) => (
          <Fact key={r.id} record={r} />
        ))}
      </ol>
    </article>
  );
}

function Fact({ record }: { record: EvidenceRecord }) {
  const { core, fields } = parseFactText(record.text);
  const failed = mentionsFailedFix(record.text);
  return (
    <li className={`fact${failed ? " is-failed" : ""}`}>
      <span className="fact__dot" aria-hidden />
      <div style={{ minWidth: 0 }}>
        <p className="fact__text">
          <EnvText text={core} />
        </p>
        <div className="fact__meta">
          {record.type && (
            <Badge tone="blue" square>
              {record.type}
            </Badge>
          )}
          {failed && (
            <Badge tone="red" square title="Keyword match on the stored text">
              mentions failed fix
            </Badge>
          )}
          {fields.map((f, i) =>
            isEnvironmentField(f.name) ? (
              <span key={i} className="env-inline" title="Hindsight-generated environment label. Not confirmed by the original incident data.">
                {f.name}: {f.value} <em>(unverified)</em>
              </span>
            ) : (
              <span key={i}>
                {f.name}: {f.value}
              </span>
            ),
          )}
          {record.occurred_start && (
            <span className="row" style={{ gap: 4 }}>
              <CalendarClock aria-hidden style={{ width: 12, height: 12 }} />
              {formatDateTime(record.occurred_start)}
            </span>
          )}
          <span className="row mono" style={{ gap: 4 }} title={`Hindsight memory id: ${record.id}`}>
            <Fingerprint aria-hidden style={{ width: 12, height: 12 }} />
            {record.id.slice(0, 8)}
          </span>
        </div>
      </div>
    </li>
  );
}

/* ---------------- Record ---------------- */

const SEVERITIES: Severity[] = ["low", "medium", "high", "critical"];
const STATUSES: IncidentStatus[] = ["open", "investigating", "resolved"];

const emptyForm = () => ({
  incident_id: generateIncidentId(),
  title: "",
  service: "",
  severity: "medium" as Severity,
  status: "resolved" as IncidentStatus,
  description: "",
  root_cause: "",
  resolution: "",
  occurred_at: "",
  tags: "",
});

type RecordState =
  | { phase: "idle" }
  | { phase: "saving" }
  | { phase: "saved"; result: RetainResult }
  | { phase: "error"; error: ApiError };

function RecordPanel() {
  const [form, setForm] = useState(emptyForm);
  const [touched, setTouched] = useState(false);
  const [state, setState] = useState<RecordState>({ phase: "idle" });
  const set = <K extends keyof ReturnType<typeof emptyForm>>(k: K, v: ReturnType<typeof emptyForm>[K]) =>
    setForm((f) => ({ ...f, [k]: v }));

  const errors = {
    title: form.title.trim().length < 3 ? "At least 3 characters." : null,
    service: form.service.trim().length < 1 ? "Required." : null,
    description: form.description.trim().length < 10 ? "At least 10 characters." : null,
  };
  const invalid = Object.values(errors).some(Boolean);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setTouched(true);
    if (invalid || state.phase === "saving") return;
    const body: IncidentIn = {
      incident_id: form.incident_id.trim() || null,
      title: form.title.trim(),
      service: form.service.trim(),
      severity: form.severity,
      status: form.status,
      description: form.description.trim(),
      root_cause: form.root_cause.trim() || null,
      resolution: form.resolution.trim() || null,
      occurred_at: form.occurred_at ? new Date(form.occurred_at).toISOString() : null,
      tags: form.tags
        .split(",")
        .map((t) => t.trim())
        .filter(Boolean),
    };
    setState({ phase: "saving" });
    try {
      const result = await api.retainIncident(body);
      setState({ phase: "saved", result });
    } catch (err) {
      setState({ phase: "error", error: err instanceof ApiError ? err : new ApiError("network", String(err)) });
    }
  }

  const saving = state.phase === "saving";

  return (
    <div className="grid grid--main-side">
      <Card title="Record an incident" icon={<Plus aria-hidden />} subtitle="POST /incidents · stored in Hindsight via retain">
        <form className="stack stack--lg" onSubmit={submit} noValidate>
          <div className="form-grid">
            <Field label="Incident ID" optional hint="Re-using an ID updates that incident">
              {(p) => (
                <input {...p} className="input input--mono" value={form.incident_id} onChange={(e) => set("incident_id", e.target.value)} disabled={saving} spellCheck={false} />
              )}
            </Field>
            <Field label="Service" error={touched ? errors.service : null}>
              {(p) => (
                <input {...p} className="input input--mono" placeholder="payments-api" value={form.service} onChange={(e) => set("service", e.target.value)} disabled={saving} spellCheck={false} />
              )}
            </Field>
            <Field className="span-2" label="Title" error={touched ? errors.title : null}>
              {(p) => (
                <input {...p} className="input" placeholder="Checkout payments timing out" value={form.title} onChange={(e) => set("title", e.target.value)} disabled={saving} />
              )}
            </Field>
            <Field label="Severity">
              {(p) => (
                <select {...p} className="select" value={form.severity} onChange={(e) => set("severity", e.target.value as Severity)} disabled={saving}>
                  {SEVERITIES.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              )}
            </Field>
            <Field label="Status">
              {(p) => (
                <select {...p} className="select" value={form.status} onChange={(e) => set("status", e.target.value as IncidentStatus)} disabled={saving}>
                  {STATUSES.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              )}
            </Field>
            <Field className="span-2" label="Description" error={touched ? errors.description : null}>
              {(p) => (
                <textarea {...p} className="textarea" rows={4} placeholder="What happened, symptoms, impact, timeline…" value={form.description} onChange={(e) => set("description", e.target.value)} disabled={saving} />
              )}
            </Field>
            <Field className="span-2" label="Root cause" optional hint="Only if it was actually confirmed">
              {(p) => (
                <textarea {...p} className="textarea" rows={2} style={{ minHeight: 70 }} value={form.root_cause} onChange={(e) => set("root_cause", e.target.value)} disabled={saving} />
              )}
            </Field>
            <Field className="span-2" label="Resolution" optional hint="Include fixes that were tried and failed; investigations use this">
              {(p) => (
                <textarea {...p} className="textarea" rows={2} style={{ minHeight: 70 }} value={form.resolution} onChange={(e) => set("resolution", e.target.value)} disabled={saving} />
              )}
            </Field>
            <Field label="Occurred at" optional hint="Defaults to now on the backend">
              {(p) => (
                <input {...p} type="datetime-local" className="input" value={form.occurred_at} onChange={(e) => set("occurred_at", e.target.value)} disabled={saving} />
              )}
            </Field>
            <Field label="Tags" optional hint="Comma-separated">
              {(p) => (
                <input {...p} className="input input--mono" placeholder="deploy, database" value={form.tags} onChange={(e) => set("tags", e.target.value)} disabled={saving} spellCheck={false} />
              )}
            </Field>
          </div>

          {state.phase === "error" && <ErrorBanner error={state.error} />}

          <hr className="divider" />
          <div className="row row--between">
            <Button
              variant="ghost"
              onClick={() => {
                setForm(emptyForm());
                setTouched(false);
                setState({ phase: "idle" });
              }}
              disabled={saving}
            >
              Reset
            </Button>
            <Button type="submit" variant="primary" icon={<Database aria-hidden />} loading={saving}>
              {saving ? "Storing in Hindsight…" : "Store incident"}
            </Button>
          </div>
        </form>
      </Card>

      <div className="stack sticky-side">
        {state.phase === "saved" ? (
          <RetainOutcome result={state.result} />
        ) : (
          <Banner tone="info" title="Why record incidents?" icon={<Database aria-hidden />}>
            Investigations can only reason from what Hindsight remembers. Storing resolved incidents, including failed fix
            attempts, makes future reports grounded in your real history. Storing can take a while because Hindsight
            extracts facts before responding.
          </Banner>
        )}
      </div>
    </div>
  );
}

function RetainOutcome({ result }: { result: RetainResult }) {
  const ok = result.hindsight.success;
  return (
    <Card
      title={ok ? "Stored in Hindsight" : "Hindsight did not confirm success"}
      icon={<CircleCheck aria-hidden style={{ color: ok ? "var(--green)" : "var(--amber)" }} />}
      subtitle="Exact values returned by the backend"
    >
      <dl className="kv">
        <dt>success</dt>
        <dd>
          <Badge tone={ok ? "green" : "amber"} square>
            {String(ok)}
          </Badge>
        </dd>
        <dt>incident_id</dt>
        <dd className="mono">{result.incident_id}</dd>
        <dt>bank_id</dt>
        <dd className="mono">{result.hindsight.bank_id}</dd>
        <dt>items_count</dt>
        <dd className="mono">{result.hindsight.items_count}</dd>
        <dt>document_id</dt>
        <dd className="mono">{result.hindsight.document_id}</dd>
      </dl>
    </Card>
  );
}
