import { CircleX, ShieldAlert, ShieldCheck } from "lucide-react";
import { Badge } from "../ui/Badge";

/**
 * Verification reflects ONLY the backend's `production_resolution_verified`
 * flag. Anything other than an explicit `true` is shown as unverified.
 */
export function VerificationBadge({ verified, failed }: { verified: boolean | undefined; failed?: boolean }) {
  if (failed) {
    return (
      <Badge tone="red" icon={<CircleX aria-hidden />} title="The investigation request failed. Nothing was verified.">
        Run failed
      </Badge>
    );
  }
  if (verified === true) {
    return (
      <Badge tone="green" icon={<ShieldCheck aria-hidden />} title="The backend reported production_resolution_verified = true">
        Verified by backend
      </Badge>
    );
  }
  return (
    <Badge
      tone="amber"
      icon={<ShieldAlert aria-hidden />}
      title="The backend reported production_resolution_verified = false. Human verification is required."
    >
      Unverified
    </Badge>
  );
}
