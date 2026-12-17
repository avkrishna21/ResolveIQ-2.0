import { useEffect, useRef, useState, type FormEvent } from "react";
import { Link, useNavigate, useSearchParams } from "react-router";
import { Ban, Database, Dices, FileSearch, ListPlus, Radar, ScanSearch, ShieldAlert, Sparkles } from "lucide-react";
import { api, ApiError } from "../api/client";
import type { InvestigateIn } from "../api/types";
import { Pipeline } from "../components/domain/Pipeline";
import { Provenance } from "../components/domain/Provenance";
import { PageHeader } from "../components/layout/PageHeader";
import { Banner, ErrorBanner } from "../components/ui/Banner";
import { Button } from "../components/ui/Button";
import { Card } from "../components/ui/Card";
import { Field } from "../components/ui/Field";
import { readiness, useHealth } from "../hooks/useHealth";
import { historyStore, newEntryId } from "../lib/history";
import { formatDuration, generateIncidentId } from "../lib/format";
import { failedStageFor, statusesForRun, STAGES, type StageId } from "../lib/workflow";

const DEPTHS = [
  { value: 2048, label: "Focused", hint: "Less memory context, faster" },
  { value: 4096, label: "Standard", hint: "Backend default" },
  { value: 8192, label: "Deep", hint: "More memory context, slower" },
] as const;

const TEMPLATE = `Symptoms:
Started at:
Impact:
Recent changes (deploys, config, traffic):
Error messages:
Question: What is the most likely cause, and what should we check first?`;

type RunState =
  | { phase: "idle" }
  | { phase: "running"; startedAt: number }
  | { phase: "error"; error: ApiError; request: InvestigateIn; stage: StageId | null; elapsedMs: number };

export function InvestigatePage() {
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const { state: health } = useHealth();

  const [incidentId, setIncidentId] = useState(() => params.get("incident") ?? generateIncidentId());
  const [service, setService] = useState(params.get("service") ?? "");
  const [query, setQuery] = useState(params.get("q") ?? "");
  const [depth, setDepth] = useState<number>(Number(params.get("depth")) || 4096);
  const [touched, setTouched] = useState(false);
  const [run, setRun] = useState<RunState>({ phase: "idle" });
  const abortRef = useRef<AbortController | null>(null);
  const autoRan = useRef(false);
  const queryRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => () => abortRef.current?.abort(), []);

  const errors = {
    incidentId: incidentId.trim().length < 3 ? "Incident ID must be at least 3 characters." : null,
    query: query.trim().length < 3 ? "Describe what to investigate (at least 3 characters)." : null,
  };
  const invalid = Boolean(errors.incidentId || errors.query);
  const running = run.phase === "running";

  async function start() {
    setTouched(true);
    if (invalid || abortRef.current) return;

    const request: InvestigateIn = {
      incident_id: incidentId.trim(),
      query: query.trim(),
      service: service.trim() || null,
      max_tokens: depth,
    };
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    const startedAt = Date.now();
    const createdAt = new Date(startedAt).toISOString();
    setRun({ phase: "running", startedAt });

    try {
      const response = await api.investigate(request, { signal: ctrl.signal });
      // The backend's run_id lets this browser copy merge with the saved record.
      const id = response.run_id ?? newEntryId();
      historyStore.add({ id, createdAt, durationMs: Date.now() - startedAt, request, outcome: "succeeded", response });
      navigate(`/investigations/${id}`);
    } catch (err) {
      const error = err instanceof ApiError ? err : new ApiError("network", String(err));
      const elapsedMs = Date.now() - startedAt;
      if (error.kind !== "aborted") {
        historyStore.add({
          id: newEntryId(),
          createdAt,
          durationMs: elapsedMs,
          request,
          outcome: "failed",
          error: { title: error.title, message: error.message, status: error.status },
        });
      }
      setRun({ phase: "error", error, request, stage: failedStageFor(error), elapsedMs });
    } finally {
      abortRef.current = null;
    }
  }

  function submit(e: FormEvent) {
    e.preventDefault();
    void start();
  }

  // Auto-start when arriving from the dashboard workspace (?run=1). The
  // timeout keeps React StrictMode's mount/unmount/mount from double-firing.
  useEffect(() => {
    if (params.get("run") !== "1" || autoRan.current) return;
    const t = setTimeout(() => {
      autoRan.current = true;
      const next = new URLSearchParams(params);
      next.delete("run");
      setParams(next, { replace: true });
      void start();
    }, 0);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const r = readiness(health);
  const stageMap =
    run.phase === "running"
      ? statusesForRun({ phase: "running" })
      : run.phase === "error" && run.error.kind !== "aborted"
        ? statusesForRun({ phase: "failed", stage: run.stage })
        : statusesForRun({ phase: "idle" });

  return (
    <>
      <PageHeader
        eyebrow={<Provenance kind="hypothesis" label="Groq reasoning · Hindsight memory" />}
        title="New investigation"
        description="Describe the incident. ResolveIQ recalls related history from Hindsight, then asks the model to reason strictly from that evidence."
      />

      {r === "offline" && (
        <Banner tone="error" title="Backend is offline">
          Investigations will fail until the FastAPI server is reachable.
        </Banner>
      )}
      {r === "degraded" && (
        <Banner tone="warning" title="Hindsight memory bank not ready">
          {health.data?.bank_error ?? "The backend reported the bank as not ready."}
        </Banner>
      )}

      <div className="grid grid--main-side">
        <Card title="Incident details" icon={<FileSearch aria-hidden />} subtitle="POST /incidents/investigate">
          <form className="stack stack--lg" onSubmit={submit} noValidate>
            <div className="form-grid">
              <Field label="Incident ID" hint="Identifies this incident in the report" error={touched ? errors.incidentId : null}>
                {(p) => (
                  <div className="input-group">
                    <input
                      {...p}
                      className="input input--mono"
                      value={incidentId}
                      onChange={(e) => setIncidentId(e.target.value)}
                      disabled={running}
                      autoComplete="off"
                      spellCheck={false}
                    />
                    <Button
                      iconOnly
                      icon={<Dices aria-hidden />}
                      aria-label="Generate a new incident ID"
                      title="Generate new ID"
                      onClick={() => setIncidentId(generateIncidentId())}
                      disabled={running}
                    />
                  </div>
                )}
              </Field>
              <Field label="Service" optional hint="Limits recall to memories tagged with this service">
                {(p) => (
                  <input
                    {...p}
                    className="input input--mono"
                    placeholder="e.g. payments-api"
                    value={service}
                    onChange={(e) => setService(e.target.value)}
                    disabled={running}
                    autoComplete="off"
                    spellCheck={false}
                  />
                )}
              </Field>
              <Field
                className="span-2"
                label="What should ResolveIQ investigate?"
                hint="Also used as the Hindsight recall query, so include symptoms, timing, recent changes and errors."
                error={touched ? errors.query : null}
              >
                {(p) => (
                  <div className="stack stack--sm">
                    <textarea
                      {...p}
                      ref={queryRef}
                      className="textarea"
                      rows={7}
                      placeholder="Checkout requests to payments-api started timing out after 30s around 14:05 UTC, shortly after a deploy. Error rate 18%. Why, and what should we check first?"
                      value={query}
                      onChange={(e) => setQuery(e.target.value)}
                      disabled={running}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
                          e.preventDefault();
                          void start();
                        }
                      }}
                    />
                    <div className="row row--between">
                      <div className="chips">
                        <button
                          type="button"
                          className="chip"
                          disabled={running}
                          onClick={() => {
                            setQuery((q) => (q.trim() ? `${q.trimEnd()}\n\n${TEMPLATE}` : TEMPLATE));
                            requestAnimationFrame(() => queryRef.current?.focus());
                          }}
                        >
                          <ListPlus aria-hidden /> Insert structured template
                        </button>
                      </div>
                      <span className="char-count">{query.trim().length} chars</span>
                    </div>
                  </div>
                )}
              </Field>
              <div className="field span-2">
                <span className="field__label">Memory depth</span>
                <div className="row">
                  <div className="segmented" role="group" aria-label="Memory depth">
                    {DEPTHS.map((d) => (
                      <button
                        key={d.value}
                        type="button"
                        aria-pressed={depth === d.value}
                        onClick={() => setDepth(d.value)}
                        disabled={running}
                        title={d.hint}
                      >
                        {d.label}
                      </button>
                    ))}
                  </div>
                  <span className="field__hint">
                    {DEPTHS.find((d) => d.value === depth)?.hint} · <span className="mono">max_tokens={depth}</span>
                  </span>
                </div>
              </div>
            </div>

            {run.phase === "error" && (
              <ErrorBanner
                error={run.error}
                hint={errorHint(run.error, run.stage)}
                onRetry={run.error.kind === "aborted" ? undefined : () => void start()}
              />
            )}

            <hr className="divider" />
            <div className="row row--between">
              <span className="xsmall faint">
                <kbd>⌘</kbd>/<kbd>Ctrl</kbd> + <kbd>↵</kbd> to run
              </span>
              <div className="row">
                {running && (
                  <Button variant="ghost" icon={<Ban aria-hidden />} onClick={() => abortRef.current?.abort()}>
                    Cancel
                  </Button>
                )}
                <Button type="submit" variant="primary" icon={<ScanSearch aria-hidden />} loading={running}>
                  {running ? "Investigating…" : "Run investigation"}
                </Button>
              </div>
            </div>
          </form>
        </Card>

        <div className="stack sticky-side">
          <div className="run-panel" aria-live="polite">
            <div className="run-panel__head">
              <span className="run-panel__title">
                <Radar aria-hidden /> Workflow
              </span>
              {run.phase === "running" ? (
                <Elapsed startedAt={run.startedAt} />
              ) : run.phase === "error" ? (
                <span className="elapsed">{formatDuration(run.elapsedMs)}</span>
              ) : (
                <span className="xsmall faint">Ready</span>
              )}
            </div>
            <Pipeline statuses={stageMap} orientation="vertical" compact label="Investigation progress" />
            <p className="xsmall faint" style={{ marginTop: 14 }}>
              {run.phase === "running"
                ? "The backend runs stages 2–6 in one request and doesn't stream progress, so they complete together when it responds."
                : run.phase === "error" && run.error.kind !== "aborted"
                  ? run.stage
                    ? `Stopped at stage ${STAGES.find((s) => s.id === run.stage)?.n}: ${STAGES.find((s) => s.id === run.stage)?.title}.`
                    : "The backend didn't indicate which stage stopped."
                  : "Stage 7 always needs a person. Reports stay unverified unless the backend says otherwise."}
            </p>
          </div>
          <Banner tone="info" title="No evidence, no report" icon={<Database aria-hidden />}>
            If Hindsight has no related incidents, the backend returns 404 instead of guessing.{" "}
            <Link to="/memory" style={{ textDecoration: "underline" }}>
              Record past incidents
            </Link>{" "}
            first.
          </Banner>
        </div>
      </div>
    </>
  );
}

function Elapsed({ startedAt }: { startedAt: number }) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(t);
  }, []);
  return (
    <span className="elapsed" aria-label="Elapsed time">
      <Sparkles aria-hidden style={{ width: 11, height: 11, marginRight: 5, verticalAlign: -1, color: "#9db2ff" }} />
      {formatDuration(now - startedAt)}
    </span>
  );
}

function errorHint(e: ApiError, stage: StageId | null) {
  if (e.kind === "http" && e.status === 404)
    return (
      <>
        Hindsight found no related history for this description or service filter.{" "}
        <Link to="/memory" style={{ textDecoration: "underline" }}>
          Record related incidents
        </Link>{" "}
        or broaden the description.
      </>
    );
  if (e.kind === "http" && e.status === 503)
    return <>A required service isn't configured or ready on the backend ({stage === "reasoning" ? "Groq key" : "Hindsight bank"}).</>;
  if (e.kind === "http" && e.status === 502)
    return <>The backend reached {stage === "reasoning" ? "Groq" : "Hindsight"}, but that service returned an error.</>;
  if (e.kind === "timeout") return <>The backend may still be processing. Try again, or choose a smaller memory depth.</>;
  return (
    <span className="row">
      <ShieldAlert aria-hidden style={{ width: 13, height: 13 }} /> Nothing was saved as a successful investigation.
    </span>
  );
}
