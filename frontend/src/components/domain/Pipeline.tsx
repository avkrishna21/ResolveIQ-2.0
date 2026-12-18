import type { ReactNode } from "react";
import {
  Brain,
  Check,
  CircleDashed,
  Copy as CopyIcon,
  Database,
  FlaskConical,
  Inbox,
  ListOrdered,
  ShieldAlert,
  ShieldCheck,
  UserCheck,
  X,
} from "lucide-react";
import { STAGES, type StageId, type StageMap, type StageStatus } from "../../lib/workflow";

const ICONS: Record<StageId, typeof Inbox> = {
  intake: Inbox,
  recall: Database,
  dedup: CopyIcon,
  reasoning: Brain,
  hypotheses: FlaskConical,
  actions: ListOrdered,
  verification: UserCheck,
};

const STATUS_LABEL: Record<StageStatus, string> = {
  idle: "Not started",
  active: "In progress",
  done: "Complete",
  failed: "Failed",
  skipped: "Not reached",
  awaiting: "Awaiting human",
  verified: "Verified",
};

function StatusGlyph({ status }: { status: StageStatus }) {
  switch (status) {
    case "done":
      return <Check aria-hidden />;
    case "failed":
      return <X aria-hidden />;
    case "awaiting":
      return <ShieldAlert aria-hidden />;
    case "verified":
      return <ShieldCheck aria-hidden />;
    case "active":
      return <span className="pipe__spinner" aria-hidden />;
    default:
      return <CircleDashed aria-hidden />;
  }
}

interface PipelineProps {
  statuses: StageMap;
  /** Optional real metric per stage (rendered under the title). */
  metrics?: Partial<Record<StageId, ReactNode>>;
  orientation?: "horizontal" | "vertical";
  compact?: boolean;
  label?: string;
}

/**
 * The 7-stage ResolveIQ workflow. Purely presentational: callers derive every
 * status and metric from real backend responses (see lib/workflow.ts).
 */
export function Pipeline({ statuses, metrics, orientation = "horizontal", compact, label = "Incident workflow" }: PipelineProps) {
  return (
    <ol className={`pipe pipe--${orientation}${compact ? " pipe--compact" : ""}`} aria-label={label}>
      {STAGES.map((s, i) => {
        const status = statuses[s.id];
        const Icon = ICONS[s.id];
        const next = STAGES[i + 1];
        const linkDone = next && (status === "done" || status === "verified") && statuses[next.id] !== "idle" && statuses[next.id] !== "skipped";
        return (
          <li
            key={s.id}
            className={`pipe__stage is-${status}`}
            aria-label={`Stage ${s.n}: ${s.title}. ${STATUS_LABEL[status]}`}
            style={{ animationDelay: `${i * 40}ms` }}
          >
            <div className="pipe__rail" aria-hidden>
              <div className="pipe__node">
                <Icon className="pipe__icon" />
                <span className="pipe__badge">
                  <StatusGlyph status={status} />
                </span>
              </div>
              {next && <span className={`pipe__link${linkDone ? " is-done" : ""}${status === "active" ? " is-active" : ""}`} />}
            </div>
            <div className="pipe__text">
              <div className="pipe__step">
                <span className="mono">{String(s.n).padStart(2, "0")}</span>
                <span className="pipe__owner">{s.owner}</span>
              </div>
              <div className="pipe__title">{s.title}</div>
              {!compact && <div className="pipe__desc">{s.description}</div>}
              <div className="pipe__status">{STATUS_LABEL[status]}</div>
              {metrics?.[s.id] != null && <div className="pipe__metric">{metrics[s.id]}</div>}
            </div>
          </li>
        );
      })}
    </ol>
  );
}
