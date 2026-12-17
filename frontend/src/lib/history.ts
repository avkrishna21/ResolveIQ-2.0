import { useSyncExternalStore } from "react";
import { api, ApiError } from "../api/client";
import type { InvestigateIn, InvestigateResult, StoredInvestigation } from "../api/types";

/**
 * Investigation history from two sources, merged by id:
 *
 *  - Browser: this browser's localStorage (unchanged format and key). Every run
 *    started here is added, including failed runs, which exist only here.
 *  - Saved: records the backend stored in its investigations bank
 *    (GET /investigations). Each is the exact request + response the backend
 *    returned for that run. Nothing here is synthesized or rebuilt from recall.
 *
 * Runs made since history saving exist use the backend's run_id as their local
 * id, so the two copies of one run merge into a single entry.
 */

export interface HistoryEntryBase {
  id: string;
  createdAt: string; // ISO timestamp when the request was sent
  durationMs: number;
  request: InvestigateIn;
}

export interface SucceededEntry extends HistoryEntryBase {
  outcome: "succeeded";
  response: InvestigateResult;
}

export interface FailedEntry extends HistoryEntryBase {
  outcome: "failed";
  error: { title: string; message: string; status: number | null };
}

export type HistoryEntry = SucceededEntry | FailedEntry;

const STORAGE_KEY = "resolveiq.investigations.v1";
const MAX_ENTRIES = 100;
const SERVER_PAGE_SIZE = 50;

const listeners = new Set<() => void>();
const emit = () => {
  merged = null;
  listeners.forEach((l) => l());
};

/* ---------- Browser (localStorage) ---------- */

let local: HistoryEntry[] | null = null;

function readLocal(): HistoryEntry[] {
  if (local) return local;
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    local = Array.isArray(parsed) ? (parsed as HistoryEntry[]) : [];
  } catch {
    local = [];
  }
  return local;
}

function writeLocal(next: HistoryEntry[]) {
  local = next.slice(0, MAX_ENTRIES);
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(local));
  } catch {
    // Storage full or disabled. Keep the in-memory copy for this session.
  }
  emit();
}

/* ---------- Saved (backend investigations bank) ---------- */

export type ServerHistoryStatus = {
  phase: "idle" | "loading" | "ready" | "error";
  error: ApiError | null;
  /** Another page of older saved investigations exists. */
  hasMore: boolean;
  /** Saved investigations the backend reports in total. */
  total: number | null;
};

const saved = new Map<string, SucceededEntry>();
let cursor: string | null = null;
let firstPageLoaded = false;
let status: ServerHistoryStatus = { phase: "idle", error: null, hasMore: false, total: null };
let inflight: Promise<void> | null = null;

function setStatus(next: Partial<ServerHistoryStatus>) {
  status = { ...status, ...next };
  emit();
}

function fromStored(rec: StoredInvestigation): SucceededEntry {
  return {
    id: rec.run_id,
    createdAt: rec.created_at,
    durationMs: rec.duration_ms,
    request: rec.request,
    outcome: "succeeded",
    response: rec.response,
  };
}

function loadPage(more: boolean): Promise<void> {
  if (inflight) return inflight;
  if (more && !cursor) return Promise.resolve();
  setStatus({ phase: "loading" });
  inflight = api
    .listInvestigations({ limit: SERVER_PAGE_SIZE, cursor: more ? cursor : null })
    .then((page) => {
      for (const rec of page.items) saved.set(rec.run_id, fromStored(rec));
      // Re-reading the first page must not reset the cursor past pages already loaded.
      if (more || !firstPageLoaded) cursor = page.next_cursor;
      firstPageLoaded = true;
      setStatus({ phase: "ready", error: null, hasMore: Boolean(cursor), total: page.total });
    })
    .catch((err) => {
      setStatus({ phase: "error", error: err instanceof ApiError ? err : new ApiError("network", String(err)) });
    })
    .finally(() => {
      inflight = null;
    });
  return inflight;
}

/* ---------- Merged view ---------- */

let merged: HistoryEntry[] | null = null;

function readMerged(): HistoryEntry[] {
  if (merged) return merged;
  const byId = new Map<string, HistoryEntry>();
  for (const e of readLocal()) byId.set(e.id, e); // the browser copy wins; both are the same backend response
  for (const e of saved.values()) if (!byId.has(e.id)) byId.set(e.id, e);
  merged = [...byId.values()].sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
  return merged;
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  if (status.phase === "idle") void loadPage(false);
  const onStorage = (e: StorageEvent) => {
    if (e.key === STORAGE_KEY) {
      local = null;
      emit();
    }
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}

export const historyStore = {
  all: readMerged,
  get: (id: string): HistoryEntry | null => readLocal().find((e) => e.id === id) ?? saved.get(id) ?? null,
  /** Adds to this browser's history. */
  add(entry: HistoryEntry) {
    writeLocal([entry, ...readLocal()]);
  },
  /** Removes this browser's copy only. Saved investigations are not deleted. */
  remove(id: string) {
    writeLocal(readLocal().filter((e) => e.id !== id));
  },
  /** Clears this browser's records only. Saved investigations are not deleted. */
  clearBrowser() {
    writeLocal([]);
  },
  /** Re-reads the newest saved investigations (e.g. after a new run). */
  refreshSaved: () => loadPage(false),
  /** Loads the next page of older saved investigations. */
  loadMoreSaved: () => loadPage(true),
  /**
   * Fetches one saved investigation by id. Resolves to null when the backend
   * has no such record; rejects with ApiError on other failures.
   */
  async fetchSaved(id: string): Promise<SucceededEntry | null> {
    try {
      const entry = fromStored(await api.getInvestigation(id));
      saved.set(entry.id, entry);
      emit();
      return entry;
    } catch (err) {
      if (err instanceof ApiError && err.kind === "http" && err.status === 404) return null;
      throw err;
    }
  },
};

export function useHistory(): HistoryEntry[] {
  return useSyncExternalStore(subscribe, readMerged, () => []);
}

export function useServerHistoryStatus(): ServerHistoryStatus {
  return useSyncExternalStore(
    subscribe,
    () => status,
    () => status,
  );
}

/**
 * Saved on the backend: listed by GET /investigations, or the backend said it
 * saved this run when it returned it. Everything else (all failed runs, and
 * runs from before saving existed) lives only in this browser.
 */
export function isSaved(entry: HistoryEntry): boolean {
  return saved.has(entry.id) || (entry.outcome === "succeeded" && entry.response.history_saved === true);
}

export function isBrowserOnly(entry: HistoryEntry): boolean {
  return !isSaved(entry);
}

export function newEntryId(): string {
  return crypto.randomUUID();
}

/** Verification is ONLY what the backend reported. Failed runs are never verified. */
export function isBackendVerified(entry: HistoryEntry): boolean {
  return entry.outcome === "succeeded" && entry.response.production_resolution_verified === true;
}
