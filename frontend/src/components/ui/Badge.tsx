import type { ReactNode } from "react";

export type Tone = "slate" | "blue" | "violet" | "green" | "amber" | "red";

interface BadgeProps {
  tone?: Tone;
  icon?: ReactNode;
  dot?: boolean | "live";
  square?: boolean;
  title?: string;
  children: ReactNode;
}

export function Badge({ tone = "slate", icon, dot, square, title, children }: BadgeProps) {
  const cls = ["badge", tone !== "slate" && `badge--${tone}`, square && "badge--square"].filter(Boolean).join(" ");
  return (
    <span className={cls} title={title}>
      {dot && <span className={`dot${dot === "live" ? " dot--live" : ""}`} aria-hidden />}
      {icon}
      {children}
    </span>
  );
}
