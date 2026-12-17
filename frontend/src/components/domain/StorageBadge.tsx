import { Cloud, Monitor } from "lucide-react";
import { isSaved, type HistoryEntry } from "../../lib/history";
import { Badge } from "../ui/Badge";

/** Where this investigation record lives: saved by the backend, or only in this browser. */
export function StorageBadge({ entry }: { entry: HistoryEntry }) {
  return isSaved(entry) ? (
    <Badge tone="slate" icon={<Cloud aria-hidden />} title="Saved by the backend. Opens from any browser.">
      Saved
    </Badge>
  ) : (
    <Badge
      tone="amber"
      icon={<Monitor aria-hidden />}
      title={
        entry.outcome === "failed"
          ? "Failed runs are kept only in this browser."
          : "Run before history saving existed, or the backend could not save it. Kept only in this browser."
      }
    >
      This browser only
    </Badge>
  );
}
