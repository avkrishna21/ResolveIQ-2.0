import { useEffect, useState, type ReactNode } from "react";
import { NavLink, useLocation, useNavigate } from "react-router";
import { ChevronRight, Database, History, LayoutDashboard, Menu, Radar, RefreshCw, ScanSearch, X } from "lucide-react";
import { BACKEND_LABEL } from "../../api/client";
import { readiness, useHealth } from "../../hooks/useHealth";
import { useHistory } from "../../lib/history";
import { formatRelative } from "../../lib/format";
import { BackendStatusPill } from "../domain/BackendStatus";
import { Badge } from "../ui/Badge";
import { Button } from "../ui/Button";

const NAV = [
  { to: "/", label: "Overview", icon: LayoutDashboard, end: true },
  { to: "/investigate", label: "Investigate", icon: ScanSearch },
  { to: "/memory", label: "Memory", icon: Database },
  { to: "/history", label: "History", icon: History },
] as const;

const CRUMBS: [RegExp, string][] = [
  [/^\/$/, "Overview"],
  [/^\/investigate/, "New investigation"],
  [/^\/investigations\//, "Investigation report"],
  [/^\/memory/, "Hindsight memory"],
  [/^\/history/, "Investigation history"],
];

export function AppShell({ children }: { children: ReactNode }) {
  const [navOpen, setNavOpen] = useState(false);
  const location = useLocation();
  const history = useHistory();
  const crumb = CRUMBS.find(([re]) => re.test(location.pathname))?.[1] ?? "Not found";
  const navigate = useNavigate();

  // "N" → new investigation (ignored while typing or with modifiers).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() !== "n" || e.metaKey || e.ctrlKey || e.altKey || e.repeat) return;
      const t = e.target as HTMLElement | null;
      if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
      e.preventDefault();
      navigate("/investigate");
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [navigate]);

  useEffect(() => setNavOpen(false), [location.pathname]);
  useEffect(() => {
    document.title = `${crumb} · ResolveIQ`;
  }, [crumb]);

  return (
    <div className={`shell${navOpen ? " nav-open" : ""}`}>
      <aside className="sidebar" aria-label="Primary">
        <div className="row row--between">
          <div className="brand">
            <div className="brand__mark">
              <Radar aria-hidden />
            </div>
            <div>
              <div className="brand__name">
                Resolve<em>IQ</em>
              </div>
              <div className="brand__sub">Incident intelligence</div>
            </div>
          </div>
          <Button
            variant="ghost"
            iconOnly
            className="topbar__menu"
            aria-label="Close navigation"
            icon={<X aria-hidden />}
            onClick={() => setNavOpen(false)}
          />
        </div>

        <nav className="nav">
          <div className="nav__section">Workspace</div>
          {NAV.map(({ to, label, icon: Icon, ...rest }) => (
            <NavLink key={to} to={to} end={"end" in rest} className="nav__link">
              <Icon aria-hidden />
              {label}
              {to === "/history" && history.length > 0 && <span className="nav__count">{history.length}</span>}
              {to === "/investigate" && (
                <kbd className="nav__kbd" title="Press N anywhere">
                  N
                </kbd>
              )}
            </NavLink>
          ))}
        </nav>

        <div className="sidebar__foot">
          <ConnectionPanel />
        </div>
      </aside>

      {navOpen && <div className="scrim" onClick={() => setNavOpen(false)} aria-hidden />}

      <div className="main">
        <header className="topbar">
          <Button
            variant="ghost"
            iconOnly
            className="topbar__menu"
            aria-label="Open navigation"
            icon={<Menu aria-hidden />}
            onClick={() => setNavOpen(true)}
          />
          <div className="topbar__crumbs">
            <span className="hide-sm">ResolveIQ</span>
            <ChevronRight aria-hidden className="hide-sm" />
            <strong>{crumb}</strong>
          </div>
          <div className="topbar__spacer" />
          <BackendStatusPill />
        </header>
        <main className="content">{children}</main>
      </div>
    </div>
  );
}

function ConnectionPanel() {
  const { state, refresh } = useHealth();
  const r = readiness(state);
  return (
    <div className="conn">
      <div className="conn__row">
        <span>Backend</span>
        <button
          className="btn btn--ghost btn--sm btn--icon"
          onClick={refresh}
          aria-label="Re-check backend health"
          title="Re-check now"
        >
          <RefreshCw aria-hidden />
        </button>
      </div>
      <div className="conn__row">
        <span className="mono">{BACKEND_LABEL.replace("http://", "")}</span>
        <Badge tone={r === "ready" ? "green" : r === "degraded" ? "amber" : r === "offline" ? "red" : "slate"} dot>
          {r === "ready" ? "OK" : r === "degraded" ? "Degraded" : r === "offline" ? "Down" : "…"}
        </Badge>
      </div>
      <div className="conn__row">
        <span>Memory bank</span>
        <span className="mono">{state.data?.dependencies.memory.bank_id ?? "—"}</span>
      </div>
      {state.checkedAt && <div className="faint">Checked {formatRelative(state.checkedAt.toISOString())}</div>}
    </div>
  );
}
