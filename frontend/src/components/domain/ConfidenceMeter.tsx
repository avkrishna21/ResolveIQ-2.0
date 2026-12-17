import type { ConfidenceLevel } from "../../lib/report";

const LEVELS: ConfidenceLevel[] = ["Low", "Medium", "High"];
// Ordinal scale → one hue, increasing strength (validated against the dark surface).
export const CONFIDENCE_COLORS: Record<ConfidenceLevel, string> = {
  Low: "var(--conf-low)",
  Medium: "var(--conf-medium)",
  High: "var(--conf-high)",
};
const COLORS = CONFIDENCE_COLORS;

/**
 * Shows the single confidence label the model stated (Low / Medium / High).
 * When the model didn't state one, we say so rather than guessing.
 */
export function ConfidenceMeter({ level }: { level: ConfidenceLevel | null }) {
  const idx = level ? LEVELS.indexOf(level) : -1;
  return (
    <div className="confidence" aria-label={level ? `Model-stated confidence: ${level}` : "Confidence not stated"}>
      <div className="confidence__row">
        <span className="confidence__level" style={{ color: level ? "var(--text)" : "var(--text-muted)" }}>
          {level ?? "Not stated"}
        </span>
        <span className="xsmall faint">Model-stated</span>
      </div>
      <div className="confidence__bars" aria-hidden>
        {LEVELS.map((l, i) => (
          <span key={l} className="confidence__bar" style={i <= idx && level ? { background: COLORS[level] } : undefined} />
        ))}
      </div>
      <div className="confidence__scale" aria-hidden>
        {LEVELS.map((l) => (
          <span key={l}>{l}</span>
        ))}
      </div>
    </div>
  );
}
