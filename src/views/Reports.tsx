"use client";

import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  nowShift,
  printReport,
  shiftWin,
  sk,
  useStoreActions,
  useStoreSelector,
  useTick,
  type Machine,
  type MeterReading,
  type ReportLog,
  type ReportRow,
  type ReportSourceRow,
  type ShiftKey,
  type Stamp,
  type Unit,
  type State,
} from "../lib/store";
import {
  CATS,
  CODE,
  addDays,
  appliesTo,
  clock,
  fmt,
  longDate,
  todayStr,
  type CatKey,
  type MType,
} from "../data/ffp";
import {
  Btn,
  Chip,
  Empty,
  Modal,
  PageHead,
  Panel,
  Segmented,
  SelectInput,
  TextInput,
  TYPE_COLORS,
  type Route,
} from "../components/ui";
import { SummaryPanel, Timeline } from "../components/ShiftBits";
import AdhocMonthly from "../components/AdhocMonthly";

const Actuals = lazy(() => import("./Actuals"));
const ProductionSummary = lazy(() => import("../components/ProductionSummary"));
import { ActivityComments, ReportOperators } from "../components/EquipmentLog";
import ProductionEntries from "../components/ProductionEntries";
import { changeReportTab, visibleReportTabs } from "../lib/report-tabs";
import { Calendar, ChevronLeft, ChevronRight, Plus, Printer, Radio, RotateCcw, Trash2, X } from "lucide-react";

const selectReportsState = (state: State) => ({
  act: state.act,
  adate: state.adate,
  archivedMachines: state.archivedMachines,
  dayStart: state.dayStart,
  machines: state.machines,
  reportTabs: state.reportTabs,
  reports: state.reports,
  shifts: state.shifts,
});

const SLOT = 15 * 60 * 1000;
const SLOTS = 48;

type GroupKey = "OT" | "OD" | "SB" | "BL" | "PL" | "BLO";

/* Row groups follow the paper equipment log: DS codes report as Operating Delay (OD). */
const GROUPS: { key: GroupKey; label: string; short: string; cats: CatKey[]; color: string }[] = [
  { key: "OT", label: "Operating Time (OT)", short: "OT", cats: ["OT"], color: CATS.OT.c },
  { key: "OD", label: "Operating Delay (OD)", short: "OD", cats: ["OD", "DS"], color: CATS.OD.c },
  { key: "SB", label: "Operating Standby (OS)", short: "OS", cats: ["SB"], color: CATS.SB.c },
  { key: "BL", label: "Breakdown Loss (BL)", short: "BL", cats: ["BL"], color: CATS.BL.c },
  { key: "PL", label: "Planned Loss (PL)", short: "PL", cats: ["PL"], color: CATS.PL.c },
  { key: "BLO", label: "Breakdown Loss Other (BLO)", short: "BLO", cats: ["BLO"], color: CATS.BLO.c },
];

const groupForCat = (cat: CatKey) => GROUPS.find((g) => g.cats.includes(cat)) ?? GROUPS[0];
const groupByKey = (key: string) => GROUPS.find((g) => g.key === key) ?? GROUPS[0];

function codesForGroup(group: (typeof GROUPS)[number], type: MType) {
  return Object.values(CODE)
    .filter((c) => group.cats.includes(c.cat) && appliesTo(c, type))
    .sort((a, b) => a.code - b.code);
}

const TABS = [
  { id: "log", label: "Equipment log" },
  { id: "adhoc", label: "Adhoc (Monthly)" },
  { id: "fuel", label: "Fuel usage (estimate)" },
  { id: "summary", label: "Shift summary" },
  { id: "production", label: "Production Summary" },
] as const;

function FieldLabel({ children }: { children: string }) {
  return (
    <p className="mb-1 font-mono text-[0.58rem] uppercase tracking-[0.14em] text-mut">{children}</p>
  );
}

function Readout({ label, value, wide = false }: { label: string; value: string; wide?: boolean }) {
  return (
    <div className={wide ? "sm:col-span-2" : ""}>
      <FieldLabel>{label}</FieldLabel>
      <div
        className="truncate rounded border border-line bg-tint px-3 py-2 font-mono text-sm font-bold tabular-nums text-ink"
        title={value}
      >
        {value}
      </div>
    </div>
  );
}

export default function Reports({
  go,
  initialTab = "log",
}: {
  go: (route: Route) => void;
  initialTab?: (typeof TABS)[number]["id"];
}) {
  const s = useStoreSelector(selectReportsState);
  const { set, say } = useStoreActions();

  const [tab, setTab] = useState<(typeof TABS)[number]["id"]>(initialTab);
  const [date, setDate] = useState(() => s.adate || todayStr());
  const [adhocMonth, setAdhocMonth] = useState(() => (s.adate || todayStr()).slice(0, 7));
  const [shift, setShift] = useState<ShiftKey>(() => nowShift(s.dayStart).shift);
  const [unitId, setUnitId] = useState("");
  const [showTabPicker, setShowTabPicker] = useState(false);
  const [tabToAdd, setTabToAdd] = useState("");

  const machinesById = useMemo(
    () => new Map([...s.archivedMachines, ...s.machines].map((m) => [m.id, m])),
    [s.archivedMachines, s.machines]
  );

  const shiftKey = sk(date, shift);
  const rec = s.shifts[shiftKey] ?? null;
  const now = useTick(1000, rec?.state === "live");
  const tabPreferences = s.reportTabs?.[shiftKey];
  const availableIds = useMemo(() => {
    const savedReportIds = Object.keys(s.reports ?? {})
      .filter((key) => key.startsWith(`${shiftKey}|`))
      .map((key) => key.slice(shiftKey.length + 1));
    const ids = [...new Set([...s.machines.map((m) => m.id), ...Object.keys(rec?.units ?? {}), ...savedReportIds])];
    return ids.filter((id) => machinesById.has(id)).sort((a, b) => {
      const ma = machinesById.get(a)!;
      const mb = machinesById.get(b)!;
      const rank = (type: MType) => type === "Excavator" ? 0 : type === "Haul truck" ? 1 : 2;
      return rank(ma.type) - rank(mb.type) || ma.type.localeCompare(mb.type) ||
        a.localeCompare(b, undefined, { numeric: true });
    });
  }, [s.machines, s.reports, shiftKey, rec, machinesById]);
  const unitIds = visibleReportTabs(availableIds, tabPreferences);
  const addableIds = availableIds.filter((id) => !unitIds.includes(id));
  const selectedTabToAdd = addableIds.includes(tabToAdd) ? tabToAdd : addableIds[0] ?? "";
  const selectedId = unitIds.includes(unitId) ? unitId : unitIds[0] ?? "";
  const unit: Unit | undefined = rec?.units[selectedId];
  const machine = machinesById.get(selectedId);
  const reportKey = `${date}|${shift}|${selectedId}`;
  const report: ReportLog | undefined = s.reports?.[reportKey];

  const moveAdhocMonth = (amount: number) => setAdhocMonth((current) => {
    const [year, monthNumber] = current.split("-").map(Number);
    const next = new Date(year, monthNumber - 1 + amount, 1);
    return `${next.getFullYear()}-${String(next.getMonth() + 1).padStart(2, "0")}`;
  });

  const closeTabPicker = () => { setShowTabPicker(false); setTabToAdd(""); };
  const addTab = (id: string) => {
    if (!addableIds.includes(id)) return;
    set((draft) => {
      draft.reportTabs = { ...draft.reportTabs, [shiftKey]: changeReportTab(draft.reportTabs?.[shiftKey], id, true) };
    });
    setUnitId(id);
    closeTabPicker();
    say(`${id} report tab added.`);
  };
  const removeTab = (id: string) => {
    if (id === selectedId) {
      const index = unitIds.indexOf(id);
      setUnitId(unitIds[index + 1] ?? unitIds[index - 1] ?? "");
    }
    set((draft) => {
      draft.reportTabs = { ...draft.reportTabs, [shiftKey]: changeReportTab(draft.reportTabs?.[shiftKey], id, false) };
    });
    say(`${id} tab hidden. Report data has been kept; use Add tab to restore it.`);
  };
  const restoreDefaultTabs = () => {
    set((draft) => {
      const preferences = { ...draft.reportTabs };
      delete preferences[shiftKey];
      draft.reportTabs = preferences;
    });
    closeTabPicker();
    say("Default machine tabs restored. HE018 is excluded.");
  };

  /* Blank equipment logs are available without creating Dispatch records. */
  const derived = useMemo(() => {
    if (!machine) return null;
    const [ws, we] = shiftWin(date, shift, s.dayStart);
    const events = unit?.ev ?? [];
    const slotTimes = Array.from({ length: SLOTS }, (_, i) => ws + i * SLOT);

    const active: (number | null)[] = [];
    let ptr = 0;
    for (const t of slotTimes) {
      while (ptr + 1 < events.length && events[ptr + 1].t <= t) ptr++;
      const e = events[ptr];
      active.push(e && e.t <= t && e.t < we && CODE[e.c] ? e.c : null);
    }

    const occurred = [...new Set(events.map((e) => e.c))].filter((c) => CODE[c]);
    const rows: ReportRow[] = GROUPS.flatMap((group) =>
      occurred
        .filter((code) => group.cats.includes(CODE[code].cat))
        .sort((a, b) => a - b)
        .map((code) => ({
          id: `d-${code}`,
          group: group.key,
          code,
          cells: active.map((a) => a === code),
        }))
    );

    const locationRows: ReportSourceRow[] = [];
    const seen = new Set<string>();
    const addLocationRows = (stamps: Stamp[], kind: ReportSourceRow["kind"]) => {
      for (const name of [...new Set(stamps.map((x) => x.n).filter(Boolean))]) {
        const rowKey = `${kind}|${name}`;
        if (seen.has(rowKey)) continue;
        seen.add(rowKey);
        const own = stamps.filter((x) => x.n === name).sort((a, b) => a.t - b.t);
        const cells = slotTimes.map((t) => {
          let current = "";
          for (const st of own) {
            if (st.t <= t) current = st.n;
            else break;
          }
          return current === name;
        });
        locationRows.push({ id: `src-${kind}-${name}`, name, cells, kind });
      }
    };
    if (unit) {
      if (machine.type === "Excavator") {
        addLocationRows(unit.source ?? [], "source");
        addLocationRows(unit.loc, "location");
      } else if (machine.type === "Haul truck") {
        addLocationRows(unit.dump, "location");
      } else {
        addLocationRows(unit.loc, "location");
      }
    }

    return { ws, we, slotTimes, rows, locationRows };
  }, [date, shift, unit, machine, s.dayStart]);

  const normalizeCells = (cells: boolean[] | undefined) =>
    Array.from({ length: SLOTS }, (_, i) => Boolean(cells?.[i]));

  const rows: ReportRow[] = useMemo(() => {
    if (!derived) return [];
    const source = report?.rows ?? derived.rows;
    return source.map((r) => ({
      id: r.id,
      group: groupByKey(r.group).key,
      code: r.code != null && CODE[r.code] ? r.code : null,
      cells: normalizeCells(r.cells),
    }));
  }, [derived, report]);

  const sourceRows: ReportSourceRow[] = useMemo(() => {
    if (!derived) return [];
    const source = report?.sources ?? derived.locationRows;
    return source.map((r) => ({ id: r.id, name: r.name, cells: normalizeCells(r.cells) }));
  }, [derived, report]);

  const summary = useMemo(() => {
    const out = { ready: 0, delays: 0, standby: 0, planned: 0, br: 0, brOther: 0 };
    rows.forEach((row) => {
      const group = groupByKey(row.group);
      const count = row.cells.filter(Boolean).length * 0.25;
      if (group.key === "OT") out.ready += count;
      else if (group.key === "OD") out.delays += count;
      else if (group.key === "SB") out.standby += count;
      else if (group.key === "PL") out.planned += count;
      else if (group.key === "BL") out.br += count;
      else out.brOther += count;
    });
    return out;
  }, [rows]);

  /* ---- persistence helpers ---- */
  // An operator or comment edit must not snapshot the live grid or source rows.
  const editLog = useCallback((edit: (log: ReportLog) => void) => {
    set((d) => {
      d.reports ??= {};
      const log = d.reports[reportKey] ??= {};
      edit(log);
    });
  }, [reportKey, set]);

  const saveLog = useCallback((nextRows: ReportRow[], nextSources: ReportSourceRow[]) => {
    editLog((log) => {
      log.rows = nextRows;
      log.sources = nextSources;
    });
  }, [editLog]);

  const addRow = () => {
    const next = [...rows, { id: `r-${Date.now()}`, group: "OT", code: 100, cells: Array(SLOTS).fill(false) }];
    saveLog(next, sourceRows);
    say("Activity row added. Choose a Time CAT, then an activity.");
  };

  const updateRow = (rowId: string, patch: Partial<ReportRow>) => {
    const next = rows.map((row) => {
      if (row.id !== rowId) return row;
      const updated = { ...row, ...patch };
      if (patch.group && machine) {
        const group = groupByKey(patch.group);
        const options = codesForGroup(group, machine.type);
        if (updated.code == null || !options.some((c) => c.code === updated.code)) {
          updated.code = options[0]?.code ?? null;
        }
      }
      if (patch.code != null && CODE[patch.code]) {
        updated.group = groupForCat(CODE[patch.code].cat).key;
      }
      return updated;
    });
    saveLog(next, sourceRows);
  };

  const toggleCell = (rowId: string, index: number) => {
    const next = rows.map((row) =>
      row.id === rowId ? { ...row, cells: row.cells.map((on, i) => (i === index ? !on : on)) } : row
    );
    saveLog(next, sourceRows);
  };

  const deleteRow = (rowId: string) => {
    editLog((log) => {
      log.rows = rows.filter((r) => r.id !== rowId);
      if (log.activityComments) delete log.activityComments[rowId];
    });
    say("Activity row removed.");
  };

  const addSourceRow = () => {
    const next = [...sourceRows, { id: `s-${Date.now()}`, name: "New source", cells: Array(SLOTS).fill(false), kind: "source" as const }];
    saveLog(rows, next);
    say("Source row added.");
  };

  const updateSourceRow = (sourceId: string, patch: Partial<ReportSourceRow>) => {
    saveLog(rows, sourceRows.map((r) => (r.id === sourceId ? { ...r, ...patch } : r)));
  };

  const toggleSourceCell = (sourceId: string, index: number) => {
    saveLog(
      rows,
      sourceRows.map((r) =>
        r.id === sourceId ? { ...r, cells: r.cells.map((on, i) => (i === index ? !on : on)) } : r
      )
    );
  };

  const deleteSourceRow = (sourceId: string) => {
    saveLog(rows, sourceRows.filter((r) => r.id !== sourceId));
    say("Source row removed.");
  };

  /* ---- drag to fill: press on a cell and sweep horizontally to paint a range ---- */
  type DragState = { kind: "row" | "source"; id: string; start: number; value: boolean; base: boolean[] };
  const [drag, setDrag] = useState<DragState | null>(null);
  const [dragPreview, setDragPreview] = useState<{ id: string; cells: boolean[] } | null>(null);
  const dragRef = useRef<DragState | null>(null);
  const previewRef = useRef<{ id: string; cells: boolean[] } | null>(null);
  const paintedCells = (d: DragState, end: number) => {
    const lo = Math.min(d.start, end);
    const hi = Math.max(d.start, end);
    return d.base.map((on, i) => (i >= lo && i <= hi ? d.value : on));
  };

  const beginDrag = (kind: "row" | "source", id: string, index: number, cells: boolean[]) => {
    const next: DragState = { kind, id, start: index, value: !cells[index], base: [...cells] };
    dragRef.current = next;
    setDrag(next);
    const preview = { id, cells: paintedCells(next, index) };
    previewRef.current = preview;
    setDragPreview(preview);
  };

  const extendDrag = (kind: "row" | "source", id: string, index: number) => {
    const d = dragRef.current;
    if (!d || d.kind !== kind || d.id !== id) return;
    const preview = { id, cells: paintedCells(d, index) };
    previewRef.current = preview;
    setDragPreview(preview);
  };

  useEffect(() => {
    if (!drag) return;
    const finish = () => {
      const d = dragRef.current;
      const preview = previewRef.current;
      if (d && preview) {
        if (d.kind === "row") {
          saveLog(rows.map((r) => (r.id === d.id ? { ...r, cells: preview.cells } : r)), sourceRows);
        } else {
          saveLog(rows, sourceRows.map((r) => (r.id === d.id ? { ...r, cells: preview.cells } : r)));
        }
      }
      dragRef.current = null;
      previewRef.current = null;
      setDrag(null);
      setDragPreview(null);
    };
    window.addEventListener("pointerup", finish);
    window.addEventListener("pointercancel", finish);
    return () => {
      window.removeEventListener("pointerup", finish);
      window.removeEventListener("pointercancel", finish);
    };
  }, [drag, rows, sourceRows, saveLog]);

  const cellsFor = (id: string, cells: boolean[]) =>
    dragPreview && dragPreview.id === id ? dragPreview.cells : cells;

  const readings = s.act[date]?.readings?.[shift]?.[selectedId];
  const machineHours =
    readings?.start != null && readings?.end != null && readings.end >= readings.start
      ? readings.end - readings.start
      : null;

  const updateReading = (field: "start" | "end", raw: string) => {
    const trimmed = raw.trim();
    const parsed = trimmed === "" ? null : Number(trimmed);
    const val = parsed !== null && Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
    set((d) => {
      const a = d.act[date] || { day: 0, night: 0 };
      a.readings = a.readings || {};
      const shiftReadings = { ...(a.readings[shift] || {}) };
      shiftReadings[selectedId] = {
        ...(shiftReadings[selectedId] ?? { start: null, end: null }),
        [field]: val,
      };
      a.readings[shift] = shiftReadings;
      let sum = 0;
      Object.entries(shiftReadings).forEach(([id, r]) => {
        const m = machinesById.get(id);
        if (m && r.start !== null && r.end !== null && r.end >= r.start) sum += (r.end - r.start) * m.rate;
      });
      a[shift] = Math.round(sum);
      d.act[date] = a;
    });
  };

  const summaryItems = [
    { label: "Ready hours", value: summary.ready },
    { label: "Op delays", value: summary.delays },
    { label: "Op standby", value: summary.standby },
    { label: "Planned loss (PL)", value: summary.planned },
    { label: "BR loss (BL)", value: summary.br },
    { label: "BR loss others (BLO)", value: summary.brOther },
  ];

  return (
    <div>
      <PageHead
        className={tab === "production" ? "no-print" : ""}
        kicker="(Shift reports)"
        title="Reports"
        right={
          <>
            {tab === "adhoc" ? (
              <>
                <button
                  onClick={() => moveAdhocMonth(-1)}
                  className="border border-line2 p-2 text-mut transition-colors hover:border-hi hover:text-hi"
                  aria-label="Previous month"
                >
                  <ChevronLeft className="size-4" />
                </button>
                <label className="flex items-center gap-2 border border-line2 bg-card px-3 py-1.5">
                  <Calendar className="size-3.5 text-mut" />
                  <input
                    type="month"
                    aria-label="Adhoc report month"
                    value={adhocMonth}
                    onChange={(e) => e.target.value && setAdhocMonth(e.target.value)}
                    className="bg-transparent font-mono text-xs text-ink outline-none"
                  />
                </label>
                <button
                  onClick={() => moveAdhocMonth(1)}
                  className="border border-line2 p-2 text-mut transition-colors hover:border-hi hover:text-hi"
                  aria-label="Next month"
                >
                  <ChevronRight className="size-4" />
                </button>
                <Btn variant="ghost" onClick={() => setAdhocMonth(todayStr().slice(0, 7))} disabled={adhocMonth === todayStr().slice(0, 7)}>
                  This month
                </Btn>
              </>
            ) : (
              <>
                <button
                  onClick={() => setDate((d) => addDays(d, -1))}
                  className="border border-line2 p-2 text-mut transition-colors hover:border-hi hover:text-hi"
                  aria-label="Previous day"
                >
                  <ChevronLeft className="size-4" />
                </button>
                <label className="flex items-center gap-2 border border-line2 bg-card px-3 py-1.5">
                  <Calendar className="size-3.5 text-mut" />
                  <input
                    type="date"
                    aria-label="Report date"
                    value={date}
                    onChange={(e) => e.target.value && setDate(e.target.value)}
                    className="bg-transparent font-mono text-xs text-ink outline-none"
                  />
                </label>
                <button
                  onClick={() => setDate((d) => addDays(d, 1))}
                  className="border border-line2 p-2 text-mut transition-colors hover:border-hi hover:text-hi"
                  aria-label="Next day"
                >
                  <ChevronRight className="size-4" />
                </button>
                {tab !== "production" && (
                  <Segmented<ShiftKey>
                    size="sm"
                    value={shift}
                    onChange={setShift}
                    options={[
                      { value: "day", label: "Day" },
                      { value: "night", label: "Night" },
                    ]}
                  />
                )}
                <Btn variant="ghost" onClick={() => setDate(todayStr())} disabled={date === todayStr()}>
                  Today
                </Btn>
              </>
            )}
            <Btn onClick={printReport}>
              <Printer className="size-3.5" /> Print
            </Btn>
          </>
        }
      />

      <div className="no-print mb-5 flex flex-wrap gap-1 border-b border-line" role="tablist" aria-label="Report tabs">
        {TABS.map((t) => (
          <button
            key={t.id}
            role="tab"
            aria-selected={tab === t.id}
            onClick={() => setTab(t.id)}
            className={`-mb-px border-b-2 px-4 py-2.5 font-sans text-sm font-bold transition-colors ${
              tab === t.id ? "border-hi text-ink" : "border-transparent text-mut hover:text-ink"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === "adhoc" ? (
        <AdhocMonthly key={adhocMonth} month={adhocMonth} />
      ) : tab === "production" ? (
        <Suspense fallback={<div className="min-h-80 rounded-lg border border-line bg-card p-5 font-mono text-xs uppercase text-mut">Loading production summary…</div>}>
          <ProductionSummary date={date} />
        </Suspense>
      ) : tab === "fuel" ? (
        <Suspense fallback={<div className="min-h-80 rounded-lg border border-line bg-card p-5 font-mono text-xs uppercase text-mut">Loading fuel usage…</div>}>
          <Actuals embedded date={date} onDateChange={setDate} />
        </Suspense>
      ) : tab === "summary" ? (
        rec ? (
          <div className="space-y-4">
            <Panel title="Timeline" right={<Chip>{longDate(rec.date)}</Chip>}>
              <Timeline rec={rec} now={now} />
            </Panel>
            <SummaryPanel rec={rec} now={now} />
          </div>
        ) : (
          <Empty
            title={`No dispatched ${shift} shift on ${longDate(date)}`}
            hint="Equipment logs can still be completed in the Equipment log tab. Dispatch history is required for the shift summary."
            action={<Btn variant="hi" onClick={() => go("disp")}>Open Dispatch</Btn>}
          />
        )
      ) : (
        <div className="space-y-4">
          <div className="no-print flex flex-col gap-2">
            <div className="flex min-w-0 items-center gap-2">
              <div
                role="tablist"
                aria-label={`Machine report tabs for the ${shift} shift`}
                className="flex min-w-0 flex-1 flex-nowrap items-stretch gap-1.5 overflow-x-auto pb-1"
              >
                {unitIds.map((id) => {
                  const m = machinesById.get(id)!;
                  const active = id === selectedId;
                  const color = TYPE_COLORS[m.type];
                  return (
                    <div key={id} role="presentation" className={`inline-flex shrink-0 items-stretch overflow-hidden rounded-t-lg border border-b-[3px] ${
                      active ? "border-line2 bg-card text-ink" : "border-line bg-tint text-mut"
                    }`} style={{ borderBottomColor: active ? color : "transparent" }}>
                      <button
                        id={`machine-report-tab-${id}`}
                        type="button"
                        role="tab"
                        aria-label={id}
                        aria-controls="machine-equipment-log"
                        aria-selected={active}
                        tabIndex={active ? 0 : -1}
                        onClick={() => setUnitId(id)}
                        onKeyDown={(e) => {
                          const index = unitIds.indexOf(id);
                          const next = e.key === "ArrowRight" ? (index + 1) % unitIds.length :
                            e.key === "ArrowLeft" ? (index - 1 + unitIds.length) % unitIds.length :
                            e.key === "Home" ? 0 : e.key === "End" ? unitIds.length - 1 : -1;
                          if (next >= 0) {
                            e.preventDefault();
                            setUnitId(unitIds[next]);
                            document.getElementById(`machine-report-tab-${unitIds[next]}`)?.focus();
                          }
                        }}
                        title={`${m.make} ${m.model} · ${m.type}`}
                        className="flex cursor-pointer items-center gap-2 py-2 pl-3 pr-1.5 font-mono text-xs font-bold transition-colors hover:text-ink"
                      >
                        <span className="size-2 shrink-0 rounded-full" style={{ background: color }} aria-hidden />
                        {id}
                      </button>
                      <button
                        type="button"
                        aria-label={`Remove ${id} report tab`}
                        title="Hide tab (report data is kept)"
                        onClick={() => removeTab(id)}
                        className="grid w-6 shrink-0 cursor-pointer place-items-center text-mut transition-colors hover:bg-dn/10 hover:text-dn"
                      >
                        <X aria-hidden className="size-3" />
                      </button>
                    </div>
                  );
                })}
              </div>
              <Btn
                type="button"
                aria-haspopup="dialog"
                onClick={() => setShowTabPicker(true)}
                className="shrink-0 px-3 py-2 text-xs"
              >
                <Plus aria-hidden className="size-3.5" /> Add tab
              </Btn>
            </div>
            <p className="text-xs text-mut">
              All fleet machines except HE018 are shown by default. Add or hide tabs for this {shift} shift; report data is kept.
            </p>
          </div>

          {!derived || !machine ? (
            <Empty
              title="No machine tabs shown"
              hint="Use Add tab to select a machine or restore the default tabs. Hiding a tab does not delete its report."
              action={<Btn variant="hi" onClick={() => setShowTabPicker(true)}><Plus aria-hidden className="size-4" /> Add tab</Btn>}
            />
          ) : (
          <div id="machine-equipment-log" role="tabpanel" aria-labelledby={`machine-report-tab-${selectedId}`} className="min-w-0 space-y-4">
          {!unit && (
            <p role="status" className="rounded-lg border border-line bg-tint/50 px-4 py-3 text-xs text-mut">
              {machine.id} has not been added to Dispatch for this {shift} shift. You can complete its equipment log here without adding it to Dispatch.
            </p>
          )}

          {/* ---- report header ---- */}
          <Panel
            title="Equipment log"
            right={<Chip tone="hi">{machine.id} · {machine.type}</Chip>}
          >
            <div className="mb-3">
              <FieldLabel>Operators</FieldLabel>
              <ReportOperators
                key={reportKey}
                machine={machine}
                stamps={unit?.op ?? []}
                report={report}
                start={derived.ws}
                end={rec?.end ?? derived.we}
                onChange={(key, operator) => {
                  editLog((log) => {
                    log.operatorOverrides ??= {};
                    if (operator === undefined) delete log.operatorOverrides[key];
                    else log.operatorOverrides[key] = operator;
                  });
                  say(`${machine.id} equipment log operator updated.`);
                }}
                onManage={() => go("operators")}
              />
            </div>
            <div className="grid grid-cols-2 gap-x-4 gap-y-3 md:grid-cols-3 xl:grid-cols-5">
              <div>
                <FieldLabel>Shift</FieldLabel>
                <SelectInput
                  aria-label="Shift"
                  value={shift}
                  onChange={(e) => setShift(e.target.value as ShiftKey)}
                >
                  <option value="day">Day</option>
                  <option value="night">Night</option>
                </SelectInput>
              </div>
              <div>
                <FieldLabel>SMU reading — start</FieldLabel>
                <TextInput
                  type="number"
                  min={0}
                  step="any"
                  inputMode="decimal"
                  aria-label="SMU reading start"
                  placeholder="—"
                  value={readings?.start ?? ""}
                  onChange={(e) => updateReading("start", e.target.value)}
                />
              </div>
              <div>
                <FieldLabel>SMU reading — end</FieldLabel>
                <TextInput
                  type="number"
                  min={0}
                  step="any"
                  inputMode="decimal"
                  aria-label="SMU reading end"
                  placeholder="—"
                  value={readings?.end ?? ""}
                  onChange={(e) => updateReading("end", e.target.value)}
                />
              </div>
              <Readout label="Machine hours" value={machineHours != null ? fmt(machineHours, 1) : "—"} />
              <Readout label="Window" value={`${clock(derived.ws)}–${clock(derived.we)}`} />
            </div>
            <p className="mt-3 font-mono text-[0.62rem] leading-relaxed text-mut">
              Operator edits, activity rows, sources and comments are saved for this machine and shift.
              SMU readings update Fuel usage (estimate).
            </p>
          </Panel>

          {/* ---- 15 minute grid ---- */}
          <Panel title="Time grid" right={<Chip>{rows.length} {rows.length === 1 ? "activity" : "activities"}</Chip>} bodyClass="p-0">
            <div
              role="region"
              aria-label="Equipment log time grid"
              tabIndex={0}
              className="select-none overflow-x-auto focus-visible:outline-offset-[-2px]"
              style={{ touchAction: "pan-y" }}
            >
              <table className="tbl w-full table-fixed" style={{ minWidth: 900 }}>
                <colgroup>
                  <col style={{ width: 206 }} />
                  <col style={{ width: 246 }} />
                  {derived.slotTimes.map((t) => (
                    <col key={t} />
                  ))}
                  <col style={{ width: 52 }} />
                  <col style={{ width: 30 }} />
                </colgroup>
                <caption className="sr-only">
                  15 minute activity log for {machine.id} on {longDate(date)} {shift} shift
                </caption>
                <thead>
                  <tr>
                    <th scope="col" className="border-r border-line2 bg-card px-2 align-bottom">
                      Time CAT
                    </th>
                    <th scope="col" className="border-r border-line2 bg-card px-2 align-bottom">
                      Activity
                    </th>
                    {derived.slotTimes.map((t) => (
                      <th
                        key={t}
                        scope="col"
                        className="relative h-12 px-0 py-0 text-center align-bottom"
                        title={clock(t)}
                      >
                        <span
                          className="absolute bottom-1 left-1/2 block origin-bottom-left whitespace-nowrap font-mono text-[0.5rem] tracking-normal text-mut"
                          style={{ transform: "translateX(-0.3rem) rotate(-90deg)", transformOrigin: "left bottom" }}
                        >
                          {clock(t)}
                        </span>
                      </th>
                    ))}
                    <th scope="col" className="px-1 text-right align-bottom">Hrs</th>
                    <th scope="col" aria-label="Row actions" />
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row) => {
                    const group = groupByKey(row.group);
                    const options = codesForGroup(group, machine.type);
                    const hours = row.cells.filter(Boolean).length * 0.25;
                    return (
                      <tr key={row.id}>
                        <td className="border-r border-line2 bg-card px-1">
                          <select
                            aria-label={`Time CAT for row ${row.id}`}
                            value={group.key}
                            title={group.label}
                            onChange={(e) => updateRow(row.id, { group: e.target.value })}
                            className="w-full min-w-0 cursor-pointer rounded border border-transparent bg-transparent py-1 pl-1 pr-0.5 font-sans text-[0.68rem] font-semibold leading-tight text-ink outline-none transition-colors hover:border-line focus-visible:border-hi"
                          >
                            {GROUPS.map((g) => (
                              <option key={g.key} value={g.key} title={g.label}>
                                {g.label}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="border-r border-line2 bg-card px-1">
                          <select
                            aria-label={`Activity for row ${row.id}`}
                            value={row.code ?? ""}
                            title={row.code != null && CODE[row.code] ? `${group.short} ${CODE[row.code].d}` : "No activity"}
                            onChange={(e) =>
                              updateRow(row.id, { code: e.target.value ? Number(e.target.value) : null })
                            }
                            className="w-full min-w-0 cursor-pointer rounded border border-transparent bg-transparent py-1 pl-1 pr-0.5 font-mono text-[0.62rem] uppercase leading-tight text-mut outline-none transition-colors hover:border-line focus-visible:border-hi"
                          >
                            <option value="">No activity</option>
                            {options.map((c) => (
                              <option key={c.code} value={c.code} title={`${group.short} ${c.d}`}>
                                {group.short} {c.d}
                              </option>
                            ))}
                          </select>
                        </td>
                        {cellsFor(row.id, row.cells).map((on, i) => (
                          <td
                            key={i}
                            className="cursor-crosshair border-l border-line/40 text-center"
                            style={{ padding: 0 }}
                            onPointerDown={(e) => {
                              if (e.button !== 0) return;
                              e.preventDefault();
                              try { e.currentTarget.releasePointerCapture(e.pointerId); } catch { /* noop */ }
                              beginDrag("row", row.id, i, row.cells);
                            }}
                            onPointerEnter={() => extendDrag("row", row.id, i)}
                          >
                            <button
                              type="button"
                              aria-label={`${on ? "Clear" : "Mark"} ${clock(derived.slotTimes[i])} for ${row.code != null ? `${group.short} ${CODE[row.code].d}` : "row"}`}
                              aria-pressed={on}
                              onKeyDown={(e) => {
                                if (e.key === "Enter" || e.key === " ") {
                                  e.preventDefault();
                                  toggleCell(row.id, i);
                                }
                              }}
                              title={`${clock(derived.slotTimes[i])} · ${row.code != null ? `${group.short} ${CODE[row.code].d}` : "no activity"}`}
                              className="pointer-events-none flex h-7 w-full items-center justify-center overflow-hidden font-mono text-[0.5rem] font-bold leading-none transition-colors"
                              style={on ? { background: group.color, color: "#10151c" } : undefined}
                            >
                              {on ? group.short : ""}
                            </button>
                          </td>
                        ))}
                        <td className="n font-mono text-[0.62rem] tabular-nums">{fmt(hours, 2)}</td>
                        <td className="n">
                          <button
                            type="button"
                            onClick={() => deleteRow(row.id)}
                            aria-label={`Remove row ${row.id}`}
                            title="Remove row"
                            className="text-mut transition-colors hover:text-dn"
                          >
                            <Trash2 className="size-3.5" />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                  {!rows.length && (
                    <tr>
                      <td colSpan={2 + SLOTS + 2}>
                        <p className="py-6 text-center font-mono text-[0.65rem] uppercase tracking-wider text-mut">
                          No activities yet. Add a row below, choose a Time CAT, then an activity.
                        </p>
                      </td>
                    </tr>
                  )}

                  {sourceRows.length > 0 && (
                    <>
                      <tr>
                        <td colSpan={2 + SLOTS + 2} className="bg-tint font-mono text-[0.6rem] uppercase tracking-wider text-mut">
                          Material / Source block
                        </td>
                      </tr>
                      {sourceRows.map((row) => (
                        <tr key={row.id}>
                          <td className="border-r border-line2 bg-card px-2">
                            <span className="block truncate font-mono text-[0.62rem] uppercase text-mut">{row.kind === "location" ? "Location" : "Source"}</span>
                          </td>
                          <td className="border-r border-line2 bg-card px-1">
                            <TextInput
                              aria-label={`Source name for row ${row.id}`}
                              value={row.name}
                              onChange={(e) => updateSourceRow(row.id, { name: e.target.value })}
                              className="w-full min-w-0 border-0 bg-transparent px-1 py-1 font-sans text-[0.68rem] font-semibold normal-case tracking-normal text-ink"
                            />
                          </td>
                          {cellsFor(row.id, row.cells).map((on, i) => (
                            <td
                              key={i}
                              className="cursor-crosshair border-l border-line/40 text-center"
                              style={{ padding: 0 }}
                              onPointerDown={(e) => {
                                if (e.button !== 0) return;
                                e.preventDefault();
                                try { e.currentTarget.releasePointerCapture(e.pointerId); } catch { /* noop */ }
                                beginDrag("source", row.id, i, row.cells);
                              }}
                              onPointerEnter={() => extendDrag("source", row.id, i)}
                            >
                              <button
                                type="button"
                                aria-label={`${on ? "Clear" : "Mark"} ${clock(derived.slotTimes[i])} for source ${row.name}`}
                                aria-pressed={on}
                                onKeyDown={(e) => {
                                  if (e.key === "Enter" || e.key === " ") {
                                    e.preventDefault();
                                    toggleSourceCell(row.id, i);
                                  }
                                }}
                                title={`${clock(derived.slotTimes[i])} · ${row.name}`}
                                className="pointer-events-none flex h-7 w-full items-center justify-center font-mono text-[0.5rem] font-bold leading-none text-mut"
                              >
                                {on ? "X" : ""}
                              </button>
                            </td>
                          ))}
                          <td className="n font-mono text-[0.62rem] tabular-nums">
                            {fmt(row.cells.filter(Boolean).length * 0.25, 2)}
                          </td>
                          <td className="n">
                            <button
                              type="button"
                              onClick={() => deleteSourceRow(row.id)}
                              aria-label={`Remove source row ${row.id}`}
                              title="Remove source row"
                              className="text-mut transition-colors hover:text-dn"
                            >
                              <Trash2 className="size-3.5" />
                            </button>
                          </td>
                        </tr>
                      ))}
                    </>
                  )}
                </tbody>
              </table>
            </div>

            <div className="flex flex-wrap items-center gap-2 border-t border-line px-4 py-3">
              <Btn variant="hi" onClick={addRow}>
                <Plus className="size-3.5" /> Add activity row
              </Btn>
              <Btn onClick={addSourceRow}>
                <Plus className="size-3.5" /> Add source row
              </Btn>
              <span className="ml-auto font-mono text-[0.62rem] text-mut">
                Click a cell to toggle it, or press and drag across cells to fill a range.
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-line px-4 py-3">
              {GROUPS.map((g) => (
                <span key={g.key} className="inline-flex items-center gap-1.5 font-mono text-[0.6rem] uppercase tracking-wider text-mut">
                  <i className="size-2.5" style={{ background: g.color }} />
                  {g.label}
                </span>
              ))}
            </div>
          </Panel>

          {/* ---- time category summary ---- */}
          <Panel title="Time cat summary">
            <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
              {summaryItems.map((item) => (
                <div key={item.label}>
                  <p className="mb-1 font-mono text-[0.58rem] uppercase tracking-[0.12em] text-mut">{item.label}</p>
                  <div className="rounded border border-line bg-tint px-3 py-2 text-center font-mono text-base font-bold tabular-nums text-ink">
                    {fmt(item.value, 2)}
                  </div>
                </div>
              ))}
            </div>
            <div className="mt-3 flex flex-wrap items-center gap-3 border-t border-line pt-3 font-mono text-[0.62rem] text-mut">
              <span className="inline-flex items-center gap-1.5">
                <Radio className="size-3.5 text-mut" /> Machine {machine.id} · {longDate(date)} · {shift === "day" ? "Day" : "Night"} shift
              </span>
              <span className="ml-auto">Each cell = 15 minutes · total {fmt(rows.reduce((a, r) => a + r.cells.filter(Boolean).length * 0.25, 0), 2)} hrs logged</span>
            </div>
          </Panel>

          <ActivityComments
            key={reportKey}
            rows={rows}
            events={unit?.ev ?? []}
            comments={report?.activityComments}
            onChange={(rowId, text) => editLog((log) => {
              log.activityComments ??= {};
              if (text) log.activityComments[rowId] = text;
              else delete log.activityComments[rowId];
            })}
          />
          <ProductionEntries key={`production-${reportKey}`} date={date} shift={shift} machineId={machine.id} />
          </div>
          )}
        </div>
      )}

      {showTabPicker && (
        <Modal open onClose={closeTabPicker} title="Add machine tab">
          <div className="space-y-4 p-4">
            <p className="text-sm text-mut">
              Show a machine on the {shift} shift report for {longDate(date)}. HE018 is optional. Adding a tab does not add the machine to Dispatch.
            </p>
            {addableIds.length ? (
              <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); addTab(selectedTabToAdd); }}>
                <label htmlFor="report-machine-to-add" className="block text-xs font-semibold uppercase tracking-wide text-mut">Machine</label>
                <SelectInput
                  id="report-machine-to-add"
                  autoFocus
                  value={selectedTabToAdd}
                  onChange={(e) => setTabToAdd(e.target.value)}
                >
                  {addableIds.map((id) => {
                    const m = machinesById.get(id)!;
                    return <option key={id} value={id}>{id} · {m.make} {m.model}</option>;
                  })}
                </SelectInput>
                <div className="flex justify-end gap-2">
                  <Btn type="button" variant="ghost" onClick={closeTabPicker}>Cancel</Btn>
                  <Btn type="submit" variant="hi" disabled={!selectedTabToAdd}><Plus aria-hidden className="size-3.5" /> Add tab</Btn>
                </div>
              </form>
            ) : (
              <p className="text-sm text-mut">All available machines already have tabs.</p>
            )}
            <div className="border-t border-line pt-3">
              <Btn type="button" onClick={restoreDefaultTabs}><RotateCcw aria-hidden className="size-3.5" /> Restore default tabs</Btn>
              <p className="mt-2 text-xs text-mut">Shows all fleet machines except HE018. Existing log entries and readings stay unchanged.</p>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}
