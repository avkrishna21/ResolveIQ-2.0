import type { ReactNode } from "react";

interface CardProps {
  title?: ReactNode;
  subtitle?: ReactNode;
  eyebrow?: ReactNode;
  icon?: ReactNode;
  actions?: ReactNode;
  variant?: "default" | "hypothesis" | "evidence" | "warning";
  flush?: boolean;
  className?: string;
  children?: ReactNode;
  as?: "section" | "div" | "article";
  id?: string;
}

export function Card({
  title,
  subtitle,
  eyebrow,
  icon,
  actions,
  variant = "default",
  flush,
  className,
  children,
  as: Tag = "section",
  id,
}: CardProps) {
  const cls = ["card", variant !== "default" && `card--${variant}`, flush && "card--flush", className]
    .filter(Boolean)
    .join(" ");
  const hasHead = title || subtitle || eyebrow || actions;
  return (
    <Tag className={cls} id={id}>
      {hasHead && (
        <header className="card__head">
          <div className="card__titles">
            {eyebrow && <div className="card__eyebrow">{eyebrow}</div>}
            {title && (
              <h2 className="card__title">
                {icon}
                {title}
              </h2>
            )}
            {subtitle && <p className="card__subtitle">{subtitle}</p>}
          </div>
          {actions && <div className="card__actions">{actions}</div>}
        </header>
      )}
      {children !== undefined && <div className="card__body">{children}</div>}
    </Tag>
  );
}
