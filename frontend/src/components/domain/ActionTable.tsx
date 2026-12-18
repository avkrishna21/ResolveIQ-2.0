import type { RankedAction } from "../../lib/report";
import { Markdown } from "../ui/Markdown";

/**
 * Ranked recommendations in the model's original order. Priority is shown
 * exactly as the model wrote it. Nothing here implies execution.
 */
export function ActionTable({ items }: { items: RankedAction[] }) {
  const hasRationale = items.some((a) => a.rationale);
  return (
    <div className="actions" role="table" aria-label="Ranked recommended actions">
      <div className="actions__head" role="row">
        <span role="columnheader">Priority</span>
        <span role="columnheader">Action</span>
        {hasRationale && <span role="columnheader">Rationale</span>}
      </div>
      {items.map((a, i) => (
        <div key={i} className={`actions__row${hasRationale ? "" : " no-rationale"}`} role="row">
          <span role="cell" className="actions__prio">
            <span className={`actions__num${i === 0 ? " is-first" : ""}`}>{a.priority}</span>
          </span>
          <div role="cell" className="actions__action">
            <Markdown compact>{a.action}</Markdown>
            {a.extra.map((e) => (
              <div key={e.name} className="actions__extra">
                <span className="faint">{e.name}:</span> <Markdown compact>{e.value}</Markdown>
              </div>
            ))}
          </div>
          {hasRationale && (
            <div role="cell" className="actions__why">
              <span className="actions__why-label">Rationale</span>
              {a.rationale ? <Markdown compact>{a.rationale}</Markdown> : <span className="faint">—</span>}
            </div>
          )}
        </div>
      ))}
    </div>
  );
}
