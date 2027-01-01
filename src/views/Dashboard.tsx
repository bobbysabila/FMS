"use client";

import { lazy, Suspense, useEffect, useState } from "react";
import { alerts, planCalc, shiftModel, useStoreSelector, useTick, lastEv, type State } from "../lib/store";
import { dl, fmt, pct1, dur, addDays, CODE, CATS, type CatKey } from "../data/ffp";
import {
  Btn,
  Chip,
  Kpi,
  PageHead,
  Panel,
  type Route,
} from "../components/ui";
import {
  CalendarClock,
  Radio,
  Clock,
  ChevronRight,
  BarChart3,
  ListChecks,
  Gauge,
} from "lucide-react";

const Donut = lazy(() => import("../components/charts").then((module) => ({ default: module.Donut })));
const SimpleBarChart = lazy(() => import("../components/charts").then((module) => ({ default: module.SimpleBarChart })));

function ChartPlaceholder({ height = 180, wide = false }: { height?: number; wide?: boolean }) {
  return <div aria-hidden="true" className={`animate-pulse rounded-lg bg-tint/40 ${wide ? "w-full" : "min-w-[168px] flex-1"}`} style={{ height }} />;
}

const selectDashboardState = (state: State) => ({
  act: state.act,
  archivedMachines: state.archivedMachines,
  date: state.date,
  dayStart: state.dayStart,
  machines: state.machines,
  plans: state.plans,
  shifts: state.shifts,
});

export default function Dashboard({ go }: { go: (r: Route) => void }) {
  const s = useStoreSelector(selectDashboardState);
  const [chartsReady, setChartsReady] = useState(false);
  useEffect(() => {
    let complete = false;
    let timeoutId = 0;
    let idleId: number | undefined;
    const reveal = () => {
      if (complete) return;
      complete = true;
      window.clearTimeout(timeoutId);
      setChartsReady(true);
    };
    const idleWindow = window as Window & {
      requestIdleCallback?: (callback: () => void, options?: { timeout: number }) => number;
      cancelIdleCallback?: (handle: number) => void;
    };
    timeoutId = window.setTimeout(reveal, 350);
    idleId = idleWindow.requestIdleCallback?.(reveal, { timeout: 350 });
    return () => {
      complete = true;
      window.clearTimeout(timeoutId);
      if (idleId !== undefined) idleWindow.cancelIdleCallback?.(idleId);
    };
  }, []);

  const c = planCalc(s, s.date);
  const al = alerts(s);
  const live = Object.values(s.shifts).find((r) => r.state === "live");
  const now = useTick(1000, Boolean(live));
  const lm = live ? shiftModel(s, live, now) : null;
  const act = s.act[s.date];
  const actual = act ? act.day + act.night : 0;

  const up = s.machines.filter((m) => m.status === "up").length;
  const sb = s.machines.filter((m) => m.status === "standby").length;
  const dn = s.machines.filter((m) => m.status === "down").length;

  const recent = Object.values(s.shifts)
    .sort((a, b) => b.start - a.start)
    .slice(0, 5);

  // Bucket machines by their current TUM status so tooltips can list them.
  const bucketOf = (cat?: CatKey) =>
    cat === "OT" ? 0 : cat === "OD" || cat === "DS" ? 1 : cat === "SB" ? 2 : 3;
  const liveMachines: string[][] = [[], [], [], []];
  if (lm && live) {
    lm.units.forEach((u) => {
      const last = lastEv(live.units[u.id]);
      const cat = last ? CODE[last.c]?.cat : undefined;
      liveMachines[bucketOf(cat)].push(u.id);
    });
  }
  const liveShiftData = lm
    ? [
        { name: "Ready", value: lm.K.ot, machines: liveMachines[0] },
        { name: "Delay", value: lm.K.od, machines: liveMachines[1] },
        { name: "Standby", value: lm.K.os, machines: liveMachines[2] },
        { name: "Down", value: lm.K.dn, machines: liveMachines[3] },
      ]
    : [
        { name: "Ready", value: 0, machines: [] },
        { name: "Delay", value: 0, machines: [] },
        { name: "Standby", value: 1, machines: [] },
        { name: "Down", value: 0, machines: [] },
      ];
  // Same palette as the TUM code book / status colours used across the app.
  const liveShiftColors = [CATS.OT.c, CATS.OD.c, CATS.SB.c, "var(--dn)"];

  const fleetStatusData = [
    { name: "Up", value: up, machines: s.machines.filter((m) => m.status === "up").map((m) => m.id) },
    { name: "Standby", value: sb, machines: s.machines.filter((m) => m.status === "standby").map((m) => m.id) },
    { name: "Down", value: dn, machines: s.machines.filter((m) => m.status === "down").map((m) => m.id) },
  ];
  const fleetStatusColors = ["var(--up)", "var(--sb)", "var(--dn)"];

  // Week runs Monday → Sunday.
  const monday = addDays(s.date, -((new Date(s.date + "T00:00:00").getDay() + 6) % 7));
  const weekData = [];
  for (let i = 0; i < 7; i++) {
    const d = addDays(monday, i);
    const p = planCalc(s, d);
    const a = s.act[d];
    weekData.push({
      name: dl(d, { day: "numeric", month: "short" }),
      planned: p.totalL,
      actual: a ? a.day + a.night : 0,
    });
  }

  const needsAttentionUnits = lm
    ? lm.units.slice(0, 6).map((u) => {
        const unit = live!.units[u.id];
        const last = lastEv(unit);
        const code = last ? CODE[last.c] : null;
        return {
          id: u.id,
          code: code ? code.code : "---",
          desc: code ? code.d : "NO CODE",
          color: code ? CATS[code.cat].c : "var(--mut)",
          time: dur(now - (last?.t || now)),
        };
      })
    : [];

  return (
    <div className="@container space-y-6">
      <PageHead
        kicker={
          dl(s.date, { weekday: "long", day: "numeric", month: "long", year: "numeric" }) +
          " · " +
          (live?.shift || "No shift")
        }
        title="Dashboard"
      />

      <div className="grid grid-cols-1 gap-4 @min-[36rem]:grid-cols-2 @min-[58rem]:grid-cols-4">
        <Kpi
          label="Fleet available"
          value={`${up} of ${s.machines.length}`}
          sub={`${up} up · ${sb} standby · ${dn} down`}
          accent="var(--up)"
        />
        <Kpi
          label="Planned fuel today"
          value={c.p.cap > 0 ? fmt(c.totalL) + " L" : "Not set"}
          sub={c.p.cap > 0 ? `ceiling ${fmt(c.p.cap)} L` : "Enter a ceiling on the Plan page"}
          accent="var(--orange)"
        />
        <Kpi
          label="Actual fuel today"
          value={fmt(actual) + " L"}
          sub="Estimate from Fuel usage"
          accent="var(--orange)"
        />
        <Kpi
          label="Live shift"
          value={live ? `${Object.keys(live.units).length} units` : "Idle"}
          sub={live ? `${live.shift === "day" ? "Day" : "Night"} shift running` : "Start a shift in Dispatch"}
          accent="var(--dl)"
        />
      </div>

      <div className="grid grid-cols-1 gap-6 @min-[62rem]:grid-cols-3">
        <div className="min-w-0 @min-[62rem]:col-span-2">
          <Panel
            title="Live shift"
            className="flex h-full flex-col"
            bodyClass="flex flex-1 flex-col p-4"
            right={
              live ? (
                <Chip tone="up">
                  <Radio className="size-3 blip mr-1" /> Live
                </Chip>
              ) : (
                <Chip tone="neutral">Idle</Chip>
              )
            }
          >
            <div className="grid flex-1 grid-cols-1 items-center gap-6 @min-[40rem]:grid-cols-2">
              <div className="flex flex-wrap items-center justify-center gap-3">
                {chartsReady ? (
                  <Suspense fallback={<ChartPlaceholder />}>
                    <Donut
                      data={liveShiftData}
                      colors={liveShiftColors}
                      centerText={lm ? String(lm.units.length) : "0"}
                      centerSubtext="on shift"
                      valueFormatter={(v) => fmt(v / 3600000, 1) + " h"}
                    />
                  </Suspense>
                ) : <ChartPlaceholder />}
                <div className="space-y-2">
                  {liveShiftData.map((d, i) => (
                    <div key={d.name} className="flex items-center gap-2">
                      <i className="size-2.5 rounded-full" style={{ background: liveShiftColors[i] }} />
                      <span className="font-sans text-xs font-bold text-mut">{d.name}</span>
                    </div>
                  ))}
                </div>
              </div>

              <div className="space-y-3">
                <h3 className="font-sans text-[0.65rem] font-bold uppercase tracking-widest text-mut">
                  Needs Attention
                </h3>
                <div className="space-y-2">
                  {needsAttentionUnits.length > 0 ? (
                    needsAttentionUnits.map((u) => (
                      <div key={u.id} className="flex items-center justify-between gap-2 rounded-lg bg-tint/50 p-2">
                        <div className="flex min-w-0 items-center gap-3">
                          <span className="font-mono text-xs font-bold">{u.id}</span>
                          <span className="size-2 shrink-0 rounded-full" style={{ background: u.color }} />
                          <span className="font-sans text-[0.7rem] font-bold text-ink/80 truncate">
                            {u.code} {u.desc}
                          </span>
                        </div>
                        <span className="font-mono text-[0.7rem] text-mut">{u.time}</span>
                      </div>
                    ))
                  ) : (
                    <p className="py-4 text-center font-sans text-xs text-mut italic">No units on shift</p>
                  )}
                </div>
              </div>
            </div>

            <div className="mt-6 flex gap-3">
              <Btn variant="primary" className="flex-1" onClick={() => go("disp")}>
                Open dispatch
              </Btn>
              <Btn variant="default" className="flex-1" onClick={() => go("hist")}>
                View summary
              </Btn>
            </div>
          </Panel>
        </div>

        <div>
          <Panel
            title="Fleet status"
            right={<Chip>{s.machines.length} machines</Chip>}
            className="flex h-full flex-col"
            bodyClass="flex flex-1 flex-col p-4"
          >
            <div className="mb-6 flex flex-1 flex-wrap items-center justify-center gap-3">
              {chartsReady ? (
                <Suspense fallback={<ChartPlaceholder />}>
                  <Donut
                    data={fleetStatusData}
                    colors={fleetStatusColors}
                    centerText={String(up)}
                    centerSubtext="available"
                    valueFormatter={(v) => `${v} machine${v === 1 ? "" : "s"}`}
                  />
                </Suspense>
              ) : <ChartPlaceholder />}
              <div className="space-y-2">
                {fleetStatusData.map((d, i) => (
                  <div key={d.name} className="flex items-center justify-between w-24">
                    <div className="flex items-center gap-2">
                      <i className="size-2.5 rounded-full" style={{ background: fleetStatusColors[i] }} />
                      <span className="font-sans text-xs font-bold text-mut">{d.name}</span>
                    </div>
                    <span className="font-mono text-xs font-bold">{d.value}</span>
                  </div>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              {["Haul truck", "Excavator", "Dozer", "Aux"].map((type) => {
                const count = s.machines.filter((m) => m.type === type).length;
                return (
                  <div
                    key={type}
                    className="flex items-center gap-2 p-2 rounded-lg bg-tint/30 border border-line/50"
                  >
                    <span className="font-sans text-[0.7rem] font-bold text-mut">
                      {count} {type}
                      {count === 1 ? "" : "s"}
                    </span>
                  </div>
                );
              })}
            </div>
          </Panel>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 @min-[62rem]:grid-cols-3">
        <div className="min-w-0 @min-[62rem]:col-span-2">
          <Panel
            title="Fuel this week"
            right={
              <Chip tone="neutral">
                {weekData[0].name} to {weekData[6].name}
              </Chip>
            }
          >
            {chartsReady ? (
              <Suspense fallback={<ChartPlaceholder height={260} wide />}>
                <SimpleBarChart
                  data={weekData}
                  xAxisKey="name"
                  bars={[
                    { key: "planned", color: "var(--mut)", name: "Planned" },
                    { key: "actual", color: "var(--orange)", name: "Actual" },
                  ]}
                  height={260}
                />
              </Suspense>
            ) : <ChartPlaceholder height={260} wide />}
          </Panel>
        </div>

        <div>
          <Panel title="Needs attention" right={<Chip>{al.length}</Chip>} bodyClass="p-0">
            <div className="max-h-[300px] overflow-y-auto">
              {al.map((a, i) => (
                <button
                  key={i}
                  onClick={() => a.route && go(a.route as Route)}
                  className="w-full flex items-center justify-between px-5 py-3 border-b border-line last:border-b-0 hover:bg-tint transition-colors group"
                >
                  <div className="flex items-center gap-3">
                    <span
                      className={`size-2 rounded-full ${
                        a.level === "crit" ? "bg-dn" : a.level === "warn" ? "bg-dl" : "bg-sb"
                      }`}
                    />
                    <span className="font-sans text-xs font-bold text-ink/80 text-left">
                      {a.title}: {a.detail}
                    </span>
                  </div>
                  <ChevronRight className="size-4 text-mut group-hover:text-ink" />
                </button>
              ))}
              {al.length === 0 && (
                <p className="p-8 text-center font-sans text-xs text-mut italic">No alerts</p>
              )}
            </div>
          </Panel>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 @min-[62rem]:grid-cols-3">
        <div className="min-w-0 @min-[62rem]:col-span-2">
          <Panel
            title="Recent shifts"
            right={
              <Btn variant="ghost" onClick={() => go("hist")}>
                All shifts
              </Btn>
            }
            bodyClass="p-0"
          >
            <div className="overflow-x-auto">
              <table className="tbl">
                <thead>
                  <tr className="border-b border-line">
                    <th>DATE</th>
                    <th>SHIFT</th>
                    <th className="n">UNITS</th>
                    <th className="n">AVAIL.</th>
                    <th className="n">UTIL.</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {recent.map((r) => {
                    const m = shiftModel(s, r, now);
                    return (
                      <tr key={r.date + r.shift} className="hover:bg-tint transition-colors group">
                        <td className="font-sans font-bold">{dl(r.date)}</td>
                        <td className="font-sans text-mut font-semibold uppercase">{r.shift}</td>
                        <td className="n tabular-nums font-bold">{m.units.length}</td>
                        <td className="n tabular-nums font-bold">{pct1(m.K.avail)}</td>
                        <td className="n tabular-nums font-bold">{pct1(m.K.util)}</td>
                        <td className="n">
                          <Btn variant="default" className="py-1 px-3 text-xs" onClick={() => go("hist")}>
                            Open
                          </Btn>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </Panel>
        </div>

        <div>
          <Panel title="Go to">
            <div className="grid grid-cols-2 gap-3">
              {[
                { r: "plan", label: "Plan", sub: "Fuel ceiling", icon: CalendarClock },
                { r: "disp", label: "Dispatch", sub: "Run a shift", icon: Radio },
                { r: "act", label: "Fuel usage", sub: "Estimate", icon: BarChart3 },
                { r: "hist", label: "Shifts", sub: "Saved reports", icon: Clock },
                { r: "codes", label: "Codes", sub: "TUM statuses", icon: ListChecks },
                { r: "rates", label: "Burn rates", sub: "Fleet status", icon: Gauge },
              ].map((link) => {
                const Icon = link.icon;
                return (
                  <button
                    key={link.r}
                    onClick={() => go(link.r as Route)}
                    className="flex flex-col items-start p-3 rounded-xl border border-line bg-tint/30 hover:border-orange/50 hover:bg-orange/5 transition-all text-left group"
                  >
                    <Icon className="size-5 text-mut group-hover:text-orange mb-2" />
                    <span className="font-sans text-xs font-bold text-ink">{link.label}</span>
                    <span className="font-sans text-[0.65rem] text-mut">{link.sub}</span>
                  </button>
                );
              })}
            </div>
          </Panel>
        </div>
      </div>
    </div>
  );
}
