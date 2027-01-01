"use client";

import { useMemo, useState } from "react";
import {
  downloadXLSX,
  planCalc,
  printReport,
  sk,
  useStoreActions,
  useStoreSelector,
  type Machine,
  type MeterReading,
  type ShiftKey,
  type State,
} from "../lib/store";
import { addDays, dl, fmt, todayStr } from "../data/ffp";
import {
  Btn,
  Chip,
  Kpi,
  MachineIcon,
  PageHead,
  Panel,
  SelectInput,
  TextInput,
} from "../components/ui";
import {
  Calendar,
  Download,
  Printer,
  ChevronLeft,
  ChevronRight,
  Plus,
  Trash2,
} from "lucide-react";
import {
  BarChart as ReBarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ResponsiveContainer,
  LineChart,
  Line,
  AreaChart,
  Area,
  Cell,
} from "recharts";

const selectActualsState = (state: State) => ({
  act: state.act,
  adate: state.adate,
  archivedMachines: state.archivedMachines,
  machines: state.machines,
  plans: state.plans,
  shifts: state.shifts,
});

type ShiftMeterRow = {
  id: string;
  m: Machine;
  fromDispatch: boolean;
  start: number | null;
  end: number | null;
  hours: number;
  validRange: boolean;
  estFuel: number;
  plannedFuel: number;
  diffFuel: number;
};

export default function Actuals({
  embedded = false,
  date: dateProp,
  onDateChange,
}: {
  embedded?: boolean;
  date?: string;
  onDateChange?: (date: string) => void;
} = {}) {
  const s = useStoreSelector(selectActualsState);
  const { set, say } = useStoreActions();
  const date = dateProp ?? s.adate;
  const changeDate = (next: string) => {
    if (onDateChange) onDateChange(next);
    else set((st) => (st.adate = next));
  };
  const plan = planCalc(s, date);
  const act = s.act[date];

  const [dayMachineId, setDayMachineId] = useState("");
  const [nightMachineId, setNightMachineId] = useState("");
  const [showDayManual, setShowDayManual] = useState(false);
  const [showNightManual, setShowNightManual] = useState(false);
  const [dayLitres, setDayLitres] = useState("");
  const [nightLitres, setNightLitres] = useState("");

  const knownMachines = useMemo(
    () => new Map([...s.archivedMachines, ...s.machines].map((m) => [m.id, m])),
    [s.archivedMachines, s.machines]
  );

  const plannedByMachine = useMemo(
    () => new Map(plan.rows.map((r) => [r.m.id, r])),
    [plan.rows]
  );

  const buildShiftRows = (shift: ShiftKey): ShiftMeterRow[] => {
    const shiftRec = s.shifts[sk(date, shift)];
    const dispatchIds = Object.keys(shiftRec?.units ?? {});
    const readingMap = act?.readings?.[shift] ?? {};
    const readingIds = Object.keys(readingMap);
    const allIds = [...new Set([...dispatchIds, ...readingIds])];

    return allIds
      .map((id) => {
        const m = knownMachines.get(id);
        if (!m) return null;
        const r: MeterReading = readingMap[id] ?? { start: null, end: null };
        const hasBoth =
          r.start !== null &&
          r.end !== null &&
          Number.isFinite(r.start) &&
          Number.isFinite(r.end);
        const validRange = !hasBoth || r.end! >= r.start!;
        const hours = hasBoth && r.end! >= r.start! ? r.end! - r.start! : 0;
        const estFuel = hours * m.rate;
        const pRow = plannedByMachine.get(id);
        const plannedFuel = pRow ? (shift === "day" ? pRow.fd : pRow.fn) : 0;
        return {
          id,
          m,
          fromDispatch: Boolean(shiftRec?.units?.[id]),
          start: r.start,
          end: r.end,
          hours,
          validRange,
          estFuel,
          plannedFuel,
          diffFuel: estFuel - plannedFuel,
        };
      })
      .filter((row): row is ShiftMeterRow => row !== null)
      .sort((a, b) => a.m.type.localeCompare(b.m.type) || a.id.localeCompare(b.id));
  };

  // eslint-disable-next-line react-hooks/exhaustive-deps
  const dayRows = useMemo(() => buildShiftRows("day"), [s.shifts, act, date, knownMachines, plannedByMachine]);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const nightRows = useMemo(() => buildShiftRows("night"), [s.shifts, act, date, knownMachines, plannedByMachine]);

  const computeShiftFuelFromReadings = (
    shift: ShiftKey,
    readings: Record<string, MeterReading>,
    dispatchUnits: Record<string, unknown> | undefined
  ) => {
    const ids = new Set([...Object.keys(dispatchUnits ?? {}), ...Object.keys(readings)]);
    let sum = 0;
    ids.forEach((id) => {
      const m = knownMachines.get(id);
      const r = readings[id];
      if (!m || !r || r.start === null || r.end === null) return;
      if (Number.isFinite(r.start) && Number.isFinite(r.end) && r.end >= r.start) {
        sum += (r.end - r.start) * m.rate;
      }
    });
    return Math.round(sum);
  };

  const updateReading = (
    shift: ShiftKey,
    id: string,
    field: "start" | "end",
    raw: string
  ) => {
    const trimmed = raw.trim();
    const parsed = trimmed === "" ? null : Number(trimmed);
    const val = parsed !== null && Number.isFinite(parsed) && parsed >= 0 ? parsed : null;

    set((d) => {
      const a = d.act[date] || { day: 0, night: 0 };
      a.readings = a.readings || {};
      const shiftReadings = { ...(a.readings[shift] || {}) };
      const curReading = shiftReadings[id] ?? { start: null, end: null };
      shiftReadings[id] = {
        ...curReading,
        [field]: val,
      };
      a.readings[shift] = shiftReadings;
      const shiftRec = d.shifts[sk(date, shift)];
      a[shift] = computeShiftFuelFromReadings(shift, shiftReadings, shiftRec?.units);
      d.act[date] = a;
    });
  };

  const addMachineToShiftActuals = (shift: ShiftKey, id: string) => {
    const m = s.machines.find((x) => x.id === id);
    if (!m) return;
    set((d) => {
      const a = d.act[date] || { day: 0, night: 0 };
      a.readings = a.readings || {};
      const shiftReadings = { ...(a.readings[shift] || {}) };
      if (!shiftReadings[id]) {
        shiftReadings[id] = { start: null, end: null };
      }
      a.readings[shift] = shiftReadings;
      d.act[date] = a;
    });
    if (shift === "day") setDayMachineId("");
    else setNightMachineId("");
    say(`${id} added to ${shift} shift readings on ${dl(date)}.`);
  };

  const removeOrClearReading = (shift: ShiftKey, row: ShiftMeterRow) => {
    set((d) => {
      const a = d.act[date];
      if (!a?.readings?.[shift]) return;
      const shiftReadings = { ...a.readings[shift] };
      delete shiftReadings[row.id];
      a.readings[shift] = shiftReadings;
      const shiftRec = d.shifts[sk(date, shift)];
      a[shift] = computeShiftFuelFromReadings(shift, shiftReadings, shiftRec?.units);
      d.act[date] = a;
    });
    say(
      row.fromDispatch
        ? `Cleared hour meter readings for ${row.id}.`
        : `Removed ${row.id} from ${shift} shift readings.`
    );
  };

  const applyManualFuel = (shift: ShiftKey, raw: string) => {
    const val = Math.max(0, Math.round(Number(raw) || 0));
    set((d) => {
      const a = d.act[date] || { day: 0, night: 0 };
      a[shift] = val;
      d.act[date] = a;
    });
    say(`${shift === "day" ? "Day" : "Night"} shift fuel set to ${fmt(val)} L.`);
  };

  const dayMeterFuel = dayRows.reduce((sum, r) => sum + r.estFuel, 0);
  const nightMeterFuel = nightRows.reduce((sum, r) => sum + r.estFuel, 0);
  const hasDayReadings = dayRows.some((r) => r.start !== null || r.end !== null);
  const hasNightReadings = nightRows.some((r) => r.start !== null || r.end !== null);

  const actDayL = hasDayReadings ? Math.round(dayMeterFuel) : act?.day ?? 0;
  const actNightL = hasNightReadings ? Math.round(nightMeterFuel) : act?.night ?? 0;
  const actual = actDayL + actNightL;
  const varianceTotal = actual - plan.totalL;
  const totalMeterHours =
    dayRows.reduce((sum, r) => sum + r.hours, 0) +
    nightRows.reduce((sum, r) => sum + r.hours, 0);

  const dayInShift = new Set(dayRows.map((r) => r.id));
  const nightInShift = new Set(nightRows.map((r) => r.id));
  const dayCandidates = s.machines.filter((m) => !dayInShift.has(m.id));
  const nightCandidates = s.machines.filter((m) => !nightInShift.has(m.id));
  const daySelection = dayCandidates.some((m) => m.id === dayMachineId)
    ? dayMachineId
    : dayCandidates[0]?.id ?? "";
  const nightSelection = nightCandidates.some((m) => m.id === nightMachineId)
    ? nightMachineId
    : nightCandidates[0]?.id ?? "";

  const weekData = useMemo(() => {
    const out = [];
    let cumulativePlan = 0;
    let cumulativeActual = 0;

    const monday = addDays(date, -((new Date(date + "T00:00:00").getDay() + 6) % 7));
    for (let i = 0; i < 7; i++) {
      const d = addDays(monday, i);
      const p = planCalc(s, d);
      const a = s.act[d];
      const dayVal = d === date ? actDayL : a ? Math.round(a.day) : 0;
      const nightVal = d === date ? actNightL : a ? Math.round(a.night) : 0;
      const actTotal = dayVal + nightVal;

      cumulativePlan += p.totalL;
      cumulativeActual += actTotal;

      out.push({
        d,
        name: dl(d, { weekday: "short" }),
        dateLabel: dl(d, { day: "numeric", month: "short" }),
        planned: Math.round(p.totalL),
        actual: Math.round(actTotal),
        day: dayVal,
        night: nightVal,
        variance: Math.round(actTotal - p.totalL),
        cumPlan: Math.round(cumulativePlan),
        cumAct: Math.round(cumulativeActual),
        has: !!a || d === date,
      });
    }
    return out;
  }, [s, date, actDayL, actNightL]);

  const perMachineComparison = useMemo(() => {
    const map = new Map<
      string,
      { id: string; m: Machine; planned: number; actual: number; hours: number }
    >();

    plan.rows.forEach((r) => {
      map.set(r.m.id, {
        id: r.m.id,
        m: r.m,
        planned: r.fd + r.fn,
        actual: 0,
        hours: 0,
      });
    });

    const hasMeterReadings = hasDayReadings || hasNightReadings;
    if (hasMeterReadings) {
      [...dayRows, ...nightRows].forEach((r) => {
        const cur = map.get(r.id) ?? {
          id: r.id,
          m: r.m,
          planned: 0,
          actual: 0,
          hours: 0,
        };
        cur.actual += r.estFuel;
        cur.hours += r.hours;
        map.set(r.id, cur);
      });
    } else if (actual > 0 && plan.totalL > 0) {
      map.forEach((entry) => {
        entry.actual = (actual / plan.totalL) * entry.planned;
      });
    }

    return [...map.values()].map((item) => ({
      ...item,
      planned: Math.round(item.planned),
      actual: Math.round(item.actual),
      variance: Math.round(item.actual - item.planned),
    }));
  }, [plan, dayRows, nightRows, hasDayReadings, hasNightReadings, actual]);

  const typeData = useMemo(() => {
    const types: Record<string, { planned: number; actual: number }> = {};
    perMachineComparison.forEach((item) => {
      const t = item.m.type;
      types[t] = types[t] || { planned: 0, actual: 0 };
      types[t].planned += item.planned;
      types[t].actual += item.actual;
    });
    return Object.entries(types).map(([name, v]) => ({
      name,
      planned: Math.round(v.planned),
      actual: Math.round(v.actual),
    }));
  }, [perMachineComparison]);

  const topMachines = useMemo(() => {
    return [...perMachineComparison]
      .filter((x) => x.planned > 0 || x.actual > 0)
      .sort((a, b) => Math.max(b.actual, b.planned) - Math.max(a.actual, a.planned))
      .slice(0, 8);
  }, [perMachineComparison]);

  const exportXls = () =>
    downloadXLSX(`actuals-report-${date}.xlsx`, [
      {
        name: "Actuals Summary",
        rows: [
          ["Date", "Planned L", "Actual Day L", "Actual Night L", "Total Actual L", "Variance L"],
          ...weekData.map((w) => [w.d, w.planned, w.day, w.night, w.actual, w.variance]),
        ],
      },
      {
        name: `Meter Readings ${date}`,
        rows: [
          [
            "Shift",
            "Machine",
            "Make & Model",
            "Type",
            "Burn Rate (L/hr)",
            "Start Reading",
            "End Reading",
            "Hours",
            "Est. Fuel (L)",
            "Planned Fuel (L)",
            "Diff (L)",
          ],
          ...dayRows.map((r) => [
            "Day",
            r.id,
            `${r.m.make} ${r.m.model}`,
            r.m.type,
            r.m.rate,
            r.start ?? "",
            r.end ?? "",
            Number(r.hours.toFixed(1)),
            Math.round(r.estFuel),
            Math.round(r.plannedFuel),
            Math.round(r.diffFuel),
          ]),
          ...nightRows.map((r) => [
            "Night",
            r.id,
            `${r.m.make} ${r.m.model}`,
            r.m.type,
            r.m.rate,
            r.start ?? "",
            r.end ?? "",
            Number(r.hours.toFixed(1)),
            Math.round(r.estFuel),
            Math.round(r.plannedFuel),
            Math.round(r.diffFuel),
          ]),
        ],
      },
    ]);

  const renderShiftPanel = (
    shift: ShiftKey,
    rows: ShiftMeterRow[],
    plannedShiftL: number,
    actualShiftL: number,
    candidates: Machine[],
    selection: string,
    setSelection: (id: string) => void,
    showManual: boolean,
    setShowManual: (fn: (v: boolean) => boolean) => void,
    manualLitres: string,
    setManualLitres: (val: string) => void
  ) => {
    const shiftHours = rows.reduce((sum, r) => sum + r.hours, 0);
    const shiftDiff = actualShiftL - plannedShiftL;
    const shiftLabel = shift === "day" ? "Day shift" : "Night shift";

    return (
      <Panel
        title={shiftLabel}
        right={
          <div className="flex items-center gap-2">
            <Chip tone={rows.length ? "hi" : "neutral"}>
              {rows.length} {rows.length === 1 ? "machine" : "machines"}
            </Chip>
            <Chip tone={shiftDiff > 0 ? "dn" : "up"}>
              {fmt(actualShiftL)} / {fmt(Math.round(plannedShiftL))} L
            </Chip>
            <Btn variant="ghost" className="px-2.5 py-1 text-xs" onClick={() => setShowManual((v) => !v)}>
              + manual
            </Btn>
          </div>
        }
        bodyClass="p-0"
      >
        <div className="border-b border-line px-4 py-2.5 text-xs text-mut">
          Machines dispatched on the {shift} shift for <b className="text-ink">{dl(date)}</b> are brought over automatically. Enter start and end hour meter readings to calculate fuel burned (<code className="font-mono text-ink">(End − Start) × L/hr</code>).
        </div>

        {rows.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="tbl min-w-[680px]">
              <thead>
                <tr>
                  <th>Machine</th>
                  <th className="n">L/hr</th>
                  <th className="n">Start reading</th>
                  <th className="n">End reading</th>
                  <th className="n">Hours</th>
                  <th className="n">Est. fuel (L)</th>
                  <th className="n">Planned (L)</th>
                  <th className="n">Diff (L)</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id}>
                    <td>
                      <div className="flex items-center gap-2">
                        <MachineIcon type={r.m.type} className="size-4 shrink-0 text-mut" />
                        <div>
                          <div className="flex items-center gap-1.5">
                            <b className="font-mono text-xs text-ink">{r.id}</b>
                            {r.fromDispatch && (
                              <span className="rounded bg-orange/15 px-1.5 py-0.5 font-mono text-[0.55rem] uppercase text-orange">
                                Dispatch
                              </span>
                            )}
                          </div>
                          <span className="block font-mono text-[0.6rem] text-mut">
                            {r.m.make} {r.m.model}
                          </span>
                        </div>
                      </div>
                    </td>
                    <td className="n font-mono text-xs tabular-nums text-mut">{r.m.rate}</td>
                    <td className="n">
                      <input
                        type="number"
                        min={0}
                        step="any"
                        inputMode="decimal"
                        aria-label={`${shiftLabel} start hour meter reading for ${r.id}`}
                        placeholder="0.0"
                        value={r.start ?? ""}
                        onChange={(e) => updateReading(shift, r.id, "start", e.target.value)}
                        className="w-24 rounded border border-line bg-tint px-2 py-1 text-right font-mono text-xs tabular-nums text-ink outline-none focus:border-hi"
                      />
                    </td>
                    <td className="n">
                      <input
                        type="number"
                        min={0}
                        step="any"
                        inputMode="decimal"
                        aria-label={`${shiftLabel} end hour meter reading for ${r.id}`}
                        placeholder="0.0"
                        value={r.end ?? ""}
                        onChange={(e) => updateReading(shift, r.id, "end", e.target.value)}
                        className={`w-24 rounded border bg-tint px-2 py-1 text-right font-mono text-xs tabular-nums text-ink outline-none ${
                          !r.validRange ? "border-dn focus:border-dn" : "border-line focus:border-hi"
                        }`}
                      />
                    </td>
                    <td className="n font-mono text-xs tabular-nums">
                      {!r.validRange ? (
                        <span className="text-dn" title="End reading must be greater than or equal to start reading">
                          Invalid
                        </span>
                      ) : r.start !== null && r.end !== null ? (
                        <b>{fmt(r.hours, 1)}</b>
                      ) : (
                        <span className="text-mut">—</span>
                      )}
                    </td>
                    <td className="n font-mono text-xs tabular-nums">
                      <b className="text-ink">{fmt(Math.round(r.estFuel))}</b>
                    </td>
                    <td className="n font-mono text-xs tabular-nums text-mut">
                      {fmt(Math.round(r.plannedFuel))}
                    </td>
                    <td
                      className={`n font-mono text-xs tabular-nums ${
                        Math.round(r.diffFuel) > 0
                          ? "text-dn"
                          : Math.round(r.diffFuel) < 0
                            ? "text-up"
                            : "text-mut"
                      }`}
                    >
                      {Math.round(r.diffFuel) > 0 ? "+" : ""}
                      {fmt(Math.round(r.diffFuel))}
                    </td>
                    <td className="n">
                      {(r.start !== null || r.end !== null || !r.fromDispatch) && (
                        <button
                          type="button"
                          onClick={() => removeOrClearReading(shift, r)}
                          aria-label={
                            r.fromDispatch
                              ? `Clear readings for ${r.id}`
                              : `Remove ${r.id} from ${shiftLabel}`
                          }
                          title={
                            r.fromDispatch
                              ? "Clear hour meter readings"
                              : "Remove machine from shift readings"
                          }
                          className="text-mut transition-colors hover:text-dn"
                        >
                          <Trash2 className="size-3.5" />
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr>
                  <td colSpan={4}>Shift total (Actual vs Planned)</td>
                  <td className="n font-mono tabular-nums">{fmt(shiftHours, 1)} hr</td>
                  <td className="n font-mono tabular-nums">{fmt(actualShiftL)} L</td>
                  <td className="n font-mono tabular-nums">{fmt(Math.round(plannedShiftL))} L</td>
                  <td
                    className={`n font-mono tabular-nums ${
                      Math.round(shiftDiff) > 0
                        ? "text-dn"
                        : Math.round(shiftDiff) < 0
                          ? "text-up"
                          : "text-ink"
                    }`}
                  >
                    {Math.round(shiftDiff) > 0 ? "+" : ""}
                    {fmt(Math.round(shiftDiff))} L
                  </td>
                  <td />
                </tr>
              </tfoot>
            </table>
          </div>
        ) : (
          <div className="px-4 py-6 text-center font-mono text-xs uppercase tracking-wider text-mut">
            No machines added to {shiftLabel.toLowerCase()} in Dispatch for {dl(date)}. Add one below or dispatch units on the Dispatch board.
          </div>
        )}

        <div className="flex flex-wrap items-center gap-2 border-t border-line p-3">
          <div className="min-w-[200px] flex-1">
            <SelectInput
              aria-label={`${shiftLabel} machine`}
              value={selection}
              disabled={!selection}
              onChange={(e) => setSelection(e.target.value)}
            >
              {!candidates.length && <option value="">All active machines are listed</option>}
              {candidates.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.id} ({m.make} {m.model} · {m.rate} L/hr)
                </option>
              ))}
            </SelectInput>
          </div>
          <Btn
            variant="primary"
            disabled={!selection}
            onClick={() => addMachineToShiftActuals(shift, selection)}
          >
            <Plus className="size-4" /> Add machine
          </Btn>
        </div>

        {showManual && (
          <div className="flex gap-2 border-t border-line bg-tint/40 p-3">
            <TextInput
              type="number"
              min={0}
              placeholder={`Override ${shift} shift total L (currently ${actualShiftL})`}
              value={manualLitres}
              onChange={(e) => setManualLitres(e.target.value)}
            />
            <Btn
              variant="hi"
              onClick={() => {
                applyManualFuel(shift, manualLitres);
                setShowManual(() => false);
                setManualLitres("");
              }}
            >
              Save L
            </Btn>
          </div>
        )}
      </Panel>
    );
  };

  return (
    <div className="space-y-6">
      {embedded ? (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm text-mut">
            Estimated fuel from SMU hour meter readings for {dl(date, { weekday: "long", day: "numeric", month: "long" })}.
            Readings entered in Equipment logs appear here automatically.
          </p>
          <div className="flex flex-wrap gap-2">
            <Btn variant="primary" onClick={exportXls}>
              <Download className="size-4" /> Download Excel
            </Btn>
            <Btn variant="hi" onClick={printReport}>
              <Printer className="size-4" /> Download PDF
            </Btn>
          </div>
        </div>
      ) : (
        <PageHead
          kicker="(Fuel usage estimate & hour meter readings)"
          title="Fuel usage (estimate)"
          right={
            <div className="flex flex-wrap gap-2">
              <Btn variant="ghost" onClick={() => changeDate(addDays(date, -1))}>
                <ChevronLeft className="size-4" />
              </Btn>
              <div className="flex items-center bg-card border border-line rounded-lg px-3 py-1">
                <Calendar className="size-4 text-mut mr-2" />
                <input
                  type="date"
                  value={date}
                  onChange={(e) => e.target.value && changeDate(e.target.value)}
                  className="bg-transparent text-sm font-sans outline-none"
                />
              </div>
              <Btn variant="ghost" onClick={() => changeDate(addDays(date, 1))}>
                <ChevronRight className="size-4" />
              </Btn>
              <Btn variant="default" onClick={() => changeDate(todayStr())}>
                Today
              </Btn>
              <Btn variant="primary" onClick={exportXls}>
                <Download className="size-4" /> Download Excel
              </Btn>
              <Btn variant="hi" onClick={printReport}>
                <Printer className="size-4" /> Download PDF
              </Btn>
            </div>
          }
        />
      )}

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
        <Kpi
          label="Planned fuel"
          value={fmt(Math.round(plan.totalL)) + " L"}
          sub={`Day ${fmt(Math.round(plan.dayL))} L · Night ${fmt(Math.round(plan.nightL))} L`}
          accent="var(--mut)"
        />
        <Kpi
          label="Actual fuel (est. burned)"
          value={fmt(actual) + " L"}
          sub={`Day ${fmt(actDayL)} L · Night ${fmt(actNightL)} L`}
          accent="var(--orange)"
        />
        <Kpi
          label="Actual vs planned"
          value={`${varianceTotal > 0 ? "+" : ""}${fmt(Math.round(varianceTotal))} L`}
          sub={
            plan.totalL > 0
              ? `${Math.round((actual / plan.totalL) * 100)}% of planned · ${
                  varianceTotal > 0 ? "Over plan" : varianceTotal < 0 ? "Under plan" : "On plan"
                }`
              : "No fuel plan set for this date"
          }
          accent={varianceTotal > 0 ? "var(--dn)" : "var(--up)"}
        />
        <Kpi
          label="Metered hours"
          value={fmt(totalMeterHours, 1) + " hr"}
          sub={`${dayRows.length} day · ${nightRows.length} night machines`}
          accent="var(--dl)"
        />
      </div>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        {renderShiftPanel(
          "day",
          dayRows,
          plan.dayL,
          actDayL,
          dayCandidates,
          daySelection,
          setDayMachineId,
          showDayManual,
          setShowDayManual,
          dayLitres,
          setDayLitres
        )}
        {renderShiftPanel(
          "night",
          nightRows,
          plan.nightL,
          actNightL,
          nightCandidates,
          nightSelection,
          setNightMachineId,
          showNightManual,
          setShowNightManual,
          nightLitres,
          setNightLitres
        )}
      </div>

      <Panel title={`Week of ${weekData[0].dateLabel} to ${weekData[6].dateLabel}`}>
        <div className="h-[300px] w-full mb-8">
          <ResponsiveContainer width="100%" height="100%">
            <ReBarChart data={weekData}>
              <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="var(--line)" />
              <XAxis dataKey="name" axisLine={false} tickLine={false} tick={{ fontSize: 11 }} />
              <YAxis axisLine={false} tickLine={false} tick={{ fontSize: 11 }} />
              <Tooltip cursor={{ fill: "var(--tint)" }} />
              <Legend verticalAlign="top" align="left" iconType="circle" wrapperStyle={{ paddingBottom: 20 }} />
              <Bar dataKey="planned" fill="var(--mut)" name="Planned" radius={[4, 4, 0, 0]} barSize={32} />
              <Bar dataKey="actual" fill="var(--orange)" name="Actual" radius={[4, 4, 0, 0]} barSize={32} />
            </ReBarChart>
          </ResponsiveContainer>
        </div>

        <div className="overflow-x-auto">
          <table className="tbl w-full">
            <thead>
              <tr className="border-b border-line2 text-mut text-[0.65rem]">
                <th className="py-3">DATE</th>
                <th className="n">PLANNED (L)</th>
                <th className="n">ACTUAL DAY (L)</th>
                <th className="n">ACTUAL NIGHT (L)</th>
                <th className="n">ACTUAL TOTAL (L)</th>
                <th className="n">DIFFERENCE (L)</th>
              </tr>
            </thead>
            <tbody>
              {weekData.map((w) => (
                <tr
                  key={w.d}
                  className={`hover:bg-tint transition-colors ${w.d === date ? "bg-tint font-bold" : ""}`}
                >
                  <td className="py-3">{w.dateLabel}</td>
                  <td className="n tabular-nums">{fmt(w.planned)}</td>
                  <td className="n tabular-nums text-mut">{fmt(w.day)}</td>
                  <td className="n tabular-nums text-mut">{fmt(w.night)}</td>
                  <td className="n tabular-nums">{fmt(w.actual)}</td>
                  <td className={`n tabular-nums ${w.variance > 0 ? "text-dn" : "text-up"}`}>
                    {w.variance > 0 ? "+" : ""}
                    {fmt(w.variance)}
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot className="bg-tint/30">
              <tr className="font-bold border-t border-line2">
                <td className="py-3 uppercase">Week total</td>
                <td className="n tabular-nums">{fmt(weekData.reduce((a, b) => a + b.planned, 0))}</td>
                <td className="n tabular-nums">{fmt(weekData.reduce((a, b) => a + b.day, 0))}</td>
                <td className="n tabular-nums">{fmt(weekData.reduce((a, b) => a + b.night, 0))}</td>
                <td className="n tabular-nums">{fmt(weekData.reduce((a, b) => a + b.actual, 0))}</td>
                <td className="n tabular-nums">{fmt(weekData.reduce((a, b) => a + b.variance, 0))}</td>
              </tr>
            </tfoot>
          </table>
        </div>
      </Panel>

      <div className="text-[0.65rem] font-bold uppercase tracking-widest text-mut border-b border-line pb-2 mb-4">
        Analysis - last 7 days
      </div>

      <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-4">
        <Panel title="Cumulative fuel" headerClass="px-4 py-3" className="lg:col-span-1">
          <div className="h-[200px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={weekData}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="var(--line)" />
                <XAxis dataKey="name" hide />
                <YAxis hide />
                <Tooltip />
                <Area
                  type="monotone"
                  dataKey="cumPlan"
                  stroke="var(--mut)"
                  fill="var(--mut)"
                  fillOpacity={0.1}
                  name="Planned"
                />
                <Area
                  type="monotone"
                  dataKey="cumAct"
                  stroke="var(--orange)"
                  fill="var(--orange)"
                  fillOpacity={0.2}
                  name="Actual"
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </Panel>

        <Panel title="Variance to plan" headerClass="px-4 py-3">
          <div className="h-[200px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <ReBarChart data={weekData}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="var(--line)" />
                <XAxis dataKey="name" hide />
                <YAxis hide />
                <Tooltip />
                <Bar dataKey="variance" radius={[4, 4, 4, 4]}>
                  {weekData.map((entry, index) => (
                    <Cell key={`cell-${index}`} fill={entry.variance > 0 ? "var(--dn)" : "var(--up)"} />
                  ))}
                </Bar>
              </ReBarChart>
            </ResponsiveContainer>
          </div>
        </Panel>

        <Panel title="Day and night shift fuel" headerClass="px-4 py-3">
          <div className="h-[200px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={weekData}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="var(--line)" />
                <XAxis dataKey="name" hide />
                <YAxis hide />
                <Tooltip />
                <Line
                  type="monotone"
                  dataKey="day"
                  stroke="var(--orange)"
                  strokeWidth={2}
                  name="Day"
                  dot={{ r: 3 }}
                />
                <Line
                  type="monotone"
                  dataKey="night"
                  stroke="var(--sb)"
                  strokeWidth={2}
                  name="Night"
                  dot={{ r: 3 }}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </Panel>

        <Panel title="Fuel by machine type" headerClass="px-4 py-3">
          <div className="h-[200px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <ReBarChart data={typeData} layout="vertical">
                <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="var(--line)" />
                <XAxis type="number" hide />
                <YAxis dataKey="name" type="category" width={80} tick={{ fontSize: 9 }} />
                <Tooltip />
                <Bar dataKey="planned" fill="var(--line2)" name="Planned" radius={[0, 4, 4, 0]} barSize={10} />
                <Bar dataKey="actual" fill="var(--hi)" name="Actual" radius={[0, 4, 4, 0]} barSize={10} />
              </ReBarChart>
            </ResponsiveContainer>
          </div>
        </Panel>
      </div>

      <Panel title="Top machines by fuel (Actual vs Planned)" className="mt-6">
        <div className="h-[300px] w-full">
          <ResponsiveContainer width="100%" height="100%">
            <ReBarChart data={topMachines} layout="vertical" margin={{ left: 40, right: 40 }}>
              <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="var(--line)" />
              <XAxis type="number" hide />
              <YAxis dataKey="id" type="category" tick={{ fontSize: 12, fontWeight: "bold" }} />
              <Tooltip />
              <Legend verticalAlign="top" align="left" iconType="circle" wrapperStyle={{ paddingBottom: 12 }} />
              <Bar dataKey="planned" fill="var(--line2)" name="Planned (L)" radius={[0, 4, 4, 0]} barSize={12} />
              <Bar dataKey="actual" fill="var(--orange)" name="Actual (L)" radius={[0, 4, 4, 0]} barSize={12} />
            </ReBarChart>
          </ResponsiveContainer>
        </div>
      </Panel>

      <div className="text-[0.65rem] font-bold uppercase tracking-widest text-mut border-b border-line pb-2 mb-4 mt-8">
        Selected date fuel analysis ({dl(date)})
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <Panel title="Fuel per shift (Actual vs Planned)" headerClass="px-4 py-3">
          <div className="h-[240px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <ReBarChart
                data={[
                  { name: "Day", planned: Math.round(plan.dayL), actual: actDayL },
                  { name: "Night", planned: Math.round(plan.nightL), actual: actNightL },
                ]}
              >
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="var(--line)" />
                <XAxis dataKey="name" />
                <YAxis />
                <Tooltip />
                <Legend verticalAlign="top" align="left" iconType="circle" wrapperStyle={{ paddingBottom: 10 }} />
                <Bar dataKey="planned" fill="var(--line2)" name="Planned" radius={[4, 4, 0, 0]} barSize={30} />
                <Bar dataKey="actual" fill="var(--hi)" name="Actual" radius={[4, 4, 0, 0]} barSize={30} />
              </ReBarChart>
            </ResponsiveContainer>
          </div>
        </Panel>

        <Panel title="Fuel by machine type" headerClass="px-4 py-3">
          {typeData.some((t) => t.planned > 0 || t.actual > 0) ? (
            <div className="h-[240px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <ReBarChart data={typeData} layout="vertical">
                  <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="var(--line)" />
                  <XAxis type="number" hide />
                  <YAxis dataKey="name" type="category" width={85} tick={{ fontSize: 10 }} />
                  <Tooltip />
                  <Legend verticalAlign="top" align="left" iconType="circle" wrapperStyle={{ paddingBottom: 10 }} />
                  <Bar dataKey="planned" fill="var(--line2)" name="Planned" radius={[0, 4, 4, 0]} barSize={10} />
                  <Bar dataKey="actual" fill="var(--hi)" name="Actual" radius={[0, 4, 4, 0]} barSize={10} />
                </ReBarChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <div className="h-[240px] w-full flex items-center justify-center text-xs text-mut italic">
              Nothing in chart yet.
            </div>
          )}
        </Panel>

        <Panel title="Fuel per machine" headerClass="px-4 py-3">
          {topMachines.length > 0 ? (
            <div className="h-[240px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <ReBarChart data={topMachines} layout="vertical">
                  <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="var(--line)" />
                  <XAxis type="number" hide />
                  <YAxis dataKey="id" type="category" width={60} tick={{ fontSize: 10, fontWeight: "bold" }} />
                  <Tooltip />
                  <Legend verticalAlign="top" align="left" iconType="circle" wrapperStyle={{ paddingBottom: 10 }} />
                  <Bar dataKey="planned" fill="var(--line2)" name="Planned" radius={[0, 4, 4, 0]} barSize={10} />
                  <Bar dataKey="actual" fill="var(--hi)" name="Actual" radius={[0, 4, 4, 0]} barSize={10} />
                </ReBarChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <div className="h-[240px] w-full flex items-center justify-center text-xs text-mut italic">
              Nothing in chart yet.
            </div>
          )}
        </Panel>
      </div>
    </div>
  );
}
