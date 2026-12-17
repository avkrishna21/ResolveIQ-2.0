import type {
  HealthResponse,
  IncidentIn,
  InvestigateIn,
  InvestigateResult,
  InvestigationList,
  RetainResult,
  SearchIn,
  SearchResult,
  StoredInvestigation,
} from "./types";

/**
 * All calls go to same-origin /api/*. Locally the Vite dev server proxies it to
 * the FastAPI backend (see vite.config.ts); on Vercel, frontend/vercel.json
 * rewrites it to the backend deployment. Keep this same-origin: the backend has
 * no CORS middleware, so calling its URL directly from the browser would fail.
 */
const API_BASE = "/api";
export const BACKEND_LABEL = "http://127.0.0.1:8000";

export type ApiErrorKind = "network" | "timeout" | "aborted" | "http" | "parse";

export class ApiError extends Error {
  readonly kind: ApiErrorKind;
  readonly status: number | null;

  constructor(kind: ApiErrorKind, message: string, status: number | null = null) {
    super(message);
    this.name = "ApiError";
    this.kind = kind;
    this.status = status;
  }

  /** Short title for UI banners. */
  get title(): string {
    switch (this.kind) {
      case "network":
        return "Backend unreachable";
      case "timeout":
        return "Request timed out";
      case "aborted":
        return "Request cancelled";
      case "parse":
        return "Unexpected response";
      case "http":
        if (this.status === 404) return "Not found";
        if (this.status === 422) return "Invalid request";
        if (this.status === 503) return "Service not ready";
        if (this.status === 502) return "Upstream service failed";
        return `Backend error ${this.status}`;
    }
  }
}

/** FastAPI errors look like {detail: string} or {detail: [{loc, msg}, ...]} for 422s. */
function extractDetail(body: unknown): string | null {
  if (!body || typeof body !== "object" || !("detail" in body)) return null;
  const detail = (body as { detail: unknown }).detail;
  if (typeof detail === "string") return detail;
  if (Array.isArray(detail)) {
    return detail
      .map((d) => {
        const loc = Array.isArray(d?.loc) ? d.loc.filter((x: unknown) => x !== "body").join(".") : "";
        return loc ? `${loc}: ${d?.msg ?? "invalid"}` : String(d?.msg ?? "invalid");
      })
      .join("; ");
  }
  return null;
}

interface RequestOptions {
  signal?: AbortSignal;
  timeoutMs?: number;
}

async function request<T>(
  method: "GET" | "POST",
  path: string,
  body?: unknown,
  { signal, timeoutMs = 30_000 }: RequestOptions = {},
): Promise<T> {
  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);
  const onExternalAbort = () => controller.abort();
  signal?.addEventListener("abort", onExternalAbort);

  let res: Response;
  try {
    res = await fetch(`${API_BASE}${path}`, {
      method,
      headers: body !== undefined ? { "Content-Type": "application/json" } : undefined,
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal: controller.signal,
    });
  } catch (err) {
    if (timedOut) throw new ApiError("timeout", `No response after ${Math.round(timeoutMs / 1000)}s.`);
    if (signal?.aborted) throw new ApiError("aborted", "The request was cancelled.");
    throw new ApiError(
      "network",
      `Could not reach the ResolveIQ backend at ${BACKEND_LABEL}. Make sure uvicorn is running.`,
    );
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener("abort", onExternalAbort);
  }

  const text = await res.text();
  let parsed: unknown = null;
  if (text) {
    try {
      parsed = JSON.parse(text);
    } catch {
      // The Vite proxy returns a plain-text 5xx when the backend is down.
      if (!res.ok) {
        const down = res.status === 500 || res.status === 502 || res.status === 504;
        throw new ApiError(
          down ? "network" : "http",
          down
            ? `Could not reach the ResolveIQ backend at ${BACKEND_LABEL}. Make sure uvicorn is running.`
            : text.slice(0, 300),
          down ? null : res.status,
        );
      }
      throw new ApiError("parse", "The backend returned a response that is not valid JSON.");
    }
  }

  if (!res.ok) {
    const detail = extractDetail(parsed) ?? res.statusText ?? "Unknown error";
    throw new ApiError("http", detail, res.status);
  }
  return parsed as T;
}

export const api = {
  health: (opts?: RequestOptions) => request<HealthResponse>("GET", "/health", undefined, { timeoutMs: 8_000, ...opts }),

  retainIncident: (body: IncidentIn, opts?: RequestOptions) =>
    request<RetainResult>("POST", "/incidents", body, { timeoutMs: 150_000, ...opts }),

  searchIncidents: (body: SearchIn, opts?: RequestOptions) =>
    request<SearchResult>("POST", "/incidents/search", body, { timeoutMs: 60_000, ...opts }),

  investigate: (body: InvestigateIn, opts?: RequestOptions) =>
    request<InvestigateResult>("POST", "/incidents/investigate", body, { timeoutMs: 180_000, ...opts }),

  listInvestigations: (params: { limit?: number; cursor?: string | null } = {}, opts?: RequestOptions) => {
    const q = new URLSearchParams();
    if (params.limit) q.set("limit", String(params.limit));
    if (params.cursor) q.set("cursor", params.cursor);
    const qs = q.toString();
    return request<InvestigationList>("GET", `/investigations${qs ? `?${qs}` : ""}`, undefined, { timeoutMs: 30_000, ...opts });
  },

  getInvestigation: (runId: string, opts?: RequestOptions) =>
    request<StoredInvestigation>("GET", `/investigations/${encodeURIComponent(runId)}`, undefined, { timeoutMs: 20_000, ...opts }),
};
