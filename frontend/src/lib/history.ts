import { useSyncExternalStore } from "react";
import type { InvestigateIn, InvestigateResult } from "../api/types";

/**
 * Investigation history, stored in this browser's localStorage.
 *
 * The backend has no "list investigations" endpoint, so this is the only
 * record of past runs. Each entry stores the exact request and the exact
 * backend response (or the exact error). Nothing here is synthesized.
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

let cache: HistoryEntry[] | null = null;
const listeners = new Set<() => void>();

function read(): HistoryEntry[] {
  if (cache) return cache;
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    cache = Array.isArray(parsed) ? (parsed as HistoryEntry[]) : [];
  } catch {
    cache = [];
  }
  return cache;
}

function write(next: HistoryEntry[]) {
  cache = next.slice(0, MAX_ENTRIES);
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(cache));
  } catch {
    // Storage full or disabled. Keep the in-memory copy for this session.
  }
  listeners.forEach((l) => l());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  const onStorage = (e: StorageEvent) => {
    if (e.key === STORAGE_KEY) {
      cache = null;
      listener();
    }
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}

export const historyStore = {
  all: read,
  get: (id: string) => read().find((e) => e.id === id) ?? null,
  add(entry: HistoryEntry) {
    write([entry, ...read()]);
  },
  remove(id: string) {
    write(read().filter((e) => e.id !== id));
  },
  clear() {
    write([]);
  },
};

export function useHistory(): HistoryEntry[] {
  return useSyncExternalStore(subscribe, read, () => []);
}

export function newEntryId(): string {
  return crypto.randomUUID();
}

/** Verification is ONLY what the backend reported. Failed runs are never verified. */
export function isBackendVerified(entry: HistoryEntry): boolean {
  return entry.outcome === "succeeded" && entry.response.production_resolution_verified === true;
}
