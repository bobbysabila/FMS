"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { produce } from "immer";
import {
  BUCKET_OF,
  CODE,
  CODES,
  addDays,
  appliesTo,
  dl,
  type Bucket,
  type CatKey,
  type Code,
  type MType,
  todayStr,
  ymd,
} from "../data/ffp";
import { seedMachines, type FleetRegistry, type Machine, type Priority } from "../data/machines";
import type { Operator } from "../data/operators";
import { useFleetRegistry } from "./fleet-registry";
import { staticPages } from "./api";

export type { Machine, MStatus, Priority } from "../data/machines";

/* ============================ types ============================ */

export type ShiftKey = "day" | "night";
export type PlanMode = "eq" | "prio" | "manual";

export type PlanDay = {
  cap: number;
  win: number;
  mode: PlanMode;
  ids: string[];
  hours: Record<string, { day: number; night: number }>;
};

export type Ev = { t: number; c: number; comment?: string };
export type Stamp = { t: number; n: string };
export type OperatorStamp = Stamp & { operatorId?: string };

export type Unit = {
  ev: Ev[];
  exc: string | null;
  asg: Stamp[];
  op: OperatorStamp[];
  loc: Stamp[];
  dump: Stamp[];
  /** Specific source location — dig units only. */
  source?: Stamp[];
};

export type ShiftRec = {
  date: string;
  shift: ShiftKey;
  start: number;
  end: number | null;
  state: "live" | "closed";
  units: Record<string, Unit>;
};

export type MeterReading = {
  start: number | null;
  end: number | null;
};

export type ActDay = {
  day: number;
  night: number;
  readings?: {
    day?: Record<string, MeterReading>;
    night?: Record<string, MeterReading>;
  };
};

export type Act = Record<string, ActDay>;

/* ---- editable equipment-log report data (keyed by date|shift|machine) ---- */
export type ReportHeader = {
  operatorName?: string;
  operatorId?: string;
  crew?: string;
  machineId?: string;
  machineType?: string;
};
export type ReportRow = {
  id: string;
  group: string;
  code: number | null;
  cells: boolean[];
};
export type ReportSourceRow = {
  id: string;
  name: string;
  cells: boolean[];
  /** Distinguishes an excavator's dig source from its general work location. */
  kind?: "source" | "location";
};
export type ProductionMovement = "expit" | "rehandle" | "inpit";
export type ProductionEntry = {
  id: string;
  tonnes?: number;
  loads?: number;
  loadingUnitId?: string;
  /** 15-minute equipment-log slot used to inherit the loading unit's source location. */
  loadingSlot?: number;
  dumpLocation?: string;
  movement?: ProductionMovement;
};
export type ReportLog = {
  header?: ReportHeader;
  rows?: ReportRow[];
  sources?: ReportSourceRow[];
  productionEntries?: ProductionEntry[];
  /** Editable location and task labels shown for auxiliary equipment in the daily report. */
  productionLocation?: string;
  productionTask?: string;
  /** Corrections apply to one operator interval, not to the underlying Dispatch history. */
  operatorOverrides?: Record<string, Operator | null>;
  /** Keyed by row ID so duplicate codes can have different notes. */
  activityComments?: Record<string, string>;
};

export type ProductionReportDetails = {
  dayVariance?: string;
  nightVariance?: string;
  dayActivities?: string;
  nightActivities?: string;
  capitalRepresentative?: string;
  otmlRepresentative?: string;
};

/** Manual fields for one asset, date, and shift in the Adhoc (Monthly) register. */
export type AdhocMonthlyEntry = {
  startHours?: number;
  finishHours?: number;
  readyHours?: number;
  standbyConservationHours?: number;
  hoursAvailable?: number;
  hoursUnavailable?: number;
  tons?: number;
  operator?: string;
  location?: string;
  department?: string;
  comments?: string;
  load?: string;
};

export type State = FleetRegistry & {
  plans: Record<string, PlanDay>;
  shifts: Record<string, ShiftRec>;
  act: Act;
  reports?: Record<string, ReportLog>;
  /** Keyed by YYYY-MM-DD|asset ID|day-or-night shift. */
  adhocMonthly?: Record<string, AdhocMonthlyEntry>;
  /** Per-month asset filter; an absent month uses all available assets. */
  adhocMonthlyMachines?: Record<string, string[]>;
  /** Optional per-month override for the Adhoc report's standby column heading. */
  adhocMonthlyStandbyHeaders?: Record<string, string>;
  /** Tab visibility is independent of machine records, dispatch and report contents. */
  reportTabs?: Record<string, import("./report-tabs").ReportTabPreferences>;
  /** Per-report-date equipment selection for the Production Summary. */
  productionReportMachines?: Record<string, string[]>;
  /** Editable variance, activity, and sign-off fields for one production report date. */
  productionReportDetails?: Record<string, ProductionReportDetails>;
  theme: "dark" | "light";
  date: string;
  adate: string;
  dayStart: number;
};

const KEY = "fleetfuel_react_v1";
const THEME_KEY = "ffp_theme";
const H = 3600000;

/* ============================ defaults + seed ============================ */

export const defaultPlan = (): PlanDay => ({
  cap: 0,
  win: 12,
  mode: "eq",
  ids: [],
  hours: {},
});

function mkUnit(
  ev: Ev[],
  exc: string | null = null,
  op = "",
  place: [string, string] | null = null
): Unit {
  const t = ev[0]?.t ?? Date.now();
  return {
    ev,
    exc,
    asg: exc ? [{ t, n: exc }] : [],
    op: op ? [{ t, n: op }] : [],
    loc: place && place[0] === "loc" ? [{ t, n: place[1] }] : [],
    dump: place && place[0] === "dump" ? [{ t, n: place[1] }] : [],
    source: [],
  };
}

export function seed(fleet: FleetRegistry = { machines: seedMachines(), archivedMachines: [] }): State {
  const today = todayStr();
  const yday = addDays(today, -1);
  const state: State = {
    ...fleet,
    plans: {},
    shifts: {},
    act: {},
    theme: "dark",
    date: today,
    adate: today,
    dayStart: 6,
  };

  /* plans for the last 7 days — 21,000 L ceiling, equal-hours allocation */
  for (let i = 0; i < 7; i++) {
    state.plans[addDays(today, -i)] = {
      cap: 21000,
      win: 12,
      mode: "eq",
      ids: state.machines.map((m) => m.id),
      hours: {},
    };
  }

  /* actuals for the last four days (litres, day / night) */
  const actuals: [number, number][] = [
    [10450, 9900],
    [10180, 9740],
    [10920, 10310],
    [9940, 9560],
  ];
  actuals.forEach(([d, n], i) => {
    state.act[addDays(today, -(i + 1))] = { day: d, night: n };
  });

  /* yesterday's closed day shift — a full TUM event history */
  const ws = new Date(yday + "T06:00:00").getTime();
  const we = ws + 12 * H;
  const closed: Record<string, Unit> = {
    MD011: mkUnit(
      [
        { t: ws, c: 235 },
        { t: ws + 0.5 * H, c: 100 },
        { t: ws + 4 * H, c: 204 },
        { t: ws + 4.35 * H, c: 100 },
        { t: ws + 6 * H, c: 230 },
        { t: ws + 6.7 * H, c: 100 },
        { t: ws + 9 * H, c: 206 },
        { t: ws + 9.4 * H, c: 100 },
      ],
      "EX104",
      "R. Kila",
      ["dump", "Crusher 1"]
    ),
    MD012: mkUnit(
      [
        { t: ws, c: 235 },
        { t: ws + 0.5 * H, c: 100 },
        { t: ws + 5 * H, c: 207 },
        { t: ws + 5.4 * H, c: 100 },
        { t: ws + 6 * H, c: 230 },
        { t: ws + 6.7 * H, c: 100 },
        { t: ws + 10 * H, c: 205 },
        { t: ws + 10.3 * H, c: 100 },
      ],
      "EX104",
      "J. Bani",
      ["dump", "Crusher 2"]
    ),
    MD017: mkUnit(
      [
        { t: ws, c: 235 },
        { t: ws + 0.5 * H, c: 100 },
        { t: ws + 4 * H, c: 204 },
        { t: ws + 4.3 * H, c: 100 },
        { t: ws + 7 * H, c: 208 },
        { t: ws + 7.5 * H, c: 100 },
      ],
      "EX105",
      "P. Nakiso",
      ["dump", "Waste Dump East"]
    ),
    MD032: mkUnit(
      [
        { t: ws, c: 235 },
        { t: ws + 0.5 * H, c: 100 },
        { t: ws + 6 * H, c: 230 },
        { t: ws + 6.7 * H, c: 100 },
        { t: ws + 8 * H, c: 206 },
        { t: ws + 8.4 * H, c: 100 },
      ],
      "EX105",
      "T. Wari",
      ["dump", "ROM Pad"]
    ),
    HT90: mkUnit(
      [
        { t: ws, c: 235 },
        { t: ws + 0.5 * H, c: 100 },
        { t: ws + 7 * H, c: 410 },
        { t: ws + 8.5 * H, c: 500 },
      ],
      "EX104",
      "M. Serah",
      ["dump", "Crusher 1"]
    ),
    EX104: mkUnit(
      [
        { t: ws, c: 235 },
        { t: ws + 0.5 * H, c: 100 },
        { t: ws + 4 * H, c: 200 },
        { t: ws + 4.5 * H, c: 100 },
        { t: ws + 6 * H, c: 230 },
        { t: ws + 6.7 * H, c: 100 },
        { t: ws + 11 * H, c: 201 },
        { t: ws + 11.4 * H, c: 100 },
      ],
      null,
      "A. Puka",
      ["loc", "Pit North"]
    ),
    EX105: mkUnit(
      [
        { t: ws, c: 235 },
        { t: ws + 0.5 * H, c: 100 },
        { t: ws + 3 * H, c: 301 },
        { t: ws + 4 * H, c: 100 },
        { t: ws + 6 * H, c: 230 },
        { t: ws + 6.7 * H, c: 100 },
      ],
      null,
      "L. Morea",
      ["loc", "Push 4"]
    ),
    DZ57: mkUnit(
      [
        { t: ws, c: 235 },
        { t: ws + 0.5 * H, c: 100 },
        { t: ws + 5 * H, c: 203 },
        { t: ws + 5.4 * H, c: 100 },
        { t: ws + 9 * H, c: 236 },
        { t: ws + 9.4 * H, c: 100 },
      ],
      null,
      "S. Koivi",
      ["loc", "Blast Area 12"]
    ),
  };
  state.shifts[yday + "|day"] = {
    date: yday,
    shift: "day",
    start: ws,
    end: we,
    state: "closed",
    units: closed,
  };

  /* live shift for the current window so the board is alive on first run */
  const live = nowShift(6);
  const [lws, lwe] = shiftWin(live.date, live.shift, 6);
  const now = Date.now();
  const elapsed = Math.max(0, Math.min(now - lws, lwe - lws));
  if (elapsed > 3 * 60000) {
    const at = (f: number) => Math.round(lws + elapsed * f);
    const evFor = (dig: boolean): Ev[] => {
      const seq: Ev[] = [{ t: lws, c: 235 }];
      if (elapsed > 120000) seq.push({ t: at(0.1), c: 100 });
      if (elapsed > 10 * 60000) seq.push({ t: at(0.45), c: dig ? 200 : 204 });
      if (elapsed > 11 * 60000) seq.push({ t: at(0.54), c: 100 });
      if (elapsed > 15 * 60000) seq.push({ t: at(0.74), c: dig ? 230 : 206 });
      if (elapsed > 16 * 60000) seq.push({ t: at(0.83), c: 100 });
      return seq;
    };
    const u = (dig: boolean, op: string, place: [string, string], exc: string | null) =>
      mkUnit(evFor(dig), exc, op, place);
    state.shifts[live.date + "|" + live.shift] = {
      date: live.date,
      shift: live.shift,
      start: lws,
      end: null,
      state: "live",
      units: {
        MD011: u(false, "R. Kila", ["dump", "Crusher 1"], "EX104"),
        MD012: u(false, "J. Bani", ["dump", "Crusher 2"], "EX104"),
        MD017: u(false, "P. Nakiso", ["dump", "Waste Dump East"], "EX105"),
        MD032: u(false, "T. Wari", ["dump", "ROM Pad"], "EX105"),
        HT90: u(false, "M. Serah", ["dump", "Crusher 1"], "EX104"),
        EX104: u(true, "A. Puka", ["loc", "Pit North"], null),
        EX105: u(true, "L. Morea", ["loc", "Push 4"], null),
        DZ57: u(true, "S. Koivi", ["loc", "Blast Area 12"], null),
      },
    };
  }

  const activeIds = new Set(state.machines.map((machine) => machine.id));
  for (const [key, shift] of Object.entries(state.shifts)) {
    for (const [id, unit] of Object.entries(shift.units)) {
      if (!activeIds.has(id)) delete shift.units[id];
      else if (unit.exc && !activeIds.has(unit.exc)) {
        unit.exc = null;
        unit.asg = [];
      }
    }
    if (Object.keys(shift.units).length === 0) delete state.shifts[key];
  }

  return state;
}

function load(): State {
  try {
    if (typeof window !== "undefined") {
      const raw = localStorage.getItem(KEY);
      if (raw) {
        const x = JSON.parse(raw) as State;
        if (Array.isArray(x?.machines)) {
          return {
            ...seed(), ...x,
            archivedMachines: Array.isArray(x.archivedMachines) ? x.archivedMachines : [],
            date: todayStr(), adate: x.adate || todayStr(),
          };
        }
      }
    }
  } catch {
    /* ignore corrupt storage */
  }
  return seed();
}

/* ============================ time helpers ============================ */

export function shiftWin(date: string, shift: ShiftKey, dayStart: number): [number, number] {
  const d = new Date(date + "T00:00:00");
  d.setHours(dayStart + (shift === "night" ? 12 : 0), 0, 0, 0);
  return [d.getTime(), d.getTime() + 12 * H];
}

export function nowShift(dayStart: number): { date: string; shift: ShiftKey } {
  const n = new Date();
  const h = n.getHours() + n.getMinutes() / 60;
  if (h >= dayStart && h < dayStart + 12) return { date: todayStr(), shift: "day" };
  return {
    date: h >= dayStart + 12 ? todayStr() : addDays(todayStr(), -1),
    shift: "night",
  };
}

export const sk = (d: string, s: ShiftKey) => d + "|" + s;

/* ============================ TUM metrics ============================ */

export type Metrics = {
  ms: number;
  ot: number;
  od: number;
  os: number;
  dn: number;
  op: number;
  avail: number;
  util: number;
  prod: number;
  code: Record<number, number>;
};

const zero = (): Metrics => ({
  ms: 0,
  ot: 0,
  od: 0,
  os: 0,
  dn: 0,
  op: 0,
  avail: 1,
  util: 0,
  prod: 0,
  code: {},
});

function addBucket(m: Metrics, b: Bucket, ms: number) {
  if (b === "ot") m.ot += ms;
  else if (b === "od") m.od += ms;
  else if (b === "os") m.os += ms;
  else m.dn += ms;
}

function finish(m: Metrics) {
  m.op = m.ot + m.od;
  if (m.ms > 0) {
    m.avail = (m.ms - m.dn) / m.ms;
    m.util = m.op + m.os > 0 ? m.op / (m.op + m.os) : 0;
    m.prod = m.ot / m.ms;
  }
}

export function metricsOf(ev: Ev[], start: number, end: number): Metrics {
  const m = zero();
  if (!ev.length) return m;
  for (let i = 0; i < ev.length; i++) {
    const e = ev[i];
    const t0 = Math.max(e.t, start);
    const t1 = Math.min(i + 1 < ev.length ? ev[i + 1].t : end, end);
    if (t1 <= t0) continue;
    const cat = CODE[e.c]?.cat as CatKey | undefined;
    if (!cat) continue;
    const ms = t1 - t0;
    m.ms += ms;
    addBucket(m, BUCKET_OF[cat], ms);
    m.code[e.c] = (m.code[e.c] || 0) + ms;
  }
  finish(m);
  return m;
}

export type ShiftUnit = {
  id: string;
  m: Machine;
  M: Metrics;
  op: string;
  place: string;
  exc: string;
  fuel: number;
  /* all values during the shift (for summary) */
  allOps: string[];
  allPlaces: string[];
  allExcs: string[];
};

export type ShiftModel = {
  units: ShiftUnit[];
  K: Metrics;
  top: { code: number; d: string; cat: CatKey; ms: number }[];
  fuel: number;
  ws: number;
  we: number;
  end: number;
};

export function shiftModel(
  state: Pick<State, "machines" | "archivedMachines" | "dayStart">,
  rec: ShiftRec,
  now: number
): ShiftModel {
  const end = rec.end ?? now;
  const [ws, we] = shiftWin(rec.date, rec.shift, state.dayStart);
  const byId = new Map([...state.archivedMachines, ...state.machines].map((m) => [m.id, m]));
  const units: ShiftUnit[] = [];
  const K = zero();

  Object.keys(rec.units).forEach((id) => {
    const m = byId.get(id);
    if (!m) return;
    const u = rec.units[id];
    const M = metricsOf(u.ev, ws, end);
    const allOps = [...new Set(u.op.map((x) => x.n).filter(Boolean))];
    const allPlaces = [
      ...new Set(
        (m.type === "Haul truck" ? u.dump : u.loc).map((x) => x.n).filter(Boolean)
      ),
    ];
    const allExcs = [...new Set(u.asg.map((x) => x.n).filter(Boolean))];
    units.push({
      id,
      m,
      M,
      op: u.op.length ? u.op[u.op.length - 1].n : "",
      place:
        m.type === "Haul truck"
          ? u.dump.length
            ? u.dump[u.dump.length - 1].n
            : ""
          : u.loc.length
            ? u.loc[u.loc.length - 1].n
            : "",
      exc: u.exc || "",
      fuel: (M.op / H) * m.rate,
      allOps,
      allPlaces,
      allExcs,
    });
    K.ms += M.ms;
    K.ot += M.ot;
    K.od += M.od;
    K.os += M.os;
    K.dn += M.dn;
    Object.entries(M.code).forEach(([k, v]) => {
      K.code[+k] = (K.code[+k] || 0) + v;
    });
  });

  finish(K);
  units.sort((a, b) => a.m.type.localeCompare(b.m.type) || a.id.localeCompare(b.id));

  const top = Object.entries(K.code)
    .filter(([k]) => CODE[+k] && CODE[+k].cat !== "OT")
    .map(([k, v]) => ({ code: +k, d: CODE[+k].d, cat: CODE[+k].cat, ms: v }))
    .sort((a, b) => b.ms - a.ms)
    .slice(0, 8);

  return {
    units,
    K,
    top,
    fuel: units.reduce((a, u) => a + u.fuel, 0),
    ws,
    we,
    end,
  };
}

/* ============================ plan allocation ============================ */

export type PlanRow = {
  m: Machine;
  day: number;
  night: number;
  fd: number;
  fn: number;
};

export type PlanCalc = {
  p: PlanDay;
  rows: PlanRow[];
  dayL: number;
  nightL: number;
  totalL: number;
  mh: number;
  over: number;
  headroom: number;
};

const PW: Record<Priority, number> = { High: 3, Normal: 2, Low: 1 };

export function planCalc(
  state: Pick<State, "plans" | "archivedMachines" | "machines">,
  date: string
): PlanCalc {
  const p = state.plans[date] ?? defaultPlan();
  const historical = state.archivedMachines.filter((m) => date < ymd(new Date(m.archivedAt)));
  const byId = new Map<string, Machine>([...historical, ...state.machines].map((m) => [m.id, m]));
  const list = p.ids.map((id) => byId.get(id)).filter((m): m is Machine => !!m);

  const rates = list.reduce((a, m) => a + m.rate, 0);
  const wrates = list.reduce((a, m) => a + m.rate * PW[m.priority], 0);
  let k = 0;
  if (p.mode === "eq") k = rates > 0 && p.cap > 0 ? Math.min(1, p.cap / (2 * p.win * rates)) : 0;
  if (p.mode === "prio")
    k = wrates > 0 && p.cap > 0 ? Math.min(1, p.cap / (2 * p.win * wrates)) : 0;

  const rows: PlanRow[] = list.map((m) => {
    let h: { day: number; night: number };
    if (p.mode === "manual") h = p.hours[m.id] ?? { day: 0, night: 0 };
    else if (p.mode === "eq") h = { day: p.win * k, night: p.win * k };
    else {
      const w = PW[m.priority] * k * p.win;
      h = { day: w, night: w };
    }
    return { m, day: h.day, night: h.night, fd: h.day * m.rate, fn: h.night * m.rate };
  });

  const dayL = rows.reduce((a, r) => a + r.fd, 0);
  const nightL = rows.reduce((a, r) => a + r.fn, 0);
  const totalL = dayL + nightL;
  const mh = rows.reduce((a, r) => a + r.day + r.night, 0);
  return {
    p,
    rows,
    dayL,
    nightL,
    totalL,
    mh,
    over: Math.max(0, totalL - p.cap),
    headroom: Math.max(0, p.cap - totalL),
  };
}

export function planSuggestions(c: PlanCalc): string[] {
  const out: string[] = [];
  if (!c.rows.length) return ["Add machines to the plan to start allocating the ceiling."];
  const fleetRate = Math.max(1, c.rows.reduce((a, r) => a + r.m.rate, 0));
  if (c.p.cap <= 0)
    out.push("Enter a 24 hour fuel ceiling — allocation starts as soon as you do.");
  if (c.over > 0)
    out.push(
      `Over ceiling by ${Math.round(c.over).toLocaleString()} L. Cut ${Math.ceil(
        c.over / (fleetRate * 2)
      )} hr from every machine, or drop the thirstiest units.`
    );
  if (c.headroom > 0 && c.p.cap > 0 && c.p.mode !== "manual")
    out.push(
      `Room for ${Math.round(c.headroom).toLocaleString()} L — about ${(
        c.headroom /
        (fleetRate * 2)
      ).toFixed(1)} extra hours per machine.`
    );
  const thirsty = [...c.rows].sort((a, b) => b.m.rate - a.m.rate)[0];
  if (thirsty && c.rows.length > 2)
    out.push(
      `${thirsty.m.id} ${thirsty.m.make} ${thirsty.m.model} burns ${thirsty.m.rate} L/hr — highest in the fleet. A full day of both shifts costs ${(
        thirsty.m.rate *
        2 *
        c.p.win
      ).toLocaleString()} L.`
    );
  const down = c.rows.filter((r) => r.m.status === "down").length;
  if (down > 0)
    out.push(
      `${down} planned ${down === 1 ? "machine is" : "machines are"} DOWN — hours reallocate when you remove them.`
    );
  return out;
}

/* ============================ alerts ============================ */

export type Alert = {
  level: "crit" | "warn" | "info";
  title: string;
  detail: string;
  route?: string;
};

export function alerts(
  state: Pick<State, "machines" | "shifts" | "plans" | "archivedMachines" | "date" | "act">
): Alert[] {
  const out: Alert[] = [];
  const down = state.machines.filter((m) => m.status === "down");
  const standby = state.machines.filter((m) => m.status === "standby");
  const live = Object.values(state.shifts).find((r) => r.state === "live");
  const c = planCalc(state, state.date);

  if (down.length)
    out.push({
      level: "crit",
      title: `${down.length} machine${down.length > 1 ? "s" : ""} down`,
      detail: down.map((m) => m.id).join(", ") + " — out of service",
      route: "rates",
    });
  if (c.over > 0)
    out.push({
      level: "crit",
      title: "Plan over fuel ceiling",
      detail: `${Math.round(c.over).toLocaleString()} L above the ${c.p.cap.toLocaleString()} L ceiling for ${dl(state.date)}`,
      route: "plan",
    });
  if (standby.length)
    out.push({
      level: "warn",
      title: `${standby.length} on standby`,
      detail: standby.map((m) => m.id).join(", "),
      route: "rates",
    });
  const a = state.act[state.date];
  if (a && c.p.cap > 0) {
    const diff = a.day + a.night - c.p.cap;
    if (diff > 0)
      out.push({
        level: "warn",
        title: "Actual fuel over plan",
        detail: `${Math.round(diff).toLocaleString()} L over the ${c.p.cap.toLocaleString()} L ceiling today`,
        route: "act",
      });
  }
  if (live)
    out.push({
      level: "info",
      title: `${live.shift === "day" ? "Day" : "Night"} shift live`,
      detail: `${Object.keys(live.units).length} units on the board · started ${new Date(live.start).toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" })}`,
      route: "disp",
    });
  else
    out.push({
      level: "info",
      title: "No shift running",
      detail: "Open Dispatch to start the current shift",
      route: "disp",
    });
  return out;
}

/* ============================ exports ============================ */

export async function downloadXLSX(name: string, sheets: { name: string; rows: (string | number)[][] }[]) {
  const XLSX = await import("xlsx");
  const wb = XLSX.utils.book_new();
  sheets.forEach((sh) => {
    const ws = XLSX.utils.aoa_to_sheet(sh.rows);
    /* Auto-size columns to roughly fit content */
    const colWidths = sh.rows.reduce<number[]>((acc, row) => {
      row.forEach((cell, i) => {
        const len = String(cell ?? "").length;
        acc[i] = Math.max(acc[i] ?? 0, Math.min(len + 2, 30));
      });
      return acc;
    }, []);
    ws["!cols"] = colWidths.map((w) => ({ wch: w }));
    XLSX.utils.book_append_sheet(wb, ws, sh.name.slice(0, 31));
  });
  XLSX.writeFile(wb, name.endsWith(".xlsx") ? name : name + ".xlsx");
}

export function printReport() {
  window.print();
}

/* ============================ store ============================ */

type StoreListener = () => void;
type StateUpdater = (draft: State) => void;
type StateStore = {
  getSnapshot: () => State;
  subscribe: (listener: StoreListener) => () => void;
  update: (updater: StateUpdater) => State;
  replace: (next: State) => void;
};
type StoreActions = {
  set: (fn: StateUpdater) => void;
  say: (msg: string) => void;
  reset: () => void;
};
type Ctx = StoreActions & { s: State; fleet: ReturnType<typeof useFleetRegistry> };
type EqualityFn<T> = (a: T, b: T) => boolean;

const StateStoreCtx = createContext<StateStore | null>(null);
const StoreActionsCtx = createContext<StoreActions | null>(null);
const FleetCtx = createContext<ReturnType<typeof useFleetRegistry> | null>(null);

function createStateStore(initial: State): StateStore {
  let current = initial;
  const listeners = new Set<StoreListener>();
  const notify = () => listeners.forEach((listener) => listener());
  return {
    getSnapshot: () => current,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    update: (updater) => {
      const next = produce(current, (draft) => updater(draft));
      if (next !== current) {
        current = next;
        notify();
      }
      return current;
    },
    replace: (next) => {
      if (next !== current) {
        current = next;
        notify();
      }
    },
  };
}

function shallowEqual<T>(a: T, b: T): boolean {
  if (Object.is(a, b)) return true;
  if (!a || !b || typeof a !== "object" || typeof b !== "object") return false;
  const aRecord = a as Record<string, unknown>;
  const bRecord = b as Record<string, unknown>;
  const aKeys = Object.keys(aRecord);
  if (aKeys.length !== Object.keys(bRecord).length) return false;
  return aKeys.every((key) => Object.hasOwn(bRecord, key) && Object.is(aRecord[key], bRecord[key]));
}

export function StoreProvider({ children }: { children: ReactNode }) {
  const [store] = useState(() => createStateStore(load()));
  const [toast, setToast] = useState<string | null>(null);
  const toastTimer = useRef<number | undefined>(undefined);
  const needsSync = useRef(false);
  const [hydrated, setHydrated] = useState(staticPages);

  const applyFleet = useCallback((update: (fleet: FleetRegistry) => FleetRegistry) => {
    store.update((draft) => {
      const next = update({ machines: draft.machines, archivedMachines: draft.archivedMachines });
      draft.machines = next.machines;
      draft.archivedMachines = next.archivedMachines;
    });
  }, [store]);
  const fleet = useFleetRegistry(applyFleet);
  const fleetValue = useMemo(() => ({
    status: fleet.status,
    saving: fleet.saving,
    refresh: fleet.refresh,
    addMachine: fleet.addMachine,
    updateMachine: fleet.updateMachine,
    removeMachine: fleet.removeMachine,
  }), [
    fleet.status,
    fleet.saving,
    fleet.refresh,
    fleet.addMachine,
    fleet.updateMachine,
    fleet.removeMachine,
  ]);

  const set = useCallback((fn: StateUpdater) => {
    needsSync.current = true;
    store.update(fn);
  }, [store]);

  const say = useCallback((msg: string) => {
    setToast(msg);
    window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(null), 3400);
  }, []);

  const reset = useCallback(() => {
    needsSync.current = true;
    const previous = store.getSnapshot();
    store.replace(seed({ machines: previous.machines, archivedMachines: previous.archivedMachines }));
    say("Plans, shifts and actuals reset to demo data. Machines and operators were kept.");
  }, [say, store]);

  const actions = useMemo(() => ({ set, say, reset }), [set, say, reset]);

  // The fleet registry is loaded separately; an older workspace snapshot must not overwrite it.
  useEffect(() => {
    if (staticPages) return;
    const controller = new AbortController();
    async function hydrate() {
      try {
        let hasLocal = false;
        try {
          const raw = localStorage.getItem(KEY);
          hasLocal = !!raw && Array.isArray(JSON.parse(raw)?.machines);
        } catch { /* Ignore blocked or corrupt local storage. */ }
        if (hasLocal) return;
        const response = await fetch("/api/state", { signal: controller.signal });
        const remote: { state?: State } | null = response.ok ? await response.json() : null;
        if (!controller.signal.aborted && !needsSync.current && remote?.state) {
          const { machines: _machines, archivedMachines: _archived, ...workspace } = remote.state;
          store.replace({
            ...store.getSnapshot(),
            ...workspace,
            date: todayStr(),
            adate: workspace.adate || todayStr(),
          });
        }
      } catch { /* Keep the locally loaded state. */ }
      finally {
        if (!controller.signal.aborted) setHydrated(true);
      }
    }
    void hydrate();
    return () => controller.abort();
  }, [store]);

  // Coalesce rapid edits before serializing the large workspace or sending it over the network.
  useEffect(() => {
    if (!hydrated) return;
    let localTimer: number | undefined;
    let syncTimer: number | undefined;

    const persistLocal = () => {
      try {
        localStorage.setItem(KEY, JSON.stringify(store.getSnapshot()));
      } catch { /* Storage full or blocked. */ }
    };
    const syncRemote = () => {
      if (staticPages || !needsSync.current) return;
      needsSync.current = false;
      fetch("/api/state", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(store.getSnapshot()),
      }).then((response) => {
        if (!response.ok) needsSync.current = true;
      }).catch(() => {
        needsSync.current = true;
      });
    };
    const flush = () => {
      window.clearTimeout(localTimer);
      window.clearTimeout(syncTimer);
      persistLocal();
      syncRemote();
    };
    const schedule = () => {
      window.clearTimeout(localTimer);
      localTimer = window.setTimeout(persistLocal, 180);
      if (!staticPages && needsSync.current) {
        window.clearTimeout(syncTimer);
        syncTimer = window.setTimeout(syncRemote, 600);
      }
    };
    const onVisibilityChange = () => {
      if (document.visibilityState === "hidden") flush();
    };

    const unsubscribe = store.subscribe(schedule);
    schedule();
    window.addEventListener("pagehide", flush);
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => {
      unsubscribe();
      window.removeEventListener("pagehide", flush);
      document.removeEventListener("visibilitychange", onVisibilityChange);
      window.clearTimeout(localTimer);
      window.clearTimeout(syncTimer);
    };
  }, [hydrated, store]);

  // Update the DOM theme without subscribing the provider (and every child) to state changes.
  useEffect(() => {
    let theme = store.getSnapshot().theme;
    const applyTheme = () => {
      document.documentElement.dataset.theme = theme;
      try {
        localStorage.setItem(THEME_KEY, theme);
      } catch { /* ignore */ }
    };
    applyTheme();
    return store.subscribe(() => {
      const nextTheme = store.getSnapshot().theme;
      if (nextTheme !== theme) {
        theme = nextTheme;
        applyTheme();
      }
    });
  }, [store]);

  useEffect(() => () => window.clearTimeout(toastTimer.current), []);

  return (
    <StateStoreCtx.Provider value={store}>
      <StoreActionsCtx.Provider value={actions}>
        <FleetCtx.Provider value={fleetValue}>
          {children}
          {toast && (
            <div role="status" className="rise no-print fixed bottom-5 right-5 z-[120] max-w-sm border border-line bg-card px-4 py-3 shadow-[var(--shadow)]">
              <div className="flex items-start gap-3">
                <span className="mt-1 size-2 shrink-0 bg-hi" />
                <p className="font-mono text-[0.7rem] leading-relaxed uppercase tracking-wide text-ink">
                  {toast}
                </p>
              </div>
            </div>
          )}
        </FleetCtx.Provider>
      </StoreActionsCtx.Provider>
    </StateStoreCtx.Provider>
  );
}

export function useStoreSelector<T>(
  selector: (state: State) => T,
  equality: EqualityFn<T> = shallowEqual
): T {
  const store = useContext(StateStoreCtx);
  if (!store) throw new Error("useStoreSelector must be used inside StoreProvider");

  const cache = useRef<{
    hasValue: boolean;
    snapshot: State | null;
    selector: (state: State) => T;
    equality: EqualityFn<T>;
    selection: T;
  }>({
    hasValue: false,
    snapshot: null,
    selector,
    equality,
    selection: undefined as T,
  });

  const getSelection = useCallback(() => {
    const snapshot = store.getSnapshot();
    const current = cache.current;
    if (
      current.hasValue &&
      current.snapshot === snapshot &&
      current.selector === selector &&
      current.equality === equality
    ) return current.selection;

    const nextSelection = selector(snapshot);
    if (current.hasValue && equality(current.selection, nextSelection)) {
      current.snapshot = snapshot;
      current.selector = selector;
      current.equality = equality;
      return current.selection;
    }

    cache.current = {
      hasValue: true,
      snapshot,
      selector,
      equality,
      selection: nextSelection,
    };
    return nextSelection;
  }, [store, selector, equality]);

  return useSyncExternalStore(store.subscribe, getSelection, getSelection);
}

export function useStoreActions(): StoreActions {
  const actions = useContext(StoreActionsCtx);
  if (!actions) throw new Error("useStoreActions must be used inside StoreProvider");
  return actions;
}

export function useFleetActions(): ReturnType<typeof useFleetRegistry> {
  const fleet = useContext(FleetCtx);
  if (!fleet) throw new Error("useFleetActions must be used inside StoreProvider");
  return fleet;
}

/** Compatibility hook for the unmounted legacy views; active views use selectors directly. */
export function useStore(): Ctx {
  const s = useStoreSelector((state) => state);
  const actions = useStoreActions();
  const fleet = useFleetActions();
  return { s, ...actions, fleet };
}

/* ticking clock for live shift durations */
export function useTick(ms = 1000, enabled = true): number {
  const [t, setT] = useState(() => Date.now());
  useEffect(() => {
    if (!enabled) return;
    const id = setInterval(() => setT(Date.now()), ms);
    return () => clearInterval(id);
  }, [enabled, ms]);
  return t;
}

/* ============================ dispatch helpers ============================ */

export const CODE_PRESTART = 235;
export const CODE_STANDBY = 302;
export const CODE_WAIT_DIG = 204;
export const PRESTART_MIN = 30;

export function unitOf(rec: ShiftRec, id: string): Unit {
  if (!rec.units[id])
    rec.units[id] = { ev: [], exc: null, asg: [], op: [], loc: [], dump: [], source: [] };
  return rec.units[id];
}

export const lastEv = (u: Unit): Ev | null => (u.ev.length ? u.ev[u.ev.length - 1] : null);
export const cur = (a: Stamp[]): string => (a.length ? a[a.length - 1].n : "");

export function codesFor(type: MType): Code[] {
  return CODES.filter((o) => appliesTo(o, type));
}

/** Dig units that are not Ready push their assigned trucks to WAIT DIG UNIT. */
export function propagateDigUnit(rec: ShiftRec, digId: string): number {
  const u = rec.units[digId];
  if (!u) return 0;
  const last = lastEv(u);
  if (!last) return 0;
  const digOk = CODE[last.c]?.cat === "OT";
  if (digOk) {
    /* dig unit is Ready again → trucks waiting on it resume production */
    Object.values(rec.units).forEach((t) => {
      if (t.exc !== digId) return;
      const tl = lastEv(t);
      if (tl && tl.c === CODE_WAIT_DIG) t.ev.push({ t: tl.t, c: 100 });
    });
    return 0;
  }
  let n = 0;
  Object.values(rec.units).forEach((t) => {
    if (t.exc !== digId) return;
    const tl = lastEv(t);
    if (!tl) return;
    if (tl.c === CODE_WAIT_DIG) return;
    if (CODE[tl.c]?.cat !== "OT") return;
    t.ev.push({ t: tl.t, c: CODE_WAIT_DIG });
    n++;
  });
  return n;
}
