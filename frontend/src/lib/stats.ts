import type { HistoryEntry, SucceededEntry } from "./history";
import { isBackendVerified, isStructuredResponse } from "./history";
import { parseReport, type ConfidenceLevel } from "./report";

/**
 * Dashboard numbers derived ONLY from real investigation responses stored in
 * this browser. The backend has no metrics/list endpoint, so these describe
 * "investigations run here", never global system state.
 */

export interface OverviewStats {
  total: number;
  succeeded: number;
  failed: number;
  evidenceRecalled: number;
  backendVerified: number;
  confidence: Record<ConfidenceLevel | "Not stated", number>;
  services: ServiceSignal[];
}

export type ServiceSignalLevel = "open" | "clear" | "unknown";

export interface ServiceSignal {
  service: string;
  investigations: number;
  /** Distinct incident ids for this service seen in recalled evidence metadata. */
  incidents: number;
  openIncidents: number;
  highestSeverity: string | null;
  latestConfidence: ConfidenceLevel | null;
  lastInvestigatedAt: string | null;
  signal: ServiceSignalLevel;
}

const SEVERITY_RANK: Record<string, number> = { low: 1, medium: 2, high: 3, critical: 4 };

const reportCache = new Map<string, ConfidenceLevel | null>();

/** Get confidence from response - handles both legacy and structured formats */
export function getEntryConfidence(entry: SucceededEntry): ConfidenceLevel | null {
  const response = entry.response;
  if (isStructuredResponse(response)) {
    return response.overall_confidence ?? null;
  }
  // Legacy format - parse from markdown
  if (!reportCache.has(entry.id)) {
    reportCache.set(entry.id, parseReport(response.investigation).confidence);
  }
  return reportCache.get(entry.id) ?? null;
}

export function computeStats(history: HistoryEntry[]): OverviewStats {
  const ok = history.filter((e): e is SucceededEntry => e.outcome === "succeeded");
  const confidence: OverviewStats["confidence"] = { High: 0, Medium: 0, Low: 0, "Not stated": 0 };
  for (const e of ok) confidence[getEntryConfidence(e) ?? "Not stated"]++;

  // Service aggregation. history is newest-first, so the first status we see
  // for an incident id is the most recently recalled one.
  type Acc = {
    investigations: number;
    incidentStatus: Map<string, string | null>;
    highest: string | null;
    latestConfidence: ConfidenceLevel | null;
    lastAt: string | null;
  };
  const services = new Map<string, Acc>();
  const acc = (name: string): Acc => {
    let a = services.get(name);
    if (!a) {
      a = { investigations: 0, incidentStatus: new Map(), highest: null, latestConfidence: null, lastAt: null };
      services.set(name, a);
    }
    return a;
  };

  for (const e of ok) {
    const svc = e.request.service?.trim();
    if (svc) {
      const a = acc(svc);
      a.investigations++;
      if (!a.lastAt) {
        a.lastAt = e.createdAt;
        a.latestConfidence = getEntryConfidence(e);
      }
    }
    for (const r of e.response.evidence) {
      const m = r.metadata;
      if (!m?.service) continue;
      const a = acc(m.service);
      const incidentId = m.incident_id ?? r.document_id ?? r.id;
      if (!a.incidentStatus.has(incidentId)) a.incidentStatus.set(incidentId, m.status?.toLowerCase() ?? null);
      const sev = m.severity?.toLowerCase();
      if (sev && (SEVERITY_RANK[sev] ?? 0) > (SEVERITY_RANK[a.highest ?? ""] ?? 0)) a.highest = sev;
    }
  }

  const serviceList: ServiceSignal[] = [...services.entries()].map(([service, a]) => {
    const statuses = [...a.incidentStatus.values()];
    const openIncidents = statuses.filter((s) => s === "open" || s === "investigating").length;
    const known = statuses.filter((s) => s != null).length;
    const signal: ServiceSignalLevel = openIncidents > 0 ? "open" : known > 0 ? "clear" : "unknown";
    return {
      service,
      investigations: a.investigations,
      incidents: a.incidentStatus.size,
      openIncidents,
      highestSeverity: a.highest,
      latestConfidence: a.latestConfidence,
      lastInvestigatedAt: a.lastAt,
      signal,
    };
  });
  serviceList.sort(
    (x, y) =>
      Number(y.signal === "open") - Number(x.signal === "open") ||
      y.openIncidents - x.openIncidents ||
      y.investigations - x.investigations ||
      x.service.localeCompare(y.service),
  );

  return {
    total: history.length,
    succeeded: ok.length,
    failed: history.length - ok.length,
    evidenceRecalled: ok.reduce((n, e) => n + e.response.evidence_count, 0),
    backendVerified: history.filter(isBackendVerified).length,
    confidence,
    services: serviceList,
  };
}