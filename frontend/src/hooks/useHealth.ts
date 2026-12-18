import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { api, ApiError } from "../api/client";
import type { HealthResponse } from "../api/types";

export type HealthState =
  | { phase: "loading"; data: null; error: null; checkedAt: null }
  | { phase: "ok"; data: HealthResponse; error: null; checkedAt: Date; latencyMs: number }
  | { phase: "error"; data: null; error: ApiError; checkedAt: Date };

export interface HealthContextValue {
  state: HealthState;
  refresh: () => void;
}

const POLL_MS = 20_000;

/** Polls GET /health. Used once at the app root and shared via context. */
export function useHealthPoller(): HealthContextValue {
  const [state, setState] = useState<HealthState>({ phase: "loading", data: null, error: null, checkedAt: null });
  const inflight = useRef<AbortController | null>(null);

  const refresh = useCallback(() => {
    inflight.current?.abort();
    const ctrl = new AbortController();
    inflight.current = ctrl;
    const t0 = performance.now();
    api
      .health({ signal: ctrl.signal })
      // latencyMs = real browser → Vite proxy → FastAPI round trip for GET /health.
      .then((data) =>
        setState({ phase: "ok", data, error: null, checkedAt: new Date(), latencyMs: Math.round(performance.now() - t0) }),
      )
      .catch((err: unknown) => {
        if (ctrl.signal.aborted) return;
        const e = err instanceof ApiError ? err : new ApiError("network", String(err));
        setState({ phase: "error", data: null, error: e, checkedAt: new Date() });
      });
  }, []);

  useEffect(() => {
    refresh();
    const t = setInterval(refresh, POLL_MS);
    const onFocus = () => refresh();
    window.addEventListener("focus", onFocus);
    return () => {
      clearInterval(t);
      window.removeEventListener("focus", onFocus);
      inflight.current?.abort();
    };
  }, [refresh]);

  return { state, refresh };
}

export const HealthContext = createContext<HealthContextValue | null>(null);

export function useHealth(): HealthContextValue {
  const ctx = useContext(HealthContext);
  if (!ctx) throw new Error("useHealth must be used inside <HealthContext.Provider>");
  return ctx;
}

/** Summarised readiness for UI badges. */
export function readiness(state: HealthState): "checking" | "ready" | "degraded" | "offline" {
  if (state.phase === "loading") return "checking";
  if (state.phase === "error") return "offline";
  return state.data.dependencies.memory.ready ? "ready" : "degraded";
}