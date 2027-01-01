"use client";

import { lazy, Suspense, useEffect, useState, useSyncExternalStore } from "react";
import { StoreProvider, useStoreActions, useStoreSelector, nowShift, type State } from "./lib/store";
import { AnimatePresence, motion } from "motion/react";
import {
  BookOpen,
  ClipboardList,
  Gauge,
  LayoutDashboard,
  FileText,
  ListChecks,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  Radio,
  RotateCcw,
  Sun,
  Users,
} from "lucide-react";
import { Chip, type Route } from "./components/ui";
import { ClockProvider, useClock } from "./lib/hooks";
import { OperatorQualificationsProvider } from "./lib/operator-qualifications";

const Dashboard = lazy(() => import("./views/Dashboard"));
const Plan = lazy(() => import("./views/Plan"));
const Dispatch = lazy(() => import("./views/Dispatch"));
const Shifts = lazy(() => import("./views/Shifts"));
const Reports = lazy(() => import("./views/Reports"));
const Codes = lazy(() => import("./views/Codes"));
const Operators = lazy(() => import("./views/Operators"));
const Rates = lazy(() => import("./views/Rates"));

const subscribeNever = () => () => {};
const getClientHydrationSnapshot = () => true;
const getServerHydrationSnapshot = () => false;
const selectShellState = (state: State) => ({
  theme: state.theme,
  machines: state.machines,
  planCount: Object.keys(state.plans).length,
  shiftCount: Object.keys(state.shifts).length,
  live: Object.values(state.shifts).some((shift) => shift.state === "live"),
  dayStart: state.dayStart,
});

const NAV: { id: Route; label: string; icon: typeof Gauge }[] = [
  { id: "dash", label: "Dashboard", icon: LayoutDashboard },
  { id: "plan", label: "Plan", icon: ClipboardList },
  { id: "disp", label: "Dispatch", icon: Radio },
  { id: "hist", label: "Shifts", icon: ListChecks },
  { id: "reports", label: "Reports", icon: FileText },
  { id: "codes", label: "Codes", icon: BookOpen },
  { id: "operators", label: "Operators", icon: Users },
  { id: "rates", label: "Burn rates", icon: Gauge },
];

function ClockTime() {
  return <>{useClock()}</>;
}

function RouteLoading() {
  return <div role="status" className="min-h-[50vh] rounded-xl border border-line bg-card p-6 font-mono text-xs uppercase tracking-wider text-mut">Loading section…</div>;
}

function Logo({ collapsed = false }: { collapsed?: boolean }) {
  return (
    <div
      className={
        collapsed
          ? "flex w-full flex-col items-center gap-1 leading-none"
          : "flex items-center gap-2.5"
      }
      title={collapsed ? "Fleet Management System" : undefined}
    >
      <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-orange" aria-hidden>
        <svg viewBox="0 0 24 24" className="size-5">
          <path
            d="M12 3c4 5.2 6.5 8.7 6.5 12a6.5 6.5 0 0 1-13 0C5.5 11.7 8 8.2 12 3z"
            fill="#fff"
          />
        </svg>
      </span>
      {collapsed ? (
        <b className="block max-w-full truncate font-display text-[0.72rem] font-extrabold uppercase leading-none tracking-tight text-ink">
          FMS
        </b>
      ) : (
        <span className="leading-none">
          <b className="block font-display text-sm font-extrabold uppercase tracking-tight text-ink [font-stretch:120%]">
            Fleet Management
          </b>
          <span className="block font-mono text-[0.58rem] uppercase tracking-[0.24em] text-mut">
            System
          </span>
        </span>
      )}
    </div>
  );
}

function Shell() {
  const s = useStoreSelector(selectShellState);
  const { set, reset } = useStoreActions();
  const [route, setRoute] = useState<Route>("dash");
  const [collapsed, setCollapsed] = useState(() => {
    try {
      return localStorage.getItem("fms_sidebar_collapsed") === "1";
    } catch {
      return false;
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem("fms_sidebar_collapsed", collapsed ? "1" : "0");
    } catch {
      /* ignore */
    }
  }, [collapsed]);
  const live = s.live;

  const go = (r: Route) => {
    setRoute(r);
    window.scrollTo({ top: 0 });
  };

  const toggleTheme = () => set((d) => (d.theme = d.theme === "dark" ? "light" : "dark"));

  const navBtn = (n: (typeof NAV)[number], mobile = false) => {
    const on = route === n.id;
    const Icon = n.icon;
    const iconOnly = !mobile && collapsed;
    return (
      <button
        key={n.id}
        aria-current={on ? "page" : undefined}
        aria-label={n.label}
        title={iconOnly ? n.label : undefined}
        onClick={() => go(n.id)}
        className={`flex items-center gap-3 whitespace-nowrap font-sans text-sm font-bold tracking-tight transition-all duration-200 ${
          mobile
            ? "rounded-lg border border-line px-4 py-3"
            : `w-full rounded-none border-l-2 py-3 pr-4 ${iconOnly ? "justify-center pl-3.5" : "pl-4"} ${
                on ? "border-orange" : "border-transparent"
              }`
        } ${
          on
            ? mobile
              ? "bg-orange text-white shadow-lg"
              : "bg-orange/10 text-orange"
            : mobile
              ? "bg-card text-mut hover:bg-tint"
              : "text-mut hover:bg-tint hover:text-ink"
        }`}
      >
        <Icon className={`size-4.5 shrink-0 ${on ? (mobile ? "text-white" : "text-orange") : "text-mut/60"}`} />
        {iconOnly ? <span className="sr-only">{n.label}</span> : n.label}
      </button>
    );
  };

  const pages: Record<Route, React.ReactNode> = {
    dash: <Dashboard go={go} />,
    plan: <Plan go={go} />,
    disp: <Dispatch go={go} />,
    act: <Reports go={go} initialTab="fuel" />,
    hist: <Shifts go={go} />,
    reports: <Reports go={go} />,
    codes: <Codes />,
    operators: <Operators />,
    rates: <Rates go={go} />,
  };

  return (
    <div className="min-h-screen bg-bg text-ink">
      {/* ---- desktop rail ---- */}
      <aside
        className={`no-print fixed inset-y-0 left-0 z-40 hidden flex-col border-r border-line bg-card transition-[width] duration-200 lg:flex ${
          collapsed ? "w-16" : "w-56"
        }`}
      >
        <div className={`flex items-center border-b border-line ${collapsed ? "justify-center px-1 py-3" : "px-4 py-4"}`}>
          <Logo collapsed={collapsed} />
        </div>
        <nav aria-label="Fleet sections" className="flex-1 overflow-y-auto py-3">
          {NAV.map((n) => navBtn(n))}
        </nav>
        <div className={`border-t border-line p-3 ${collapsed ? "flex flex-col items-center" : ""}`}>
          {!collapsed && (
            <div className="mb-3 flex items-center justify-between font-mono text-[0.6rem] uppercase tracking-wider text-mut">
              <span><ClockTime /></span>
              <span className="flex items-center gap-1.5">
                <i className={`size-1.5 rounded-full ${live ? "bg-dl blip" : "bg-line2"}`} />
                {live ? "shift live" : "idle"}
              </span>
            </div>
          )}
          <div className={`mb-2 flex gap-2 ${collapsed ? "flex-col" : ""}`}>
            <button
              type="button"
              onClick={() => setCollapsed((v) => !v)}
              aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
              aria-expanded={!collapsed}
              title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
              className="flex flex-1 items-center justify-center gap-2 border border-line2 px-2 py-2 font-mono text-[0.62rem] uppercase tracking-wider text-mut transition-colors hover:border-hi hover:text-hi"
            >
              {collapsed ? <PanelLeftOpen className="size-3.5" /> : <PanelLeftClose className="size-3.5" />}
              {!collapsed && "Collapse"}
            </button>
          </div>
          <div className={`flex gap-2 ${collapsed ? "flex-col" : ""}`}>
            <button
              onClick={toggleTheme}
              className="flex flex-1 items-center justify-center gap-2 border border-line2 px-2 py-2 font-mono text-[0.62rem] uppercase tracking-wider text-mut transition-colors hover:border-hi hover:text-hi"
              aria-label="Toggle theme"
              title={collapsed ? `Theme: ${s.theme}` : undefined}
            >
              {s.theme === "dark" ? <Sun className="size-3.5" /> : <Moon className="size-3.5" />}
              {!collapsed && s.theme}
            </button>
            <button
              onClick={reset}
              className="flex items-center justify-center border border-line2 px-2.5 py-2 text-mut transition-colors hover:border-dn hover:text-dn"
              aria-label="Reset plans, shifts and actuals to demo data"
              title="Reset plans, shifts and actuals to demo data"
            >
              <RotateCcw className="size-3.5" />
            </button>
          </div>
          {!collapsed && (
            <p className="mt-3 font-mono text-[0.55rem] leading-relaxed text-mut">
              Machines, operators and qualifications are saved to this workspace.
            </p>
          )}
        </div>
      </aside>

      {/* ---- mobile header ---- */}
      <header className="no-print sticky top-0 z-40 border-b border-line bg-card lg:hidden">
        <div className="flex items-center justify-between px-4 py-3">
          <Logo />
          <div className="flex items-center gap-2">
            <span className="font-mono text-[0.62rem] uppercase text-mut"><ClockTime /></span>
            <button
              onClick={toggleTheme}
              className="border border-line2 p-2 text-mut transition-colors hover:border-hi hover:text-hi"
              aria-label="Toggle theme"
            >
              {s.theme === "dark" ? <Sun className="size-4" /> : <Moon className="size-4" />}
            </button>
          </div>
        </div>
        <nav aria-label="Fleet sections" className="flex gap-1.5 overflow-x-auto px-3 pb-2">
          {NAV.map((n) => navBtn(n, true))}
        </nav>
      </header>

      {/* ---- content ---- */}
      <main className={`min-w-0 overflow-x-clip px-4 py-6 lg:py-8 motion-safe:transition-[padding-left] motion-safe:duration-200 ${collapsed ? "lg:pl-20" : "lg:pl-60"}`}>
        <div className="w-full min-w-0">
          <AnimatePresence mode="wait">
            <motion.div
              key={route}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
            >
              <Suspense fallback={<RouteLoading />}>{pages[route]}</Suspense>
            </motion.div>
          </AnimatePresence>

          <footer className="no-print mt-10 flex flex-wrap items-center justify-between gap-3 border-t border-line pt-5 font-mono text-[0.6rem] uppercase tracking-wider text-mut">
            <span>Fleet Management System</span>
            <span className="flex items-center gap-3">
              <Chip>{s.machines.length} machines</Chip>
              <Chip>{s.planCount} plans</Chip>
              <Chip>{s.shiftCount} shifts</Chip>
            </span>
            <span>Current shift window: {nowShift(s.dayStart).shift}</span>
          </footer>
        </div>
      </main>
    </div>
  );
}

export default function App() {
  const mounted = useSyncExternalStore(
    subscribeNever,
    getClientHydrationSnapshot,
    getServerHydrationSnapshot
  );

  if (!mounted) return <div className="min-h-screen bg-bg text-ink" />;

  return (
    <ClockProvider>
      <StoreProvider>
        <OperatorQualificationsProvider>
          <Shell />
        </OperatorQualificationsProvider>
      </StoreProvider>
    </ClockProvider>
  );
}
