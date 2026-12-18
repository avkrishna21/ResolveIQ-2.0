import { useMemo, useState, type ReactNode } from "react";
import { Link, useNavigate, useParams } from "react-router";
import {
  ArrowLeft,
  Check,
  ChevronRight,
  CircleHelp,
  ClipboardList,
  Copy,
  Database,
  FileText,
  FlaskConical,
  Gauge,
  ListOrdered,
  RefreshCw,
  SearchX,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Star,
  ThumbsUp,
  TriangleAlert,
  UserCheck,
  Wrench,
  X,
} from "lucide-react";
import type { EvidenceRecord, InvestigateResult, LegacyInvestigateResult } from "../api/types";
import { ActionTable } from "../components/domain/ActionTable";
import { ConfidenceChip } from "../components/domain/ConfidenceChip";
import { ConfidenceMeter } from "../components/domain/ConfidenceMeter";
import { EnvText, hasEnvLabel } from "../components/domain/EnvText";
import { EvidenceCard } from "../components/domain/EvidenceCard";
import { HypothesisCard } from "../components/domain/HypothesisCard";
import { Pipeline } from "../components/domain/Pipeline";
import { Provenance } from "../components/domain/Provenance";
import { SeverityBadge, StatusBadge } from "../components/domain/SeverityBadge";
import { VerificationBadge } from "../components/domain/VerificationBadge";
import { PageHeader } from "../components/layout/PageHeader";
import { Badge } from "../components/ui/Badge";
import { Banner } from "../components/ui/Banner";
import { Button } from "../components/ui/Button";
import { Card } from "../components/ui/Card";
import { EmptyState } from "../components/ui/EmptyState";
import { Markdown } from "../components/ui/Markdown";
import { historyStore, useHistory, type FailedEntry, type SucceededEntry, isStructuredResponse, isBackendVerified, getOverallConfidence } from "../lib/history";
import { formatDateTime, formatDuration, pluralize } from "../lib/format";
import { groupByIncident, isEnvironmentField, mentionsFailedFix, parseFactText, sourceIncidentId, typeBreakdown } from "../lib/memory";
import { parseReport, type FailedFixItem, type ReportSection } from "../lib/report";
import { failedStageFor, statusesForRun, type StageId } from "../lib/workflow";

export function ReportPage() {
  const { id = "" } = useParams();
  useHistory(); // re-render if history changes (e.g. deleted in another tab)
  const entry = historyStore.get(id);
  const navigate = useNavigate();

  if (!entry) {
    return (
      <Card>
        <EmptyState
          icon={<SearchX aria-hidden />}
          title="Investigation not found"
          actions={
            <Button icon={<ArrowLeft aria-hidden />} onClick={() => navigate("/history")}>
              Back to history
            </Button>
          }
        >
          Reports are stored in this browser's local storage. This one may have been cleared, or it was run in another
          browser.
        </EmptyState>
      </Card>
    );
  }

  return entry.outcome === "failed" ? <FailedReport entry={entry} /> : <SucceededReport entry={entry} />;
}

function rerunUrl(req: SucceededEntry["request"]) {
  const p = new URLSearchParams({ incident: req.incident_id, q: req.query });
  if (req.service) p.set("service", req.service);
  if (req.max_tokens) p.set("depth", String(req.max_tokens));
  return `/investigate?${p}`;
}

function BackLink() {
  return (
    <Link to="/history" className="btn btn--ghost btn--sm" style={{ marginLeft: -10, marginBottom: 8 }}>
      <ArrowLeft aria-hidden /> History
    </Link>
  );
}

/* ====================================================================== */

function FailedReport({ entry }: { entry: FailedEntry }) {
  const navigate = useNavigate();
  const stage = failedStageFor(entry.error);
  return (
    <>
      <div>
        <BackLink />
        <PageHeader
          eyebrow={<span className="mono">{entry.request.incident_id}</span>}
          title="Investigation failed"
          description={entry.request.query}
          actions={
            <Button variant="primary" icon={<RefreshCw aria-hidden />} onClick={() => navigate(rerunUrl(entry.request))}>
              Try again
            </Button>
          }
        />
      </div>
      <Banner
        tone="error"
        title={
          <>
            {entry.error.title}
            {entry.error.status != null && (
              <Badge tone="red" square>
                HTTP {entry.error.status}
              </Badge>
            )}
          </>
        }
      >
        <span className="mono" style={{ fontSize: 12 }}>
          {entry.error.message}
        </span>
      </Banner>
      <Card title="Where it stopped" icon={<Sparkles aria-hidden />}>
        <Pipeline statuses={statusesForRun({ phase: "failed", stage })} compact />
      </Card>
      <Card title="Request" icon={<FileText aria-hidden />}>
        <RunDetails entry={entry} />
      </Card>
    </>
  );
}

/* ====================================================================== */

function SucceededReport({ entry }: { entry: SucceededEntry }) {
  const { request, response } = entry;
  const isStructured = isStructuredResponse(response);
  const verified = isBackendVerified(entry);
  const overallConfidence = getOverallConfidence(response);
  const navigate = useNavigate();

  // Parse legacy format if needed
  const parsedReport = useMemo(() => {
    if (isStructured) return null;
    return parseReport((response as LegacyInvestigateResult).investigation);
  }, [response, isStructured]);

  const s = parsedReport?.byKey;
  const structuredResponse = isStructured ? (response as InvestigateResult) : null;

  const handled = new Set<ReportSection["key"]>(["summary", "rootCause", "confidence", "actions", "missing", "verification", "failedFixes", "evidence"]);
  const extra = parsedReport && s ? parsedReport.sections.filter((x) => !handled.has(x.key) || x !== s[x.key]) : [];
  const hindsightFailedFixes = response.evidence.filter((r) => mentionsFailedFix(r.text));
  const perHypothesis = parsedReport ? parsedReport.hypotheses.filter((h) => h.confidence) : [];

  // Get hypotheses and actions from either format
  const hypotheses = isStructured ? structuredResponse!.hypotheses : parsedReport?.hypotheses ?? [];
  const actions = isStructured ? structuredResponse!.actions : parsedReport?.actionItems ?? [];
  const failedFixes = isStructured ? structuredResponse!.failed_fixes : parsedReport?.failedFixItems ?? [];
  const missingInfo = isStructured ? structuredResponse!.missing_information : parsedReport?.missing ?? [];
  const mostLikely = isStructured ? structuredResponse!.most_likely_hypothesis : parsedReport?.mostLikely ?? null;
  const investigationText = isStructured ? structuredResponse!.investigation_text : (response as LegacyInvestigateResult).investigation;
  const aiLatencyMs = isStructured ? structuredResponse!.ai_latency_ms : 0;

  const stageMetrics: Partial<Record<StageId, ReactNode>> = {
    intake: <span className="mono">{response.incident_id}</span>,
    recall: (
      <>
        <b>{response.evidence_count}</b> records
      </>
    ),
    dedup: <span className="faint">Applied</span>,
    reasoning: isStructured ? (
      <>
        {aiLatencyMs > 0 && <span className="mono">{aiLatencyMs}ms AI</span>}
        <span className="faint"> · </span>
      </>
    ) : null,
    hypotheses: hypotheses.length ? (
      <>
        <b>{hypotheses.length}</b> hypothes{hypotheses.length === 1 ? "is" : "es"}
      </>
    ) : (
      <span className="faint">See report</span>
    ),
    actions: actions.length ? (
      <>
        <b>{actions.length}</b> ranked
      </>
    ) : (
      <span className="faint">See report</span>
    ),
    verification: verified ? <>Backend confirmed</> : <span style={{ color: "var(--amber)" }}>Human required</span>,
  };

  return (
    <>
      <div>
        <BackLink />
        <PageHeader
          eyebrow={
            <>
              <span className="mono">{response.incident_id}</span>
              <ChevronRight aria-hidden style={{ width: 12, height: 12 }} />
              <span>AI investigation report</span>
            </>
          }
          title={<span style={{ display: "block", maxWidth: 860 }}>{request.query}</span>}
          actions={
            <>
              <CopyButton text={investigationText} />
              <Button icon={<RefreshCw aria-hidden />} onClick={() => navigate(rerunUrl(request))}>
                Re-run
              </Button>
            </>
          }
        />
        <div className="row" style={{ marginTop: 14 }}>
          <VerificationBadge verified={verified} />
          {request.service && <Badge square>{request.service}</Badge>}
          <span className="xsmall faint">
            {formatDateTime(entry.createdAt)} · {formatDuration(entry.durationMs)}
          </span>
        </div>
      </div>

      <Verdict
        hypotheses={hypotheses}
        overallConfidence={overallConfidence}
        mostLikely={mostLikely}
        evidenceCount={response.evidence_count}
        verified={verified}
      />

      {verified ? (
        <Banner tone="success" icon={<ShieldCheck aria-hidden />} title="Production resolution verified by backend">
          The backend returned <code>production_verified: true</code> for this investigation.
        </Banner>
      ) : (
        <Banner tone="warning" icon={<ShieldAlert aria-hidden />} title="Production resolution not verified">
          The backend returned <code>production_verified: false</code>. Everything below is a proposal until a
          human confirms it. Nothing has been changed or executed in any environment.
        </Banner>
      )}

      <Card title="Workflow for this run" icon={<Sparkles aria-hidden />}>
        <Pipeline statuses={statusesForRun({ phase: "done", verified })} metrics={stageMetrics} compact />
      </Card>

      <div className="legend-bar" role="note">
        <span className="legend-bar__item">
          <Provenance kind="evidence" /> <span>Stored memory, returned verbatim by Hindsight</span>
        </span>
        <span className="legend-bar__item">
          <Provenance kind="hypothesis" /> <span>Written by the Groq model, not verified</span>
        </span>
        <span className="legend-bar__item">
          <mark className="env-flag">production</mark> <span>Environment label, unverified</span>
        </span>
      </div>

      {!isStructured && (
        <Banner tone="info" title="Showing the full report">
          The model's answer didn't follow the expected section layout, so it is shown as written.
        </Banner>
      )}

      <div className="grid grid--main-side">
        <div className="stack stack--lg">
          {isStructured ? (
            <>
              {structuredResponse && structuredResponse.hypotheses.length > 0 && (
                <section className="report-section" aria-labelledby="hyp-title">
                  <div className="report-section__head">
                    <div>
                      <Provenance kind="hypothesis" />
                      <h2 id="hyp-title" className="report-section__title">
                        <FlaskConical aria-hidden />
                        {structuredResponse.hypotheses.length > 1 ? `Root-cause hypotheses (${structuredResponse.hypotheses.length})` : "Probable root cause"}
                      </h2>
                    </div>
                    <span className="stamp">
                      <FlaskConical aria-hidden /> Hypothesis · not confirmed
                    </span>
                  </div>
                  <div className="stack">
                    {structuredResponse.hypotheses.map((h, i) => (
                      <StructuredHypothesisCard
                        key={i}
                        h={h}
                        index={i}
                        total={structuredResponse!.hypotheses.length}
                        mostLikely={!!structuredResponse!.most_likely_hypothesis && h.label === structuredResponse!.most_likely_hypothesis}
                      />
                    ))}
                  </div>
                </section>
              )}

              {structuredResponse && (structuredResponse.failed_fixes.length > 0 || hindsightFailedFixes.length > 0) && (
                <StructuredFailedFixes
                  records={hindsightFailedFixes}
                  items={structuredResponse.failed_fixes}
                />
              )}

              <Card
                eyebrow={<Provenance kind="hypothesis" />}
                title="Ranked recommended actions"
                icon={<ListOrdered aria-hidden />}
                subtitle="In the model's original priority order. Proposals only: none of these has been executed."
                actions={<Badge>Not executed</Badge>}
              >
                {actions.length > 0 ? (
                  <ActionTable
                    items={actions.map((a) => ({
                      priority: a.priority,
                      action: a.action,
                      rationale: a.rationale,
                      extra: "extra_fields" in a
                        ? Object.entries(a.extra_fields).map(([name, value]) => ({ name, value: String(value) }))
                        : a.extra.map(e => ({ name: e.name, value: e.value })),
                    }))}
                  />
                ) : (
                  <p className="small faint">The model did not include recommended actions.</p>
                )}
              </Card>

              {missingInfo.length > 0 && (
                <Card variant="warning" eyebrow={<Provenance kind="unverified" label="Evidence gaps" />} title="Missing information" icon={<CircleHelp aria-hidden />}>
                  <ul className="gap-list">
                    {missingInfo.map((m, i) => (
                      <li key={i}>
                        <CircleHelp aria-hidden />
                        <Markdown compact>{m}</Markdown>
                      </li>
                    ))}
                  </ul>
                </Card>
              )}
            </>
          ) : (
            <>
              {s?.summary && (
                <Card variant="hypothesis" eyebrow={<Provenance kind="hypothesis" />} title="Incident summary" icon={<ClipboardList aria-hidden />}>
                  <Markdown>{s.summary.body}</Markdown>
                </Card>
              )}

              <section className="report-section" aria-labelledby="hyp-title">
                <div className="report-section__head">
                  <div>
                    <Provenance kind="hypothesis" />
                    <h2 id="hyp-title" className="report-section__title">
                      <FlaskConical aria-hidden />
                      {hypotheses.length > 1 ? `Root-cause hypotheses (${hypotheses.length})` : "Probable root cause"}
                    </h2>
                  </div>
                  <span className="stamp">
                    <FlaskConical aria-hidden /> Hypothesis · not confirmed
                  </span>
                </div>
                {hypotheses.length > 0 ? (
                  <div className="stack">
                    {hypotheses.map((h, i) => (
                      <HypothesisCard
                        key={i}
                        h={h}
                        index={i}
                        total={hypotheses.length}
                        mostLikely={!!mostLikely && h.label === mostLikely}
                      />
                    ))}
                    {parsedReport?.rootCauseNotes && (
                      <div className="model-note">
                        <span className="model-note__label">Model notes</span>
                        <Markdown compact>{parsedReport.rootCauseNotes}</Markdown>
                      </div>
                    )}
                  </div>
                ) : (
                  <p className="small faint">The model did not include a root-cause section.</p>
                )}
              </section>

              {(hindsightFailedFixes.length > 0 || failedFixes.length > 0 || s?.failedFixes) && (
                <FailedFixes
                  records={hindsightFailedFixes}
                  items={isStructured ? failedFixes as any : failedFixes}
                  section={s?.failedFixes}
                />
              )}

              <Card
                eyebrow={<Provenance kind="hypothesis" />}
                title="Ranked recommended actions"
                icon={<ListOrdered aria-hidden />}
                subtitle="In the model's original priority order. Proposals only: none of these has been executed."
                actions={<Badge>Not executed</Badge>}
              >
                {isStructured ? (
                  actions.length > 0 ? (
                    <ActionTable
                      items={actions.map((a) => ({
                        priority: a.priority,
                        action: a.action,
                        rationale: a.rationale,
                        extra: "extra_fields" in a
                          ? Object.entries(a.extra_fields).map(([name, value]) => ({ name, value: String(value) }))
                          : a.extra.map(e => ({ name: e.name, value: e.value })),
                      }))}
                    />
                  ) : (
                    <p className="small faint">The model did not include recommended actions.</p>
                  )
                ) : (
                  actions.length > 0 ? (
                    <ActionTable items={actions as any} />
                  ) : s?.actions ? (
                    <Markdown>{s.actions.body}</Markdown>
                  ) : (
                    <p className="small faint">The model did not include recommended actions.</p>
                  )
                )}
              </Card>

              {missingInfo.length > 0 && (
                <Card variant="warning" eyebrow={<Provenance kind="unverified" label="Evidence gaps" />} title="Missing information" icon={<CircleHelp aria-hidden />}>
                  <ul className="gap-list">
                    {missingInfo.map((m, i) => (
                      <li key={i}>
                        <CircleHelp aria-hidden />
                        <Markdown compact>{m}</Markdown>
                      </li>
                    ))}
                  </ul>
                </Card>
              )}
            </>
          )}

          <MemorySection entry={entry} modelEvidence={s?.evidence} />

          {isStructured ? null : (
            <>
              {parsedReport && extra.length > 0 && (
                <details className="disclosure">
                  <summary>
                    <ChevronRight className="chev" aria-hidden /> Additional notes from the model ({extra.length})
                  </summary>
                  <div className="disclosure__body stack">
                    {extra.map((x, i) => (
                      <div key={i}>
                        {x.heading && (
                          <div className="small" style={{ fontWeight: 600, marginBottom: 6 }}>
                            {x.heading}
                          </div>
                        )}
                        <Markdown>{x.body}</Markdown>
                      </div>
                    ))}
                  </div>
                </details>
              )}

              <details className="disclosure">
                <summary>
                  <ChevronRight className="chev" aria-hidden /> Full model output (unparsed)
                </summary>
                <div className="disclosure__body">
                  <Markdown>{investigationText}</Markdown>
                </div>
              </details>
            </>
          )}
        </div>

        <div className="stack sticky-side">
          <Card eyebrow={<Provenance kind="hypothesis" />} title="Confidence" icon={<Gauge aria-hidden />}>
            <div className="stack">
              <div>
                <div className="side-label">Overall</div>
                {overallConfidence ? (
                  <ConfidenceMeter level={overallConfidence as "High" | "Medium" | "Low"} />
                ) : isStructured ? (
                  <p className="small muted">The model did not state an overall confidence.</p>
                ) : (
                  <p className="small muted">The model did not state an overall confidence.</p>
                )}
              </div>
              {perHypothesis.length > 0 && (
                <>
                  <hr className="divider" />
                  <div>
                    <div className="side-label">Per hypothesis</div>
                    <ul className="conf-list">
                      {perHypothesis.map((h, i) => (
                        <li key={i}>
                          <span className="conf-list__label mono">{h.label ?? i + 1}</span>
                          <span className="conf-list__title">{h.title}</span>
                          <ConfidenceChip level={h.confidence!} />
                        </li>
                      ))}
                    </ul>
                  </div>
                </>
              )}
              {s?.confidence && (
                <>
                  <hr className="divider" />
                  <div>
                    <div className="side-label">Model's reasoning</div>
                    <Markdown compact>{s.confidence.body}</Markdown>
                  </div>
                </>
              )}
              <p className="xsmall faint">Labels are copied from the model's text. ResolveIQ never averages or infers confidence.</p>
            </div>
          </Card>

          <VerificationPanel verified={verified} statement={s?.verification} />

          <Card title="Run details" icon={<FileText aria-hidden />}>
            <RunDetails entry={entry} />
          </Card>
        </div>
      </div>
    </>
  );
}

/* ---------------- Structured Hypothesis Card ---------------- */

interface StructuredHypothesisCardProps {
  h: {
    label: string | null;
    title: string;
    body: string | null;
    supporting_evidence: string | null;
    refuting_evidence: string | null;
    confidence: string | null;
    confidence_raw: string | null;
    extra_fields: Record<string, string>;
  };
  index: number;
  total: number;
  mostLikely: boolean;
}

function StructuredHypothesisCard({ h, index, total, mostLikely }: StructuredHypothesisCardProps) {
  const label = h.label ?? (total > 1 ? String(index + 1) : null);
  const confidence = h.confidence as "High" | "Medium" | "Low" | null;
  return (
    <article className={`hyp${mostLikely ? " hyp--top" : ""}`}>
      <header className="hyp__head">
        <div className="hyp__titlewrap">
          {label ? (
            <span className="hyp__label" aria-label={`Hypothesis ${label}`}>
              {label}
            </span>
          ) : (
            <span className="hyp__label hyp__label--icon" aria-hidden>
              <FlaskConical />
            </span>
          )}
          <div style={{ minWidth: 0 }}>
            {h.title && (
              <h3 className="hyp__title">
                <Markdown compact>{h.title}</Markdown>
              </h3>
            )}
            {mostLikely && (
              <Badge tone="violet" icon={<Star aria-hidden />} title="The model explicitly named this hypothesis as most likely">
                Model's most likely
              </Badge>
            )}
          </div>
        </div>
        <div className="hyp__conf">
          <span className="hyp__conf-label">Confidence</span>
          {confidence ? (
            <ConfidenceChip level={confidence} />
          ) : h.confidence_raw ? (
            <span className="small muted" title="The model's wording was not a single Low / Medium / High label">
              {h.confidence_raw}
            </span>
          ) : (
            <span className="conf-chip is-none">Not stated</span>
          )}
        </div>
      </header>

      {h.body && (
        <div className="hyp__body">
          <Markdown>{h.body}</Markdown>
        </div>
      )}

      {(h.supporting_evidence || h.refuting_evidence) && (
        <div className="hyp__grid">
          <section className="hyp__col hyp__col--for">
            <h4>
              <ThumbsUp aria-hidden /> Supporting evidence <span className="faint">(as cited by model)</span>
            </h4>
            {h.supporting_evidence ? <Markdown compact>{h.supporting_evidence}</Markdown> : <p className="small faint">None stated.</p>}
          </section>
          <section className="hyp__col hyp__col--against">
            <h4>
              <CircleHelp aria-hidden /> Refuting or missing evidence
            </h4>
            {h.refuting_evidence ? <Markdown compact>{h.refuting_evidence}</Markdown> : <p className="small faint">None stated.</p>}
          </section>
        </div>
      )}

      {Object.keys(h.extra_fields).length > 0 && (
        <dl className="kv hyp__extra">
          {Object.entries(h.extra_fields).map(([name, value]) => (
            <div key={name} style={{ display: "contents" }}>
              <dt>{name}</dt>
              <dd>
                <Markdown compact>{value}</Markdown>
              </dd>
            </div>
          ))}
        </dl>
      )}
    </article>
  );
}

/* ---------------- Structured Failed Fixes ---------------- */

function StructuredFailedFixes({ records, items }: { records: EvidenceRecord[]; items: any[] }) {
  const memorySources = new Set(records.map((r) => sourceIncidentId(r)).filter((x): x is string => !!x));
  return (
    <section className="failed-fixes" aria-labelledby="ff-title">
      <div className="failed-fixes__head">
        <h2 id="ff-title" className="failed-fixes__title">
          <Wrench aria-hidden /> Previously failed fixes
        </h2>
        <Badge tone="red" icon={<X aria-hidden />}>
          Did not resolve before
        </Badge>
      </div>
      <div className="failed-fixes__body">
        {records.length > 0 && (
          <div className="ff-group">
            <div className="ff-group__head">
              <Provenance kind="evidence" label="Historical failed fix from Hindsight" />
              <span className="xsmall faint">Stored memory, quoted verbatim. Not an AI conclusion.</span>
            </div>
            {records.map((r) => {
              const src = sourceIncidentId(r);
              const { core, fields } = parseFactText(r.text);
              return (
                <figure key={r.id} className="ff-memory">
                  <blockquote>
                    <EnvText text={core} />
                  </blockquote>
                  <figcaption>
                    {src ? (
                      <span>
                        Source incident <span className="mono evidence__id">{src}</span>
                      </span>
                    ) : (
                      <span>No source document</span>
                    )}
                    {fields.map((f, i) => (
                      <span key={i} className={isEnvironmentField(f.name) ? "env-inline" : undefined}>
                        {f.name}: {f.value}
                        {isEnvironmentField(f.name) && <em> (unverified)</em>}
                      </span>
                    ))}
                    <span className="mono" title={`Hindsight memory id: ${r.id}`}>
                      {r.id.slice(0, 8)}
                    </span>
                  </figcaption>
                </figure>
              );
            })}
            <span className="xsmall faint">Found by matching failed-fix wording in the stored text.</span>
          </div>
        )}

        {items.length > 0 && (
          <div className="ff-group ff-group--ai">
            <div className="ff-group__head">
              <Provenance kind="hypothesis" label="Failed fixes listed by Groq" />
              <span className="xsmall faint">The model's reading of the evidence.</span>
            </div>
            {items.map((f, i) => {
              const corroborated = !!f.source_incident_id && memorySources.has(f.source_incident_id);
              return (
                <div key={i} className="failed-fixes__item">
                  <span className="failed-fixes__x">
                    <X aria-hidden />
                  </span>
                  <div style={{ minWidth: 0 }}>
                    <Markdown compact>{f.fix_description}</Markdown>
                    {f.outcome && (
                      <div className="small muted" style={{ marginTop: 2 }}>
                        <Markdown compact>{f.outcome}</Markdown>
                      </div>
                    )}
                    <div className="row" style={{ marginTop: 6 }}>
                      {f.source_incident_id && (
                        <Badge square>
                          <span className="mono">{f.source_incident_id}</span>
                        </Badge>
                      )}
                      {corroborated ? (
                        <Badge tone="blue" square icon={<Database aria-hidden />} title="A stored Hindsight memory from the same incident mentions a failed fix">
                          Matches stored memory
                        </Badge>
                      ) : (
                        <span className="xsmall faint">No matching stored memory found</span>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
        {records.length > 0 && items.length === 0 && (
          <p className="xsmall faint">The model did not list failed fixes separately.</p>
        )}
      </div>
    </section>
  );
}

/* ---------------- Verdict strip ---------------- */

interface VerdictProps {
  hypotheses: any[];
  overallConfidence: string | null;
  mostLikely: string | null;
  evidenceCount: number;
  verified: boolean;
}

function Verdict({ hypotheses, overallConfidence, mostLikely, evidenceCount, verified }: VerdictProps) {
  const per = hypotheses.filter((h) => h.confidence);
  return (
    <div className="verdict" role="group" aria-label="Report summary">
      <div className="verdict__cell">
        <span className="verdict__label">
          <Gauge aria-hidden /> Model confidence
        </span>
        {overallConfidence ? (
          <>
            <span className="verdict__value">{overallConfidence}</span>
            <span className="verdict__hint">Overall, as stated by the model</span>
          </>
        ) : per.length > 0 ? (
          <>
            <span className="verdict__per">
              {hypotheses.map((h, i) =>
                h.confidence ? (
                  <span key={i} className="verdict__per-item">
                    <span className="mono">{h.label ?? i + 1}</span>
                    <ConfidenceChip level={h.confidence} />
                  </span>
                ) : null,
              )}
            </span>
            <span className="verdict__hint">Per hypothesis · no overall stated</span>
          </>
        ) : (
          <>
            <span className="verdict__value faint">—</span>
            <span className="verdict__hint">Not stated by model</span>
          </>
        )}
      </div>
      <div className="verdict__cell">
        <span className="verdict__label">
          <FlaskConical aria-hidden /> Hypotheses
        </span>
        <span className="verdict__value">{hypotheses.length || "—"}</span>
        <span className="verdict__hint">{mostLikely ? `Model's most likely: ${mostLikely}` : "None marked most likely"}</span>
      </div>
      <div className="verdict__cell">
        <span className="verdict__label">
          <Database aria-hidden /> Recalled evidence
        </span>
        <span className="verdict__value">{evidenceCount}</span>
        <span className="verdict__hint">Stored records from Hindsight</span>
      </div>
      <div className={`verdict__cell ${verified ? "verdict__cell--ok" : "verdict__cell--warn"}`}>
        <span className="verdict__label">
          {verified ? <ShieldCheck aria-hidden /> : <ShieldAlert aria-hidden />} Production status
        </span>
        <span className="verdict__value">{verified ? "Verified" : "Unverified"}</span>
        <span className="verdict__hint">{verified ? "Confirmed by backend" : "Human verification required"}</span>
      </div>
    </div>
  );
}

/* ---------------- Failed fixes (legacy) ---------------- */

function FailedFixes({ records, items, section }: { records: EvidenceRecord[]; items: FailedFixItem[]; section?: ReportSection }) {
  const memorySources = new Set(records.map((r) => sourceIncidentId(r)).filter((x): x is string => !!x));
  return (
    <section className="failed-fixes" aria-labelledby="ff-title">
      <div className="failed-fixes__head">
        <h2 id="ff-title" className="failed-fixes__title">
          <Wrench aria-hidden /> Previously failed fixes
        </h2>
        <Badge tone="red" icon={<X aria-hidden />}>
          Did not resolve before
        </Badge>
      </div>
      <div className="failed-fixes__body">
        {records.length > 0 && (
          <div className="ff-group">
            <div className="ff-group__head">
              <Provenance kind="evidence" label="Historical failed fix from Hindsight" />
              <span className="xsmall faint">Stored memory, quoted verbatim. Not an AI conclusion.</span>
            </div>
            {records.map((r) => {
              const src = sourceIncidentId(r);
              const { core, fields } = parseFactText(r.text);
              return (
                <figure key={r.id} className="ff-memory">
                  <blockquote>
                    <EnvText text={core} />
                  </blockquote>
                  <figcaption>
                    {src ? (
                      <span>
                        Source incident <span className="mono evidence__id">{src}</span>
                      </span>
                    ) : (
                      <span>No source document</span>
                    )}
                    {fields.map((f, i) => (
                      <span key={i} className={isEnvironmentField(f.name) ? "env-inline" : undefined}>
                        {f.name}: {f.value}
                        {isEnvironmentField(f.name) && <em> (unverified)</em>}
                      </span>
                    ))}
                    <span className="mono" title={`Hindsight memory id: ${r.id}`}>
                      {r.id.slice(0, 8)}
                    </span>
                  </figcaption>
                </figure>
              );
            })}
            <span className="xsmall faint">Found by matching failed-fix wording in the stored text.</span>
          </div>
        )}

        {(items.length > 0 || section) && (
          <div className="ff-group ff-group--ai">
            <div className="ff-group__head">
              <Provenance kind="hypothesis" label="Failed fixes listed by Groq" />
              <span className="xsmall faint">The model's reading of the evidence.</span>
            </div>
            {items.length > 0 ? (
              items.map((f: any, i) => {
                // Handle both legacy (fix/incident) and structured (fix_description/source_incident_id) formats
                const fixDesc = "fix" in f ? f.fix : f.fix_description;
                const sourceIncident = "incident" in f ? f.incident : f.source_incident_id;
                const outcome = f.outcome;
                const corroborated = !!sourceIncident && memorySources.has(sourceIncident);
                return (
                  <div key={i} className="failed-fixes__item">
                    <span className="failed-fixes__x">
                      <X aria-hidden />
                    </span>
                    <div style={{ minWidth: 0 }}>
                      <Markdown compact>{fixDesc}</Markdown>
                      {outcome && (
                        <div className="small muted" style={{ marginTop: 2 }}>
                          <Markdown compact>{outcome}</Markdown>
                        </div>
                      )}
                      <div className="row" style={{ marginTop: 6 }}>
                        {sourceIncident && (
                          <Badge square>
                            <span className="mono">{sourceIncident}</span>
                          </Badge>
                        )}
                        {corroborated ? (
                          <Badge tone="blue" square icon={<Database aria-hidden />} title="A stored Hindsight memory from the same incident mentions a failed fix">
                            Matches stored memory
                          </Badge>
                        ) : (
                          <span className="xsmall faint">No matching stored memory found</span>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })
            ) : section ? (
              <Markdown>{section.body}</Markdown>
            ) : null}
          </div>
        )}
        {records.length > 0 && items.length === 0 && !section && (
          <p className="xsmall faint">The model did not list failed fixes separately.</p>
        )}
      </div>
    </section>
  );
}

/* ---------------- Verification ---------------- */

function VerificationPanel({ verified, statement }: { verified: boolean; statement?: ReportSection }) {
  return (
    <Card title="Human verification" icon={<UserCheck aria-hidden />} variant={verified ? "default" : "warning"}>
      <div className="stack">
        <ul className="checklist">
          <li>
            <span className="checklist__icon tone-blue">
              <Check aria-hidden />
            </span>
            <span>
              <div className="checklist__label">AI analysis generated</div>
              <div className="checklist__sub">Groq, from recalled evidence</div>
            </span>
            <Badge tone="blue">Done</Badge>
          </li>
          <li>
            <span className={`checklist__icon ${verified ? "tone-green" : "tone-amber"}`}>
              <UserCheck aria-hidden />
            </span>
            <span>
              <div className="checklist__label">Human review of hypotheses</div>
              <div className="checklist__sub">Not tracked by the backend</div>
            </span>
            <Badge tone={verified ? "green" : "amber"}>{verified ? "Done" : "Required"}</Badge>
          </li>
          <li>
            <span className={`checklist__icon ${verified ? "tone-green" : "tone-amber"}`}>
              {verified ? <ShieldCheck aria-hidden /> : <ShieldAlert aria-hidden />}
            </span>
            <span>
              <div className="checklist__label">Production resolution</div>
              <div className="checklist__sub mono">production_verified: {String(verified)}</div>
            </span>
            <VerificationBadge verified={verified} />
          </li>
        </ul>
        {statement && (
          <>
            <hr className="divider" />
            <Provenance kind="hypothesis" label="Model's statement" />
            <Markdown compact>{statement.body}</Markdown>
          </>
        )}
      </div>
    </Card>
  );
}

/* ---------------- Memory ---------------- */

function MemorySection({ entry, modelEvidence }: { entry: SucceededEntry; modelEvidence?: ReportSection }) {
  const evidence = entry.response.evidence;
  const types = typeBreakdown(evidence);
  const groups = useMemo(() => groupByIncident(evidence), [evidence]);
  const order = useMemo(() => new Map(evidence.map((r, i) => [r.id, i])), [evidence]);
  const envCount = evidence.filter((r) => hasEnvLabel(r.text)).length;

  return (
    <Card
      variant="evidence"
      eyebrow={<Provenance kind="evidence" label="Hindsight memory" />}
      title="Recalled historical evidence"
      icon={<Database aria-hidden />}
      subtitle={`${pluralize(evidence.length, "stored record")} returned by Hindsight recall, grouped by source incident. Content and ids are shown as stored; #n is recall order.`}
    >
      <div className="stack">
        <div className="row">
          {types.map(([t, n]) => (
            <Badge key={t} tone="blue" square>
              {t} · {n}
            </Badge>
          ))}
          {envCount > 0 && (
            <Badge tone="amber" square icon={<TriangleAlert aria-hidden />} title="Hindsight-generated environment labels; the original incident data does not confirm them">
              {envCount} with unverified environment label
            </Badge>
          )}
        </div>

        {evidence.length === 0 ? (
          <p className="small faint">No evidence records were returned.</p>
        ) : (
          groups.map((g) => (
            <section key={g.key} className="ev-group" aria-label={g.incidentId ?? "Records without a source document"}>
              <header className="ev-group__head">
                <span className="ev-group__id">
                  <FileText aria-hidden />
                  {g.incidentId ? (
                    <span className="mono">{g.incidentId}</span>
                  ) : (
                    <span>Hindsight observations · no source document</span>
                  )}
                  <span className="faint xsmall">{pluralize(g.records.length, "record")}</span>
                </span>
                <span className="row">
                  {g.service && <Badge square>{g.service}</Badge>}
                  <SeverityBadge severity={g.severity} />
                  <StatusBadge status={g.status} />
                </span>
              </header>
              <div className="ev-group__list">
                {g.records.map((r) => (
                  <EvidenceCard key={r.id} record={r} index={order.get(r.id)} inGroup />
                ))}
              </div>
            </section>
          ))
        )}

        {modelEvidence && (
          <details className="disclosure">
            <summary>
              <ChevronRight className="chev" aria-hidden /> How the model interpreted this evidence
            </summary>
            <div className="disclosure__body stack stack--sm">
              <Provenance kind="hypothesis" />
              <Markdown>{modelEvidence.body}</Markdown>
            </div>
          </details>
        )}
      </div>
    </Card>
  );
}

function RunDetails({ entry }: { entry: SucceededEntry | FailedEntry }) {
  return (
    <dl className="kv">
      <dt>Incident ID</dt>
      <dd className="mono">{entry.request.incident_id}</dd>
      <dt>Service filter</dt>
      <dd className="mono">{entry.request.service ?? <span className="faint">none</span>}</dd>
      <dt>Memory depth</dt>
      <dd className="mono">{entry.request.max_tokens ?? 4096} tokens</dd>
      <dt>Requested</dt>
      <dd>{formatDateTime(entry.createdAt)}</dd>
      <dt>Duration</dt>
      <dd>{formatDuration(entry.durationMs)}</dd>
      <dt>Endpoint</dt>
      <dd className="mono small">POST /incidents/investigate</dd>
    </dl>
  );
}

function CopyButton({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <Button
      icon={copied ? <Check aria-hidden /> : <Copy aria-hidden />}
      onClick={() =>
        navigator.clipboard.writeText(text).then(
          () => {
            setCopied(true);
            setTimeout(() => setCopied(false), 1600);
          },
          () => setCopied(false),
        )
      }
    >
      {copied ? "Copied" : "Copy report"}
    </Button>
  );
}