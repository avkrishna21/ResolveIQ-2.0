import type { EvidenceRecord } from "../api/types";
import type { HistoryEntry } from "./history";

/**
 * Helpers for presenting Hindsight records. Everything here re-organises
 * records exactly as stored. Nothing is generated.
 */

/**
 * Keyword match for memories that talk about a fix that didn't work. This is
 * a text heuristic on the stored record (labelled as such in the UI), not a
 * judgement by the model.
 */
const FAILED_FIX_RE =
  /\b(fail(ed|s)?\s+(fix|attempt|remediation)|did\s*n[o']?t\s+(help|work|resolve|fix)|didn't\s+(help|work|resolve|fix)|ineffective|no\s+effect|unsuccessful|made\s+(it|things)\s+worse|worsened|failed\s+to\s+(resolve|fix))\b/i;

export function mentionsFailedFix(text: string): boolean {
  return FAILED_FIX_RE.test(text);
}

export interface IncidentGroup {
  key: string;
  incidentId: string | null;
  service: string | null;
  severity: string | null;
  status: string | null;
  records: EvidenceRecord[];
  failedFixMentions: number;
  earliest: string | null;
}

export function groupByIncident(records: EvidenceRecord[]): IncidentGroup[] {
  const groups = new Map<string, IncidentGroup>();
  for (const r of records) {
    const m = r.metadata ?? {};
    const id = m.incident_id ?? r.document_id ?? null;
    const key = id ?? `__unlinked`;
    let g = groups.get(key);
    if (!g) {
      g = {
        key,
        incidentId: id,
        service: m.service ?? null,
        severity: m.severity ?? null,
        status: m.status ?? null,
        records: [],
        failedFixMentions: 0,
        earliest: null,
      };
      groups.set(key, g);
    }
    g.records.push(r);
    if (mentionsFailedFix(r.text)) g.failedFixMentions++;
    if (r.occurred_start && (!g.earliest || r.occurred_start < g.earliest)) g.earliest = r.occurred_start;
  }
  // Keep Hindsight's relevance order: groups ordered by their best-ranked record.
  return [...groups.values()];
}

export function typeBreakdown(records: EvidenceRecord[]): [string, number][] {
  const counts = new Map<string, number>();
  for (const r of records) counts.set(r.type ?? "unknown", (counts.get(r.type ?? "unknown") ?? 0) + 1);
  return [...counts.entries()].sort((a, b) => b[1] - a[1]);
}

export interface SeenIncident {
  incidentId: string;
  service: string | null;
  severity: string | null;
  status: string | null;
  timesRecalled: number;
  lastRecalledAt: string;
}

/** Incidents that appeared in evidence across investigations run in this browser. */
export function incidentsSeenInHistory(history: HistoryEntry[]): SeenIncident[] {
  const map = new Map<string, SeenIncident>();
  for (const e of history) {
    if (e.outcome !== "succeeded") continue;
    const seenThisRun = new Set<string>();
    for (const r of e.response.evidence) {
      const m = r.metadata ?? {};
      const id = m.incident_id ?? r.document_id;
      if (!id || seenThisRun.has(id)) continue;
      seenThisRun.add(id);
      const cur = map.get(id);
      if (cur) cur.timesRecalled++;
      else
        map.set(id, {
          incidentId: id,
          service: m.service ?? null,
          severity: m.severity ?? null,
          status: m.status ?? null,
          timesRecalled: 1,
          lastRecalledAt: e.createdAt, // history is newest-first
        });
    }
  }
  return [...map.values()].sort((a, b) => b.timesRecalled - a.timesRecalled || b.lastRecalledAt.localeCompare(a.lastRecalledAt));
}

const SEV_RANK: Record<string, number> = { low: 1, medium: 2, high: 3, critical: 4 };

/** Highest severity among the evidence a run recalled (historical incidents, not the current one). */
export function topRecalledSeverity(records: EvidenceRecord[]): string | null {
  let best: string | null = null;
  for (const r of records) {
    const s = r.metadata?.severity?.toLowerCase();
    if (s && (SEV_RANK[s] ?? 0) > (SEV_RANK[best ?? ""] ?? 0)) best = s;
  }
  return best;
}

/* ------------------------------------------------------------------ */
/* Record text: fields, environment labels, mentioned incidents        */
/* ------------------------------------------------------------------ */

export interface FactParts {
  /** The statement itself, verbatim. */
  core: string;
  /** Hindsight-appended " | Name: value" fields, verbatim and in order. */
  fields: { name: string; value: string }[];
}

/** Splits "statement | When: 2026-12-17 | Where: production" without dropping anything. */
export function parseFactText(text: string): FactParts {
  const parts = text.split(/\s+\|\s+/);
  const fields: FactParts["fields"] = [];
  const coreParts: string[] = [];
  for (const [i, p] of parts.entries()) {
    const m = /^([A-Z][A-Za-z ]{1,20}):\s*(.*)$/.exec(p);
    if (i > 0 && m) fields.push({ name: m[1]!, value: m[2]!.trim() });
    else coreParts.push(p);
  }
  return { core: coreParts.join(" | ").trim(), fields };
}

// Deliberately specific words only ("test"/"stage" are too generic to flag).
const ENV_WORDS = ["production", "prod", "staging", "pre-production", "preprod", "pre-prod", "development", "dev", "qa", "uat", "sandbox"];
const ENV_PATTERN = `\\b(${ENV_WORDS.map((w) => w.replace("-", "\\-")).join("|")})\\b`;
/** Fresh regex each call (a shared /g regex keeps lastIndex state between .test calls). */
export const envRegex = () => new RegExp(ENV_PATTERN, "gi");

/** Hindsight appends the environment as a "Where:" field. */
export function isEnvironmentField(name: string): boolean {
  return /^(where|environment|env)$/i.test(name.trim());
}

/**
 * An environment label is confirmed only if the ORIGINAL incident data said so.
 * The backend's IncidentIn model has no environment field, so today this is
 * only true if the stored metadata explicitly carries a matching one.
 */
export function environmentConfirmed(record: EvidenceRecord, label: string): boolean {
  const env = record.metadata?.environment;
  return !!env && env.trim().toLowerCase() === label.trim().toLowerCase();
}

/** Incident ids mentioned in the stored text (used when a record has no source document). */
export function mentionedIncidentIds(text: string): string[] {
  return [...new Set([...text.matchAll(/\b([A-Z]{2,6})[‐-―−-](\d{2,})\b/g)].map((m) => `${m[1]}-${m[2]}`))];
}

/** Source incident id from metadata / document id only (never inferred from text). */
export function sourceIncidentId(record: EvidenceRecord): string | null {
  return record.metadata?.incident_id ?? record.document_id ?? null;
}
