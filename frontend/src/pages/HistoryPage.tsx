import { useMemo, useState } from "react";
import { useNavigate } from "react-router";
import { Clock, Database, History, Inbox, ScanSearch, Search, Server, ShieldAlert, Trash2 } from "lucide-react";
import { ConfidenceChip } from "../components/domain/ConfidenceChip";
import { SeverityBadge } from "../components/domain/SeverityBadge";
import { StorageBadge } from "../components/domain/StorageBadge";
import { VerificationBadge } from "../components/domain/VerificationBadge";
import { PageHeader } from "../components/layout/PageHeader";
import { Badge } from "../components/ui/Badge";
import { Banner, ErrorBanner } from "../components/ui/Banner";
import { Button } from "../components/ui/Button";
import { Card } from "../components/ui/Card";
import { EmptyState } from "../components/ui/EmptyState";
import { historyStore, isBackendVerified, isBrowserOnly, useHistory, useServerHistoryStatus, type HistoryEntry } from "../lib/history";
import { formatDateTime, formatDuration } from "../lib/format";
import { topRecalledSeverity } from "../lib/memory";
import { confidenceOf } from "../lib/stats";

type Filter = "all" | "succeeded" | "failed" | "unverified";

const FILTER_LABEL: Record<Filter, string> = {
  all: "All",
  succeeded: "Completed",
  failed: "Failed",
  unverified: "Awaiting verification",
};

function matchesFilter(e: HistoryEntry, f: Filter) {
  if (f === "all") return true;
  if (f === "unverified") return e.outcome === "succeeded" && !isBackendVerified(e);
  return e.outcome === f;
}

function dayLabel(iso: string) {
  const d = new Date(iso);
  const today = new Date();
  const yest = new Date();
  yest.setDate(today.getDate() - 1);
  if (d.toDateString() === today.toDateString()) return "Today";
  if (d.toDateString() === yest.toDateString()) return "Yesterday";
  return d.toLocaleDateString(undefined, { weekday: "long", month: "short", day: "numeric", year: "numeric" });
}

export function HistoryPage() {
  const history = useHistory();
  const saved = useServerHistoryStatus();
  const navigate = useNavigate();
  const browserOnly = useMemo(() => history.filter(isBrowserOnly).length, [history]);
  const [filter, setFilter] = useState<Filter>("all");
  const [text, setText] = useState("");
  const [confirmClear, setConfirmClear] = useState(false);

  const counts = useMemo(
    () =>
      Object.fromEntries((Object.keys(FILTER_LABEL) as Filter[]).map((f) => [f, history.filter((e) => matchesFilter(e, f)).length])) as Record<
        Filter,
        number
      >,
    [history],
  );

  const rows = useMemo(() => {
    const q = text.trim().toLowerCase();
    return history.filter(
      (e) =>
        matchesFilter(e, filter) &&
        (!q || `${e.request.incident_id} ${e.request.query} ${e.request.service ?? ""}`.toLowerCase().includes(q)),
    );
  }, [history, filter, text]);

  const days = useMemo(() => {
    const out: { label: string; entries: HistoryEntry[] }[] = [];
    for (const e of rows) {
      const label = dayLabel(e.createdAt);
      const last = out[out.length - 1];
      if (last && last.label === label) last.entries.push(e);
      else out.push({ label, entries: [e] });
    }
    return out;
  }, [rows]);

  return (
    <>
      <PageHeader
        eyebrow={
          <>
            <History aria-hidden style={{ width: 13, height: 13 }} /> Investigation timeline
          </>
        }
        title="History"
        description="Investigations saved by the backend, plus runs kept only in this browser, each with the backend's exact response and its verification status."
        actions={
          browserOnly > 0 &&
          (confirmClear ? (
            <>
              <Button variant="ghost" onClick={() => setConfirmClear(false)}>
                Keep them
              </Button>
              <Button
                variant="danger"
                icon={<Trash2 aria-hidden />}
                onClick={() => {
                  historyStore.clearBrowser();
                  setConfirmClear(false);
                }}
              >
                Delete {browserOnly} browser-only
              </Button>
            </>
          ) : (
            <Button
              variant="ghost"
              icon={<Trash2 aria-hidden />}
              title="Clears this browser's records. Saved investigations are not deleted."
              onClick={() => setConfirmClear(true)}
            >
              Clear browser-only records
            </Button>
          ))
        }
      />

      {saved.phase === "error" && (
        <ErrorBanner
          error={saved.error}
          onRetry={() => void historyStore.refreshSaved()}
          hint="Saved investigations could not be loaded. Showing this browser's records only."
        />
      )}

      {counts.unverified > 0 && (
        <Banner
          tone="warning"
          icon={<ShieldAlert aria-hidden />}
          title={`${counts.unverified} completed investigation${counts.unverified === 1 ? "" : "s"} awaiting human verification`}
          actions={
            filter !== "unverified" && (
              <Button size="sm" onClick={() => setFilter("unverified")}>
                Show them
              </Button>
            )
          }
        >
          The backend has not confirmed a production resolution for these. Their recommendations remain proposals.
        </Banner>
      )}

      {history.length > 0 && (
        <div className="toolbar">
          <div className="segmented" role="group" aria-label="Filter history">
            {(Object.keys(FILTER_LABEL) as Filter[]).map((f) => (
              <button key={f} type="button" aria-pressed={filter === f} onClick={() => setFilter(f)}>
                {FILTER_LABEL[f]} <span className="faint">{counts[f]}</span>
              </button>
            ))}
          </div>
          <div className="search-input">
            <Search aria-hidden />
            <label htmlFor="hist-q" className="sr-only">
              Filter by incident, question or service
            </label>
            <input id="hist-q" className="input" placeholder="Filter by incident, question, service" value={text} onChange={(e) => setText(e.target.value)} />
          </div>
        </div>
      )}

      {rows.length === 0 ? (
        <Card>
          <EmptyState
            icon={<Inbox aria-hidden />}
            title={history.length === 0 ? "No investigations yet" : "Nothing matches"}
            actions={
              history.length === 0 ? (
                <Button variant="primary" size="sm" icon={<ScanSearch aria-hidden />} onClick={() => navigate("/investigate")}>
                  Run an investigation
                </Button>
              ) : (
                <Button
                  size="sm"
                  onClick={() => {
                    setFilter("all");
                    setText("");
                  }}
                >
                  Clear filters
                </Button>
              )
            }
          >
            {history.length === 0
              ? saved.phase === "loading"
                ? "Loading saved investigations…"
                : "Completed investigations are saved by the backend and appear here from any browser."
              : "Try a different filter or search."}
          </EmptyState>
        </Card>
      ) : (
        <div className="timeline">
          {days.map((day) => (
            <section key={day.label} className="timeline__day" aria-label={day.label}>
              <h2 className="timeline__day-label">
                {day.label} · {day.entries.length}
              </h2>
              <ol className="timeline__items">
                {day.entries.map((e, i) => (
                  <TimelineItem key={e.id} entry={e} index={i} onOpen={() => navigate(`/investigations/${e.id}`)} />
                ))}
              </ol>
            </section>
          ))}
        </div>
      )}

      {saved.hasMore && (
        <div className="row" style={{ justifyContent: "center", marginTop: 12 }}>
          <Button disabled={saved.phase === "loading"} onClick={() => void historyStore.loadMoreSaved()}>
            {saved.phase === "loading" ? "Loading…" : "Load older saved investigations"}
          </Button>
        </div>
      )}
    </>
  );
}

function TimelineItem({ entry: e, index, onOpen }: { entry: HistoryEntry; index: number; onOpen: () => void }) {
  const ok = e.outcome === "succeeded";
  const verified = ok && isBackendVerified(e);
  const dot = !ok ? "is-failed" : verified ? "is-verified" : "is-awaiting";
  const severity = ok ? topRecalledSeverity(e.response.evidence) : null;
  const time = new Date(e.createdAt).toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" });

  return (
    <li className="tl">
      <time className="tl__time" dateTime={e.createdAt} title={formatDateTime(e.createdAt)}>
        {time}
      </time>
      <div className="tl__rail" aria-hidden>
        <span className={`tl__dot ${dot}`} />
      </div>
      <div
        className="tl__card"
        role="link"
        tabIndex={0}
        aria-label={`Open investigation ${e.request.incident_id}`}
        onClick={onOpen}
        onKeyDown={(ev) => {
          if (ev.key === "Enter" || ev.key === " ") {
            ev.preventDefault();
            onOpen();
          }
        }}
        style={{ animationDelay: `${Math.min(index, 8) * 30}ms` }}
      >
        <div style={{ minWidth: 0 }}>
          <div className="tl__head">
            <span className="tl__id">{e.request.incident_id}</span>
            {ok ? (
              <Badge tone="blue" dot>
                Completed
              </Badge>
            ) : (
              <Badge tone="red" dot title={e.error.message}>
                {e.error.status ? `Failed · HTTP ${e.error.status}` : `Failed · ${e.error.title}`}
              </Badge>
            )}
          </div>
          <p className="tl__query">{e.request.query}</p>
          <div className="tl__meta">
            <span>
              <Server aria-hidden />{" "}
              {e.request.service ? <span className="mono">{e.request.service}</span> : <span className="faint">No service filter</span>}
            </span>
            {ok && (
              <span>
                <Database aria-hidden /> {e.response.evidence_count} evidence
              </span>
            )}
            <span>
              <Clock aria-hidden /> {formatDuration(e.durationMs)}
            </span>
            {severity && (
              <span title="Highest severity among the historical incidents this run recalled (not the current incident)">
                Top recalled severity <SeverityBadge severity={severity} />
              </span>
            )}
            {!ok && <span className="mono" style={{ color: "#f69aa1" }}>{e.error.message.slice(0, 90)}</span>}
          </div>
        </div>
        <div className="tl__side">
          <StorageBadge entry={e} />
          <VerificationBadge failed={!ok} verified={ok ? e.response.production_resolution_verified : undefined} />
          {ok && <ConfidenceChip level={confidenceOf(e)} />}
          {isBrowserOnly(e) && (
          <Button
            variant="ghost"
            size="sm"
            iconOnly
            icon={<Trash2 aria-hidden />}
            aria-label={`Delete browser-only record ${e.request.incident_id}`}
            title="Delete this browser-only record"
            onClick={(ev) => {
              ev.stopPropagation();
              historyStore.remove(e.id);
            }}
            onKeyDown={(ev) => ev.stopPropagation()}
          />
          )}
        </div>
      </div>
    </li>
  );
}
