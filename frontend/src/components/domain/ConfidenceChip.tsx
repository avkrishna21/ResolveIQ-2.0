import type { ConfidenceLevel } from "../../lib/report";
import { CONFIDENCE_COLORS } from "./ConfidenceMeter";

const LEVELS: ConfidenceLevel[] = ["Low", "Medium", "High"];

/** Inline confidence indicator: 3-step gauge + text label (never color alone). */
export function ConfidenceChip({ level }: { level: ConfidenceLevel | null }) {
  if (!level) return <span className="conf-chip is-none">Not stated</span>;
  const idx = LEVELS.indexOf(level);
  return (
    <span className="conf-chip" title={`Model-stated confidence: ${level}`}>
      <span className="conf-chip__gauge" aria-hidden>
        {LEVELS.map((l, i) => (
          <i key={l} style={i <= idx ? { background: CONFIDENCE_COLORS[level] } : undefined} />
        ))}
      </span>
      {level}
    </span>
  );
}
