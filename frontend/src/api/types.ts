/**
 * Types mirroring the FastAPI backend (backend/main.py + backend/memory.py).
 * Keep these in sync with the Pydantic models there.
 */

export type Severity = "low" | "medium" | "high" | "critical";
export type IncidentStatus = "open" | "investigating" | "resolved";

/** GET /health */
export interface HealthResponse {
  status: string;
  bank_id: string | null;
  bank_ready: boolean;
  bank_error: string | null;
}

/** One record recalled from Hindsight (memory.py → recall_incidents). */
export interface EvidenceRecord {
  id: string;
  text: string;
  type: string | null;
  document_id: string | null;
  occurred_start: string | null;
  metadata: Record<string, string> | null;
  tags: string[] | null;
}

/** POST /incidents body (IncidentIn) */
export interface IncidentIn {
  incident_id?: string | null;
  title: string;
  description: string;
  service: string;
  severity: Severity;
  status?: IncidentStatus;
  root_cause?: string | null;
  resolution?: string | null;
  occurred_at?: string | null;
  tags?: string[];
}

/** POST /incidents response */
export interface RetainResult {
  incident_id: string;
  hindsight: {
    success: boolean;
    bank_id: string;
    items_count: number;
    document_id: string;
  };
}

/** POST /incidents/search body (SearchIn) */
export interface SearchIn {
  query: string;
  service?: string | null;
  max_tokens?: number;
}

/** POST /incidents/search response */
export interface SearchResult {
  query: string;
  count: number;
  results: EvidenceRecord[];
}

/** POST /incidents/investigate body (InvestigateIn) */
export interface InvestigateIn {
  incident_id: string;
  query: string;
  service?: string | null;
  max_tokens?: number;
}

/** POST /incidents/investigate response */
export interface InvestigateResult {
  incident_id: string;
  evidence_count: number;
  evidence: EvidenceRecord[];
  /** Free-form markdown written by the Groq model. */
  investigation: string;
  /** Only the backend may set this to true. The UI never infers it. */
  production_resolution_verified: boolean;
  /** Server-generated id for this run. Absent on runs from before history was saved. */
  run_id?: string;
  /** Whether the backend saved this run to the investigations bank. Not part of stored records. */
  history_saved?: boolean;
}

/** GET /investigations/{run_id}: one record exactly as the backend stored it. */
export interface StoredInvestigation {
  schema: number;
  run_id: string;
  created_at: string;
  duration_ms: number;
  request: InvestigateIn;
  response: InvestigateResult;
}

/** GET /investigations */
export interface InvestigationList {
  items: StoredInvestigation[];
  total: number;
  next_cursor: string | null;
  /** Listed documents that were missing or not valid records. */
  skipped: number;
}
