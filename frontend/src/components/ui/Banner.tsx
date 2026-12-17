import type { ReactNode } from "react";
import { CircleAlert, CircleCheck, Info, RefreshCw, TriangleAlert } from "lucide-react";
import { ApiError } from "../../api/client";
import { Badge } from "./Badge";
import { Button } from "./Button";

type Tone = "info" | "warning" | "error" | "success";

const ICONS: Record<Tone, ReactNode> = {
  info: <Info aria-hidden />,
  warning: <TriangleAlert aria-hidden />,
  error: <CircleAlert aria-hidden />,
  success: <CircleCheck aria-hidden />,
};

interface BannerProps {
  tone?: Tone;
  title: ReactNode;
  children?: ReactNode;
  actions?: ReactNode;
  icon?: ReactNode;
}

export function Banner({ tone = "info", title, children, actions, icon }: BannerProps) {
  return (
    <div className={`banner banner--${tone}`} role={tone === "error" ? "alert" : "status"}>
      {icon ?? ICONS[tone]}
      <div className="banner__body">
        <div className="banner__title">{title}</div>
        {children && <div className="banner__msg">{children}</div>}
      </div>
      {actions && <div className="banner__actions">{actions}</div>}
    </div>
  );
}

/** Renders a real backend/network error exactly as received. */
export function ErrorBanner({ error, onRetry, hint }: { error: unknown; onRetry?: () => void; hint?: ReactNode }) {
  const e = error instanceof ApiError ? error : null;
  const title = e?.title ?? "Something went wrong";
  const message = e?.message ?? (error instanceof Error ? error.message : String(error));
  return (
    <Banner
      tone={e?.kind === "aborted" ? "warning" : "error"}
      title={
        <>
          {title}
          {e?.status != null && (
            <Badge tone="red" square>
              HTTP {e.status}
            </Badge>
          )}
        </>
      }
      actions={
        onRetry && (
          <Button size="sm" icon={<RefreshCw aria-hidden />} onClick={onRetry}>
            Retry
          </Button>
        )
      }
    >
      <span className="mono" style={{ fontSize: 12 }}>
        {message}
      </span>
      {hint && <div style={{ marginTop: 6 }}>{hint}</div>}
    </Banner>
  );
}
