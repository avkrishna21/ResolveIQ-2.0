/**
 * Types mirroring the FastAPI backend (backend/app/schemas).
 * Keep these in sync with the Pydantic models there.
 */

export type Severity = "low" | "medium" | "high" | "critical";
export type IncidentStatus = "open" | "investigating" | "resolved";
export type ConfidenceLevel = "High" | "Medium" | "Low";

/** GET /health */
export interface HealthResponse {
  status: string;
  service: string;
  version: string;
  trace_id: string;
  dependencies: {
    memory: {
      ready: boolean;
      error: string | null;
      bank_id: string | null;
    };
    ai: {
      configured: boolean;
    };
  };
}

/** One record recalled from Hindsight */
export interface EvidenceRecord {
  id: string;
  text: string;
  type: string | null;
  document_id: string | null;
  occurred_start: string | null;
  metadata: Record<string, string> | null;
  tags: string[] | null;
}

/** POST /incidents body */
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

/** POST /incidents/search body */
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

/** POST /incidents/investigate body */
export interface InvestigateIn {
  incident_id: string;
  query: string;
  service?: string | null;
  max_tokens?: number;
}

/** Structured hypothesis from AI */
export interface HypothesisResponse {
  label: string | null;
  title: string;
  body: string | null;
  supporting_evidence: string | null;
  refuting_evidence: string | null;
  confidence: ConfidenceLevel | null;
  confidence_raw: string | null;
  extra_fields: Record<string, string>;
}

/** Structured recommended action from AI */
export interface RankedActionResponse {
  priority: string;
  action: string;
  rationale: string | null;
  extra_fields: Record<string, string>;
}

/** Previously failed fix from AI */
export interface FailedFixResponse {
  fix_description: string;
  source_incident_id: string | null;
  outcome: string | null;
  corroborated: boolean;
}

/** POST /incidents/investigate response (NEW STRUCTURED FORMAT) */
export interface InvestigateResult {
  incident_id: string;
  evidence_count: number;
  evidence: EvidenceRecord[];
  hypotheses: HypothesisResponse[];
  actions: RankedActionResponse[];
  failed_fixes: FailedFixResponse[];
  missing_information: string[];
  overall_confidence: ConfidenceLevel | null;
  most_likely_hypothesis: string | null;
  production_verified: boolean;
  investigation_text: string;
  ai_latency_ms: number;
  token_usage: Record<string, number> | null;
  duration_ms: number;
}

/** Legacy response format (for backward compatibility) */
export interface LegacyInvestigateResult {
  incident_id: string;
  evidence_count: number;
  evidence: EvidenceRecord[];
  investigation: string;
  production_resolution_verified: boolean;
}

/** Union type for investigate response */
export type InvestigateResponse = InvestigateResult | LegacyInvestigateResult;

/** Type guard to check if response is new structured format */
export function isStructuredInvestigateResult(
  result: InvestigateResponse
): result is InvestigateResult {
  return "hypotheses" in result && Array.isArray((result as InvestigateResult).hypotheses);
}

/** Verification request */
export interface VerificationRequest {
  action: "verify" | "reject";
  verified_by: string;
  notes?: string;
}

/** Verification response */
export interface VerificationResponse {
  investigation_id: string;
  status: string;
  verified_at: string;
  verified_by: string;
}