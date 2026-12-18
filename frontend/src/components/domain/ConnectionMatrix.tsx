import { Brain, Database, RefreshCw, Server } from "lucide-react";
import { BACKEND_LABEL } from "../../api/client";
import { readiness, useHealth } from "../../hooks/useHealth";
import type { HistoryEntry } from "../../lib/history";
import { formatRelative } from "../../lib/format";
import { Badge, type Tone } from "../ui/Badge";

interface Row {
  icon: typeof Server;
  name: string;
  detail: string;
  tone: Tone;
  status: string;
  live?: boolean;
  title?: string;
}

/**
 * Connection status for the three systems ResolveIQ depends on.
 *  - API + Hindsight: live from GET /health (with measured round-trip latency)
 *  - Groq: the backend has no Groq health check, so we report the outcome of
 *    the most recent investigation instead, and say so.
 */
export function ConnectionMatrix({ history }: { history: HistoryEntry[] }) {
  const { state, refresh } = useHealth();
  const r = readiness(state);

  const api: Row = {
    icon: Server,
    name: "ResolveIQ API",
    detail:
      state.phase === "ok"
        ? `${BACKEND_LABEL.replace("http://", "")} · ${state.latencyMs} ms`
        : state.phase === "error"
          ? state.error.title
          : "Checking…",
    tone: state.phase === "ok" ? "green" : state.phase === "error" ? "red" : "slate",
    status: state.phase === "ok" ? "Online" : state.phase === "error" ? "Offline" : "…",
    live: state.phase === "ok",
    title: state.phase === "ok" ? "Measured browser → FastAPI round trip for GET /health" : state.error?.message,
  };

  const hindsight: Row = {
    icon: Database,
    name: "Hindsight memory",
    detail:
      r === "ready"
        ? `bank · ${state.data?.dependencies.memory.bank_id}`
        : r === "degraded"
          ? (state.data?.dependencies.memory.error ?? "Bank not ready")
          : r === "offline"
            ? "Unknown while API is offline"
            : "Checking…",
    tone: r === "ready" ? "green" : r === "degraded" ? "amber" : "slate",
    status: r === "ready" ? "Ready" : r === "degraded" ? "Not ready" : "Unknown",
    live: r === "ready",
  };

  const last = history[0];
  const groqFailed = last?.outcome === "failed" && /groq/i.test(last.error.message);
  const groq: Row = !last
    ? { icon: Brain, name: "Groq reasoning", detail: "No investigations yet", tone: "slate", status: "Untested" }
    : last.outcome === "succeeded"
      ? {
          icon: Brain,
          name: "Groq reasoning",
          detail: `Last run succeeded ${formatRelative(last.createdAt)}`,
          tone: "green",
          status: "Responding",
        }
      : groqFailed
        ? {
            icon: Brain,
            name: "Groq reasoning",
            detail: `Last run failed ${formatRelative(last.createdAt)}`,
            tone: "red",
            status: "Error",
            title: last.error.message,
          }
        : {
            icon: Brain,
            name: "Groq reasoning",
            detail: "Last run stopped before reasoning",
            tone: "slate",
            status: "Untested",
            title: last.error.message,
          };

  return (
    <div className="conn-matrix">
      <div className="conn-matrix__head">
        <span className="xsmall faint">Systems</span>
        <button className="btn btn--ghost btn--sm" onClick={refresh} aria-label="Re-check backend health">
          <RefreshCw aria-hidden /> Re-check
        </button>
      </div>
      {[api, hindsight, groq].map((row) => {
        const Icon = row.icon;
        return (
          <div key={row.name} className="conn-matrix__row" title={row.title}>
            <span className={`conn-matrix__icon tone-${row.tone}`}>
              <Icon aria-hidden />
            </span>
            <span className="conn-matrix__text">
              <span className="conn-matrix__name">{row.name}</span>
              <span className="conn-matrix__detail">{row.detail}</span>
            </span>
            <Badge tone={row.tone} dot={row.live ? "live" : true}>
              {row.status}
            </Badge>
          </div>
        );
      })}
      <p className="xsmall faint" style={{ marginTop: 4 }}>
        Groq has no health endpoint; its status reflects your latest investigation.
      </p>
    </div>
  );
}
