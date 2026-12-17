import { Badge, type Tone } from "../ui/Badge";

const TONES: Record<string, Tone> = {
  critical: "red",
  high: "amber",
  medium: "violet",
  low: "slate",
};

export function SeverityBadge({ severity }: { severity: string | null | undefined }) {
  if (!severity) return null;
  const key = severity.toLowerCase();
  return (
    <Badge tone={TONES[key] ?? "slate"} dot square>
      {key.charAt(0).toUpperCase() + key.slice(1)}
    </Badge>
  );
}

const STATUS_TONES: Record<string, Tone> = {
  open: "red",
  investigating: "amber",
  resolved: "green",
};

/** Incident status AS STORED in memory metadata. Not a live production signal. */
export function StatusBadge({ status }: { status: string | null | undefined }) {
  if (!status) return null;
  const key = status.toLowerCase();
  return (
    <Badge tone={STATUS_TONES[key] ?? "slate"} title="Status recorded in Hindsight memory metadata">
      {key}
    </Badge>
  );
}
