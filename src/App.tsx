"use client";

import { useEffect, useState } from "react";
import { StoreProvider, useStore, nowShift } from "./lib/store";
import { AnimatePresence, motion } from "motion/react";
import {
  BarChart3,
  BookOpen,
  ClipboardList,
  Gauge,
  LayoutDashboard,
  ListChecks,
  Moon,
  Radio,
  RotateCcw,
  Sun,
} from "lucide-react";
import { Chip, type Route } from "./components/ui";
import Dashboard from "./views/Dashboard";
import Plan from "./views/Plan";
import Dispatch from "./views/Dispatch";
import Actuals from "./views/Actuals";
import Shifts from "./views/Shifts";
import Codes from "./views/Codes";
import Rates from "./views/Rates";
import { useClock } from "./lib/hooks";

const NAV: { id: Route; label: string; icon: typeof Gauge }[] = [
  { id: "dash", label: "Dashboard", icon: LayoutDashboard },
  { id: "plan", label: "Plan", icon: ClipboardList },
  { id: "disp", label: "Dispatch", icon: Radio },
  { id: "act", label: "Actuals", icon: BarChart3 },
  { id: "hist", label: "Shifts", icon: ListChecks },
  { id: "codes", label: "Codes", icon: BookOpen },
  { id: "rates", label: "Burn rates", icon: Gauge },
];

function Logo() {
  return (
    <div className="flex items-center gap-2.5">
      <span className="flex size-8 items-center justify-center rounded-lg bg-orange">
        <svg viewBox="0 0 24 24" className="size-5" aria-hidden>
          <path
            d="M12 3c4 5.2 6.5 8.7 6.5 12a6.5 6.5 0 0 1-13 0C5.5 11.7 8 8.2 12 3z"
            fill="#fff"
          />
        </svg>
      </span>
      <span className="leading-none">
        <b className="block font-display text-sm font-extrabold uppercase tracking-tight text-ink [font-stretch:120%]">
          Fleet Management
        </b>
        <span className="block font-mono text-[0.58rem] uppercase tracking-[0.24em] text-mut">
          System
        </span>
      </span>
    </div>
  );
}

function Shell() {
  const { s, set, reset } = useStore();
  const [route, setRoute] = useState<Route>("dash");
  const time = useClock();
  const live = Object.values(s.shifts).find((r) => r.state === "live");

  const go = (r: Route) => {
    setRoute(r);
    window.scrollTo({ top: 0 });
  };

  const toggleTheme = () => set((d) => (d.theme = d.theme === "dark" ? "light" : "dark"));

  const navBtn = (n: (typeof NAV)[number], mobile = false) => {
    const on = route === n.id;
    const Icon = n.icon;
    return (
      <button
        key={n.id}
        onClick={() => go(n.id)}
        className={`flex items-center gap-3 whitespace-nowrap px-4 py-3 font-sans text-sm font-bold tracking-tight transition-all duration-200 ${
          mobile ? "rounded-lg border border-line" : "mx-3 rounded-xl"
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
        <Icon className={`size-4.5 ${on ? (mobile ? "text-white" : "text-orange") : "text-mut/60"}`} />
        {n.label}
      </button>
    );
  };

  const pages: Record<Route, React.ReactNode> = {
    dash: <Dashboard go={go} />,
    plan: <Plan go={go} />,
    disp: <Dispatch go={go} />,
    act: <Actuals />,
    hist: <Shifts go={go} />,
    codes: <Codes />,
    rates: <Rates />,
  };

  return (
    <div className="min-h-screen bg-bg text-ink">
      {/* ---- desktop rail ---- */}
      <aside className="no-print fixed inset-y-0 left-0 z-40 hidden w-56 flex-col border-r border-line bg-card lg:flex">
        <div className="border-b border-line px-4 py-4">
          <Logo />
        </div>
        <nav className="flex-1 overflow-y-auto py-3">
          {NAV.map((n) => navBtn(n))}
        </nav>
        <div className="border-t border-line p-3">
          <div className="mb-3 flex items-center justify-between font-mono text-[0.6rem] uppercase tracking-wider text-mut">
            <span>{time}</span>
            <span className="flex items-center gap-1.5">
              <i className={`size-1.5 rounded-full ${live ? "bg-dl blip" : "bg-line2"}`} />
              {live ? "shift live" : "idle"}
            </span>
          </div>
          <div className="flex gap-2">
            <button
              onClick={toggleTheme}
              className="flex flex-1 items-center justify-center gap-2 border border-line2 px-2 py-2 font-mono text-[0.62rem] uppercase tracking-wider text-mut transition-colors hover:border-hi hover:text-hi"
              aria-label="Toggle theme"
            >
              {s.theme === "dark" ? <Sun className="size-3.5" /> : <Moon className="size-3.5" />}
              {s.theme}
            </button>
            <button
              onClick={reset}
              className="flex items-center justify-center border border-line2 px-2.5 py-2 text-mut transition-colors hover:border-dn hover:text-dn"
              aria-label="Reset all saved data"
              title="Reset all saved data"
            >
              <RotateCcw className="size-3.5" />
            </button>
          </div>
          <p className="mt-3 font-mono text-[0.55rem] leading-relaxed text-mut">
            All data stays in this browser. Nothing is sent anywhere.
          </p>
        </div>
      </aside>

      {/* ---- mobile header ---- */}
      <header className="no-print sticky top-0 z-40 border-b border-line bg-card lg:hidden">
        <div className="flex items-center justify-between px-4 py-3">
          <Logo />
          <div className="flex items-center gap-2">
            <span className="font-mono text-[0.62rem] uppercase text-mut">{time}</span>
            <button
              onClick={toggleTheme}
              className="border border-line2 p-2 text-mut transition-colors hover:border-hi hover:text-hi"
              aria-label="Toggle theme"
            >
              {s.theme === "dark" ? <Sun className="size-4" /> : <Moon className="size-4" />}
            </button>
          </div>
        </div>
        <div className="flex gap-1.5 overflow-x-auto px-3 pb-2">
          {NAV.map((n) => navBtn(n, true))}
        </div>
      </header>

      {/* ---- content ---- */}
      <main className="px-4 py-6 lg:pl-60 lg:pr-8 lg:py-8">
        <div className="mx-auto max-w-[1440px]">
          <AnimatePresence mode="wait">
            <motion.div
              key={route}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
            >
              {pages[route]}
            </motion.div>
          </AnimatePresence>

          <footer className="no-print mt-10 flex flex-wrap items-center justify-between gap-3 border-t border-line pt-5 font-mono text-[0.6rem] uppercase tracking-wider text-mut">
            <span>Fleet Management System</span>
            <span className="flex items-center gap-3">
              <Chip>{s.machines.length} machines</Chip>
              <Chip>{Object.keys(s.plans).length} plans</Chip>
              <Chip>{Object.keys(s.shifts).length} shifts</Chip>
            </span>
            <span>Current shift window: {nowShift(s.dayStart).shift} · local storage only</span>
          </footer>
        </div>
      </main>
    </div>
  );
}

export default function App() {
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  if (!mounted) {
    return <div className="min-h-screen bg-bg text-ink" />;
  }

  return (
    <StoreProvider>
      <Shell />
    </StoreProvider>
  );
}
