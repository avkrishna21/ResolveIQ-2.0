import { useMemo, useState } from "react";
import type { HistoryEntry } from "../../lib/history";

interface Day {
  key: string;
  label: string;
  short: string;
  completed: number;
  failed: number;
  total: number;
}

function dayKey(d: Date) {
  return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
}

/** Buckets real history entries into the last `days` calendar days (local time). */
export function bucketByDay(history: HistoryEntry[], days = 14): Day[] {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const out: Day[] = [];
  const index = new Map<string, Day>();
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(today);
    d.setDate(today.getDate() - i);
    const day: Day = {
      key: dayKey(d),
      label: d.toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" }),
      short: d.toLocaleDateString(undefined, { month: "short", day: "numeric" }),
      completed: 0,
      failed: 0,
      total: 0,
    };
    out.push(day);
    index.set(day.key, day);
  }
  for (const e of history) {
    const day = index.get(dayKey(new Date(e.createdAt)));
    if (!day) continue;
    day.total++;
    if (e.outcome === "succeeded") day.completed++;
    else day.failed++;
  }
  return out;
}

/**
 * Single-series bar chart: investigations per day. One hue, thin bars with
 * rounded data-ends on the baseline, recessive axis, per-bar hover/focus
 * tooltip, and an equivalent table for screen readers.
 */
export function ActivityChart({ history, days = 14 }: { history: HistoryEntry[]; days?: number }) {
  const data = useMemo(() => bucketByDay(history, days), [history, days]);
  const [hover, setHover] = useState<number | null>(null);
  const max = Math.max(1, ...data.map((d) => d.total));
  const total = data.reduce((n, d) => n + d.total, 0);
  const H = 120;

  return (
    <div className="activity">
      <div className="activity__plot" style={{ height: H }} onMouseLeave={() => setHover(null)}>
        <div className="activity__gridline" style={{ bottom: H }} aria-hidden>
          <span>{max}</span>
        </div>
        <div className="activity__gridline activity__gridline--mid" style={{ bottom: H / 2 }} aria-hidden />
        <div className="activity__bars" aria-hidden={false} role="img" aria-label={`${total} investigations in the last ${days} days`}>
          {data.map((d, i) => {
            const h = d.total === 0 ? 0 : Math.max(4, Math.round((d.total / max) * H));
            return (
              <button
                key={d.key}
                type="button"
                className={`activity__col${hover === i ? " is-hover" : ""}`}
                onMouseEnter={() => setHover(i)}
                onFocus={() => setHover(i)}
                onBlur={() => setHover(null)}
                aria-label={`${d.label}: ${d.total} investigations, ${d.completed} completed, ${d.failed} failed`}
              >
                <span className="activity__bar" style={{ height: h }} />
                {hover === i && (
                  <span className={`activity__tip${i > data.length - 4 ? " is-left" : ""}`} role="tooltip">
                    <strong>{d.label}</strong>
                    <span>
                      <b>{d.total}</b> investigation{d.total === 1 ? "" : "s"}
                    </span>
                    {d.total > 0 && (
                      <span className="faint">
                        {d.completed} completed · {d.failed} failed
                      </span>
                    )}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>
      <div className="activity__axis" aria-hidden>
        <span>{data[0]?.short}</span>
        <span>{data[Math.floor(data.length / 2)]?.short}</span>
        <span>Today</span>
      </div>
      <table className="sr-only">
        <caption>Investigations per day, last {days} days</caption>
        <thead>
          <tr>
            <th>Day</th>
            <th>Total</th>
            <th>Completed</th>
            <th>Failed</th>
          </tr>
        </thead>
        <tbody>
          {data.map((d) => (
            <tr key={d.key}>
              <td>{d.label}</td>
              <td>{d.total}</td>
              <td>{d.completed}</td>
              <td>{d.failed}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
