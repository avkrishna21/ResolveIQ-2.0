import { lazy, Suspense } from "react";
import { BrowserRouter, Route, Routes, useNavigate } from "react-router";
import { Compass } from "lucide-react";
import { AppShell } from "./components/layout/AppShell";
import { Button } from "./components/ui/Button";
import { Card } from "./components/ui/Card";
import { EmptyState } from "./components/ui/EmptyState";
import { HealthContext, useHealthPoller } from "./hooks/useHealth";
import { SkeletonLines } from "./components/ui/Skeleton";

// Route-level code splitting: each page loads on first visit.
const OverviewPage = lazy(() => import("./pages/OverviewPage").then((m) => ({ default: m.OverviewPage })));
const InvestigatePage = lazy(() => import("./pages/InvestigatePage").then((m) => ({ default: m.InvestigatePage })));
const ReportPage = lazy(() => import("./pages/ReportPage").then((m) => ({ default: m.ReportPage })));
const MemoryPage = lazy(() => import("./pages/MemoryPage").then((m) => ({ default: m.MemoryPage })));
const HistoryPage = lazy(() => import("./pages/HistoryPage").then((m) => ({ default: m.HistoryPage })));

export function App() {
  const health = useHealthPoller();
  return (
    <HealthContext.Provider value={health}>
      <BrowserRouter>
        <AppShell>
          <Suspense
            fallback={
              <Card>
                <SkeletonLines lines={4} />
              </Card>
            }
          >
          <Routes>
            <Route path="/" element={<OverviewPage />} />
            <Route path="/investigate" element={<InvestigatePage />} />
            <Route path="/investigations/:id" element={<ReportPage />} />
            <Route path="/memory" element={<MemoryPage />} />
            <Route path="/history" element={<HistoryPage />} />
            <Route path="*" element={<NotFound />} />
          </Routes>
          </Suspense>
        </AppShell>
      </BrowserRouter>
    </HealthContext.Provider>
  );
}

function NotFound() {
  const navigate = useNavigate();
  return (
    <Card>
      <EmptyState icon={<Compass aria-hidden />} title="Page not found" actions={<Button onClick={() => navigate("/")}>Go to overview</Button>}>
        That route doesn't exist in ResolveIQ.
      </EmptyState>
    </Card>
  );
}
