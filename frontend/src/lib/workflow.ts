import type { HistoryEntry, SucceededEntry } from "./history";
import { isBackendVerified, isStructuredResponse } from "./history";
import { parseReport } from "./report";

/**
 * The 7-stage ResolveIQ incident workflow, mapped 1:1 to what the backend
 * actually does in POST /incidents/investigate (backend/main.py + memory.py).
 *
 * The backend does not stream progress, so stages 2–6 can only be observed
 * as "in flight" together, then "done" together when the response arrives.
 */

export type StageId = "intake" | "recall" | "dedup" | "reasoning" | "hypotheses" | "actions" | "verification";

export type StageOwner = "ResolveIQ API" | "Hindsight" | "Groq" | "Human";

export interface StageDef {
  id: StageId;
  n: number;
  title: string;
  owner: StageOwner;
  description: string;
}

export const STAGES: StageDef[] = [
  { id: "intake", n: 1, title: "Intake", owner: "ResolveIQ API", description: "Incident ID and description are validated by the API." },
  { id: "recall", n: 2, title: "Memory recall", owner: "Hindsight", description: "Semantic recall of related past incidents from the memory bank." },
  { id: "dedup", n: 3, title: "Evidence dedup", owner: "ResolveIQ API", description: "Exact duplicate memory records are removed before reasoning." },
  { id: "reasoning", n: 4, title: "AI reasoning", owner: "Groq", description: "The model analyses only the recalled evidence." },
  { id: "hypotheses", n: 5, title: "Root-cause hypotheses", owner: "Groq", description: "Probable cause with a Low / Medium / High confidence label." },
  { id: "actions", n: 6, title: "Ranked actions", owner: "Groq", description: "Prioritised investigation steps. Nothing is executed." },
  { id: "verification", n: 7, title: "Human verification", owner: "Human", description: "A person confirms the fix. Only the backend can mark it verified." },
];

/**
 * idle      – nothing has happened yet
 * active    – request in flight; backend is working (no finer granularity available)
 * done      – completed, per a real response
 * failed    – the backend error points to this stage
 * skipped   – never reached because an earlier stage failed
 * awaiting  – needs a human (stage 7 only)
 * verified  – backend returned production_resolution_verified: true (stage 7 only)
 */
export type StageStatus = "idle" | "active" | "done" | "failed" | "skipped" | "awaiting" | "verified";

const ORDER = STAGES.map((s) => s.id);

/** Which stage a backend error belongs to, based on the real status + message. */
export function failedStageFor(error: { status: number | null; message: string; title?: string }): StageId | null {
  const msg = error.message.toLowerCase();
  if (error.status === null) {
    if (/reach|unreachable|uvicorn/.test(msg)) return "intake";
    return null; // timeout / cancelled: we can't know where it stopped
  }
  if (error.status === 422) return "intake";
  if (error.status === 404) return "recall"; // "No relevant historical evidence found in Hindsight."
  if (/groq/.test(msg)) return "reasoning";
  if (/hindsight|recall|memory bank/.test(msg)) return "recall";
  return null;
}

export type StageMap = Record<StageId, StageStatus>;

export function statusesForRun(
  run: { phase: "idle" } | { phase: "running" } | { phase: "failed"; stage: StageId | null } | { phase: "done"; verified: boolean },
): StageMap {
  const map = Object.fromEntries(ORDER.map((id) => [id, "idle"])) as StageMap;
  if (run.phase === "idle") return map;
  if (run.phase === "running") {
    map.intake = "done";
    for (const id of ["recall", "dedup", "reasoning", "hypotheses", "actions"] as const) map[id] = "active";
    return map;
  }
  if (run.phase === "done") {
    for (const id of ORDER) map[id] = "done";
    map.verification = run.verified ? "verified" : "awaiting";
    return map;
  }
  // failed
  if (!run.stage) {
    map.intake = "done";
    for (const id of ORDER.slice(1)) map[id] = "skipped";
    return map;
  }
  const idx = ORDER.indexOf(run.stage);
  ORDER.forEach((id, i) => {
    map[id] = i < idx ? "done" : i === idx ? "failed" : "skipped";
  });
  return map;
}

/** Aggregated, real per-stage numbers for the dashboard pipeline. */
export interface StageAggregate {
  submitted: number;
  failuresByStage: Partial<Record<StageId, number>>;
  unattributedFailures: number;
  runsWithEvidence: number;
  evidenceRecalled: number;
  completed: number;
  withStatedConfidence: number;
  rankedActions: number;
  verified: number;
  awaitingVerification: number;
}

const parsedCache = new Map<string, { confidence: boolean; actions: number }>();

function parsedSummary(e: SucceededEntry) {
  let v = parsedCache.get(e.id);
  if (!v) {
    if (isStructuredResponse(e.response)) {
      const r = e.response as any; // InvestigateResult
      v = { confidence: r.overall_confidence != null, actions: r.actions?.length ?? 0 };
    } else {
      const r = parseReport(e.response.investigation);
      v = { confidence: r.confidence != null, actions: r.actions.length };
    }
    parsedCache.set(e.id, v);
  }
  return v;
}

export function aggregateStages(history: HistoryEntry[]): StageAggregate {
  const agg: StageAggregate = {
    submitted: history.length,
    failuresByStage: {},
    unattributedFailures: 0,
    runsWithEvidence: 0,
    evidenceRecalled: 0,
    completed: 0,
    withStatedConfidence: 0,
    rankedActions: 0,
    verified: 0,
    awaitingVerification: 0,
  };
  for (const e of history) {
    if (e.outcome === "failed") {
      const stage = failedStageFor(e.error);
      if (stage) agg.failuresByStage[stage] = (agg.failuresByStage[stage] ?? 0) + 1;
      else agg.unattributedFailures++;
      continue;
    }
    agg.completed++;
    agg.evidenceRecalled += e.response.evidence_count;
    if (e.response.evidence_count > 0) agg.runsWithEvidence++;
    const p = parsedSummary(e);
    if (p.confidence) agg.withStatedConfidence++;
    agg.rankedActions += p.actions;
    if (isBackendVerified(e)) agg.verified++;
    else agg.awaitingVerification++;
  }
  return agg;
}