"use client";

import { useMemo, useState } from "react";
import {
  nowShift,
  printReport,
  shiftWin,
  sk,
  useStore,
  useTick,
  type Machine,
  type MeterReading,
  type ReportLog,
  type ReportRow,
  type ReportSourceRow,
  type ShiftKey,
  type Stamp,
  type Unit,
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
  PageHead,
  Panel,
  Segmented,
  SelectInput,
  TextInput,
  TYPE_COLORS,
  type Route,
} from "../components/ui";
import { SummaryPanel, Timeline } from "../components/ShiftBits";
import { useOperatorQualifications } from "../lib/operator-qualifications";
import { Calendar, ChevronLeft, ChevronRight, Plus, Printer, Radio, Trash2 } from "lucide-react";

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
  { id: "summary", label: "Shift summary" },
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

export default function Reports({ go }: { go: (route: Route) => void }) {
  const { s, set, say } = useStore();
  const now = useTick(1000);
  const { operators } = useOperatorQualifications();

  const [tab, setTab] = useState<(typeof TABS)[number]["id"]>("log");
  const [date, setDate] = useState(() => s.adate || todayStr());
  const [shift, setShift] = useState<ShiftKey>(() => nowShift(s.dayStart).shift);
  const [unitId, setUnitId] = useState("");

  const machinesById = useMemo(
    () => new Map([...s.archivedMachines, ...s.machines].map((m) => [m.id, m])),
    [s.archivedMachines, s.machines]
  );

  const rec = s.shifts[sk(date, shift)] ?? null;
  const unitIds = useMemo(() => {
    if (!rec) return [];
    return Object.keys(rec.units).sort((a, b) => {
      const ma = machinesById.get(a);
      const mb = machinesById.get(b);
      return (ma?.type ?? "").localeCompare(mb?.type ?? "") || a.localeCompare(b);
    });
  }, [rec, machinesById]);
  const selectedId = unitIds.includes(unitId) ? unitId : unitIds[0] ?? "";
  const unit: Unit | undefined = rec?.units[selectedId];
  const machine = machinesById.get(selectedId);
  const reportKey = `${date}|${shift}|${selectedId}`;
  const report: ReportLog | undefined = s.reports?.[reportKey];

  /* ---- derived equipment log (from dispatch history) ---- */
  const derived = useMemo(() => {
    if (!rec || !unit || !machine) return null;
    const [ws, we] = shiftWin(rec.date, rec.shift, s.dayStart);
    const slotTimes = Array.from({ length: SLOTS }, (_, i) => ws + i * SLOT);

    const active: (number | null)[] = [];
    let ptr = 0;
    for (const t of slotTimes) {
      while (ptr + 1 < unit.ev.length && unit.ev[ptr + 1].t <= t) ptr++;
      const e = unit.ev[ptr];
      active.push(e && e.t <= t && e.t < we && CODE[e.c] ? e.c : null);
    }

    const occurred = [...new Set(unit.ev.map((e) => e.c))].filter((c) => CODE[c]);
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
    const addLocationRows = (stamps: Stamp[]) => {
      for (const name of [...new Set(stamps.map((x) => x.n).filter(Boolean))]) {
        if (seen.has(name)) continue;
        seen.add(name);
        const own = stamps.filter((x) => x.n === name).sort((a, b) => a.t - b.t);
        const cells = slotTimes.map((t) => {
          let current = "";
          for (const st of own) {
            if (st.t <= t) current = st.n;
            else break;
          }
          return current === name;
        });
        locationRows.push({ id: `src-${name}`, name, cells });
      }
    };
    if (machine.type === "Excavator") {
      addLocationRows(unit.source ?? []);
      addLocationRows(unit.loc);
    } else if (machine.type === "Haul truck") {
      addLocationRows(unit.dump);
    } else {
      addLocationRows(unit.loc);
    }

    return { ws, we, slotTimes, rows, locationRows };
  }, [rec, unit, machine, s.dayStart]);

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
  const saveLog = (nextRows: ReportRow[], nextSources: ReportSourceRow[]) => {
    set((d) => {
      const reports = { ...(d.reports ?? {}) };
      reports[reportKey] = { ...(reports[reportKey] ?? {}), rows: nextRows, sources: nextSources };
      d.reports = reports;
    });
  };

  const updateHeader = (patch: ReportLog["header"]) => {
    set((d) => {
      const reports = { ...(d.reports ?? {}) };
      reports[reportKey] = {
        ...(reports[reportKey] ?? {}),
        header: { ...(reports[reportKey]?.header ?? {}), ...patch },
      };
      d.reports = reports;
    });
  };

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
    saveLog(rows.filter((r) => r.id !== rowId), sourceRows);
    say("Activity row removed.");
  };

  const addSourceRow = () => {
    const next = [...sourceRows, { id: `s-${Date.now()}`, name: "New source", cells: Array(SLOTS).fill(false) }];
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

  /* ---- header values ---- */
  const lastOp = unit?.op[unit.op.length - 1];
  const rosterOperator = lastOp?.operatorId
    ? operators.find((o) => o.id === lastOp.operatorId)
    : undefined;
  const baseOperatorName = lastOp?.n || "";
  const baseOperatorId = rosterOperator?.idNumber ?? "";
  const baseCrew = rosterOperator?.crew ?? "";
  const header = report?.header ?? {};
  const operatorName = header.operatorName ?? baseOperatorName;
  const operatorIdNo = header.operatorId ?? baseOperatorId;
  const crew = header.crew ?? baseCrew;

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
        kicker="(Shift reports)"
        title="Reports"
        right={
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
            <Segmented<ShiftKey>
              size="sm"
              value={shift}
              onChange={setShift}
              options={[
                { value: "day", label: "Day" },
                { value: "night", label: "Night" },
              ]}
            />
            <Btn variant="ghost" onClick={() => setDate(todayStr())} disabled={date === todayStr()}>
              Today
            </Btn>
            <Btn onClick={printReport}>
              <Printer className="size-3.5" /> Print
            </Btn>
          </>
        }
      />

      <div className="mb-5 flex flex-wrap gap-1 border-b border-line" role="tablist" aria-label="Report tabs">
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

      {!rec ? (
        <Empty
          title={`No shift on ${longDate(date)}`}
          hint={`The ${shift} shift of this date was never dispatched. Open Dispatch to run it, or pick another date.`}
          action={
            <Btn variant="hi" onClick={() => go("disp")}>
              Open Dispatch
            </Btn>
          }
        />
      ) : tab === "summary" ? (
        <div className="space-y-4">
          <Panel title="Timeline" right={<Chip>{longDate(rec.date)}</Chip>}>
            <Timeline rec={rec} now={now} />
          </Panel>
          <SummaryPanel rec={rec} now={now} />
        </div>
      ) : !unitIds.length || !derived || !machine ? (
        <Empty
          title="No machines on this shift"
          hint="Add machines in Dispatch and record their status codes, then the equipment log fills in here."
          action={
            <Btn variant="hi" onClick={() => go("disp")}>
              Open Dispatch
            </Btn>
          }
        />
      ) : (
        <div className="space-y-4">
          {/* ---- machine tabs ---- */}
          <div
            role="tablist"
            aria-label={`Machines on the ${shift} shift`}
            className="flex gap-1.5 overflow-x-auto pb-1"
          >
            {unitIds.map((id) => {
              const m = machinesById.get(id);
              const active = id === selectedId;
              const color = TYPE_COLORS[m?.type ?? "Other"];
              return (
                <button
                  key={id}
                  role="tab"
                  aria-selected={active}
                  onClick={() => setUnitId(id)}
                  title={m ? `${m.make} ${m.model} · ${m.type}` : id}
                  className={`shrink-0 rounded-t-lg border px-4 py-2 font-mono text-xs font-bold transition-colors ${
                    active ? "border-line2 bg-card text-ink" : "border-line bg-tint text-mut hover:text-ink"
                  }`}
                  style={active ? { borderBottomColor: color, borderBottomWidth: 3 } : undefined}
                >
                  <span className="mr-2 inline-block size-2 rounded-full align-middle" style={{ background: color }} />
                  {id}
                </button>
              );
            })}
          </div>

          {/* ---- report header ---- */}
          <Panel
            title="Equipment log"
            right={<Chip tone="hi">{machine.id} · {machine.type}</Chip>}
          >
            <div className="grid grid-cols-2 gap-x-4 gap-y-3 md:grid-cols-3 xl:grid-cols-4">
              <div>
                <FieldLabel>Operator name</FieldLabel>
                <TextInput
                  aria-label="Operator name"
                  value={operatorName}
                  placeholder="Not set"
                  onChange={(e) => updateHeader({ operatorName: e.target.value })}
                />
              </div>
              <div>
                <FieldLabel>Operator ID</FieldLabel>
                <TextInput
                  aria-label="Operator ID"
                  value={operatorIdNo}
                  placeholder="—"
                  onChange={(e) => updateHeader({ operatorId: e.target.value })}
                />
              </div>
              <div>
                <FieldLabel>Crew</FieldLabel>
                <SelectInput
                  aria-label="Crew"
                  value={crew}
                  onChange={(e) => updateHeader({ crew: e.target.value })}
                >
                  <option value="">Unassigned</option>
                  <option value="A">Crew A</option>
                  <option value="B">Crew B</option>
                  <option value="C">Crew C</option>
                </SelectInput>
              </div>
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
              <Readout label="Machine ID" value={machine.id} />
              <Readout label="Machine type" value={`${machine.make} ${machine.model} · ${machine.type}`} wide />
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
              Header fields, activity rows and source rows are editable and saved for this machine on this shift.
              SMU readings update Actuals. Status codes default to this shift&apos;s dispatch history.
            </p>
          </Panel>

          {/* ---- 15 minute grid ---- */}
          <Panel title="Time grid" right={<Chip>{rows.length} activities</Chip>} bodyClass="p-0">
            <div
              role="region"
              aria-label="Equipment log time grid"
              tabIndex={0}
              className="overflow-x-auto focus-visible:outline-offset-[-2px]"
            >
              <table className="tbl min-w-max">
                <caption className="sr-only">
                  15 minute activity log for {machine.id} on {longDate(rec.date)} {shift} shift
                </caption>
                <thead>
                  <tr>
                    <th
                      scope="col"
                      className="sticky left-0 z-20 border-r border-line2 bg-card"
                      style={{ width: 190, minWidth: 190 }}
                    >
                      Time CAT
                    </th>
                    <th
                      scope="col"
                      className="sticky left-[190px] z-20 border-r border-line2 bg-card"
                      style={{ width: 210, minWidth: 210 }}
                    >
                      Activity
                    </th>
                    {derived.slotTimes.map((t) => (
                      <th
                        key={t}
                        scope="col"
                        className="px-0 py-2 text-center"
                        style={{ minWidth: 26 }}
                      >
                        <span className="text-[0.5rem] tracking-normal">{clock(t)}</span>
                      </th>
                    ))}
                    <th scope="col" className="text-right">Total hrs</th>
                    <th scope="col" className="w-10" aria-label="Row actions" />
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row) => {
                    const group = groupByKey(row.group);
                    const options = codesForGroup(group, machine.type);
                    const hours = row.cells.filter(Boolean).length * 0.25;
                    return (
                      <tr key={row.id}>
                        <td className="sticky left-0 z-10 border-r border-line2 bg-card">
                          <SelectInput
                            aria-label={`Time CAT for row ${row.id}`}
                            value={group.key}
                            onChange={(e) => updateRow(row.id, { group: e.target.value })}
                            className="w-full min-w-0 border-0 bg-transparent px-1 py-1 font-sans text-[0.68rem] font-semibold normal-case tracking-normal text-ink"
                          >
                            {GROUPS.map((g) => (
                              <option key={g.key} value={g.key}>
                                {g.label}
                              </option>
                            ))}
                          </SelectInput>
                        </td>
                        <td className="sticky left-[190px] z-10 border-r border-line2 bg-card">
                          <SelectInput
                            aria-label={`Activity for row ${row.id}`}
                            value={row.code ?? ""}
                            onChange={(e) =>
                              updateRow(row.id, { code: e.target.value ? Number(e.target.value) : null })
                            }
                            className="w-full min-w-0 border-0 bg-transparent px-1 py-1 font-mono text-[0.62rem] uppercase text-mut"
                          >
                            <option value="">No activity</option>
                            {options.map((c) => (
                              <option key={c.code} value={c.code}>
                                {group.short} {c.d}
                              </option>
                            ))}
                          </SelectInput>
                        </td>
                        {row.cells.map((on, i) => (
                          <td key={i} className="border-l border-line/40 px-0 py-0 text-center">
                            <button
                              type="button"
                              aria-label={`${on ? "Clear" : "Mark"} ${clock(derived.slotTimes[i])} for ${row.code != null ? `${group.short} ${CODE[row.code].d}` : "row"}`}
                              aria-pressed={on}
                              onClick={() => toggleCell(row.id, i)}
                              title={`${clock(derived.slotTimes[i])} · ${row.code != null ? `${group.short} ${CODE[row.code].d}` : "no activity"}`}
                              className="flex h-6 w-full items-center justify-center font-mono text-[0.5rem] font-bold leading-none transition-colors"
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
                          <td className="sticky left-0 z-10 border-r border-line2 bg-card">
                            <span className="block truncate font-mono text-[0.62rem] uppercase text-mut">Source</span>
                          </td>
                          <td className="sticky left-[190px] z-10 border-r border-line2 bg-card">
                            <TextInput
                              aria-label={`Source name for row ${row.id}`}
                              value={row.name}
                              onChange={(e) => updateSourceRow(row.id, { name: e.target.value })}
                              className="w-full min-w-0 border-0 bg-transparent px-1 py-1 font-sans text-[0.68rem] font-semibold normal-case tracking-normal text-ink"
                            />
                          </td>
                          {row.cells.map((on, i) => (
                            <td key={i} className="border-l border-line/40 px-0 py-0 text-center">
                              <button
                                type="button"
                                aria-label={`${on ? "Clear" : "Mark"} ${clock(derived.slotTimes[i])} for source ${row.name}`}
                                aria-pressed={on}
                                onClick={() => toggleSourceCell(row.id, i)}
                                title={`${clock(derived.slotTimes[i])} · ${row.name}`}
                                className="flex h-6 w-full items-center justify-center font-mono text-[0.5rem] font-bold leading-none text-mut"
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
                Click a cell to mark or clear a 15-minute slot.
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
                <Radio className="size-3.5 text-mut" /> Machine {machine.id} · {longDate(rec.date)} · {shift === "day" ? "Day" : "Night"} shift
              </span>
              <span className="ml-auto">Each cell = 15 minutes · total {fmt(rows.reduce((a, r) => a + r.cells.filter(Boolean).length * 0.25, 0), 2)} hrs logged</span>
            </div>
          </Panel>
        </div>
      )}
    </div>
  );
}
