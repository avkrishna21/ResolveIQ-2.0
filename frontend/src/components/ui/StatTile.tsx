import type { CSSProperties, ReactNode } from "react";
import { Skeleton } from "./Skeleton";

interface StatTileProps {
  label: ReactNode;
  icon?: ReactNode;
  value: ReactNode;
  hint?: ReactNode;
  accent?: string;
  loading?: boolean;
}

export function StatTile({ label, icon, value, hint, accent, loading }: StatTileProps) {
  return (
    <div className="card stat" style={accent ? ({ "--stat-accent": accent } as CSSProperties) : undefined}>
      <div className="stat__label">
        {icon}
        {label}
      </div>
      <div className="stat__value">{loading ? <Skeleton width={72} height={28} /> : value}</div>
      {hint && <div className="stat__hint">{hint}</div>}
    </div>
  );
}
