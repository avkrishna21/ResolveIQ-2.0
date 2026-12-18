import { readiness, useHealth } from "../../hooks/useHealth";
import { Badge } from "../ui/Badge";

/** Compact pill reflecting the latest real GET /health result. */
export function BackendStatusPill() {
  const { state } = useHealth();
  const r = readiness(state);
  switch (r) {
    case "checking":
      return <Badge dot>Checking backend…</Badge>;
    case "ready":
      return (
        <Badge tone="green" dot="live" title={`Hindsight bank "${state.data?.dependencies.memory.bank_id}" is ready`}>
          Backend online
        </Badge>
      );
    case "degraded":
      return (
        <Badge tone="amber" dot title={state.data?.dependencies.memory.error ?? "Memory bank not ready"}>
          Memory unavailable
        </Badge>
      );
    case "offline":
      return (
        <Badge tone="red" dot title={state.error?.message}>
          Backend offline
        </Badge>
      );
  }
}