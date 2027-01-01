"use client";

import { Fragment, useMemo, useState } from "react";
import { DUMP_LOCATIONS, fmt, longDate, type MType } from "../data/ffp";
import type { Machine } from "../data/machines";
import {
  Btn,
  Chip,
  Kpi,
  Panel,
  SelectInput,
  TextInput,
  inputCls,
} from "./ui";
import {
  useStoreActions,
  useStoreSelector,
  type ProductionEntry,
  type ProductionReportDetails,
  type ShiftKey,
  type State,
  type ProductionMovement,
} from "../lib/store";
import {
  buildProductionReportModel,
  defaultLoadingUnitId,
  firstSourceSlot,
  loadingUnitSource,
  machinesById,
  MOVEMENT_LABELS,
  PRODUCTION_SHIFTS,
  reportClockLabel,
  reportLogKey,
  type EquipmentTimeSummary,
  type MovementBreakdown,
} from "../lib/production-report";
import { Download, FileText, Printer, RotateCcw, Trash2 } from "lucide-react";
import { exportProductionPDF, exportProductionXLSX } from "../lib/production-exports";

const EMPTY_DETAILS: ProductionReportDetails = Object.freeze({});

const selectProductionReportState = (state: State) => ({
  archivedMachines: state.archivedMachines,
  dayStart: state.dayStart,
  machines: state.machines,
  productionReportDetails: state.productionReportDetails,
  productionReportMachines: state.productionReportMachines,
  reports: state.reports,
  shifts: state.shifts,
});

const TYPE_ORDER: MType[] = ["Excavator", "Haul truck", "Dozer", "Grader", "Drill", "Aux", "Other"];
const TYPE_TONE: Record<string, string> = {
  Excavator: "#d4ff24",
  "Haul truck": "#5b93f5",
  Dozer: "#ffc000",
  Grader: "#8db4e2",
  Drill: "#b1a0c7",
  Aux: "#92d050",
  Other: "#a0a89a",
};
const MOVEMENTS: ProductionMovement[] = ["expit", "rehandle", "inpit"];

type EntryRow = {
  machine: Machine;
  shift: ShiftKey;
  entry: ProductionEntry | null;
};

function newId() {
  return typeof crypto !== "undefined" && "randomUUID" in crypto
    ? `production-${crypto.randomUUID()}`
    : `production-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function numberValue(raw: string) {
  if (raw.trim() === "") return undefined;
  const value = Number(raw);
  return Number.isFinite(value) && value >= 0 ? value : undefined;
}

function loadCountValue(raw: string) {
  const value = numberValue(raw);
  return value === undefined || Number.isInteger(value) ? value : undefined;
}

function shiftLabel(shift: ShiftKey) {
  return shift === "day" ? "Day" : "Night";
}

function percent(value: number | null) {
  return value == null ? "—" : `${Math.round(value * 100)}%`;
}

function movementLabel(movement: ProductionEntry["movement"]) {
  return MOVEMENT_LABELS[movement ?? "expit"];
}

function PrintValue({ children }: { children: string }) {
  return <span className="hidden print:inline">{children || "—"}</span>;
}

function emptyMovementBreakdown(): MovementBreakdown {
  return {
    expit: { loads: 0, tonnes: 0 },
    rehandle: { loads: 0, tonnes: 0 },
    inpit: { loads: 0, tonnes: 0 },
  };
}

function addMovementBreakdown(target: MovementBreakdown, source: MovementBreakdown) {
  for (const movement of MOVEMENTS) {
    target[movement].loads += source[movement].loads;
    target[movement].tonnes += source[movement].tonnes;
  }
  return target;
}

function aggregateTime(summaries: EquipmentTimeSummary[]): EquipmentTimeSummary {
  const total = summaries.reduce((out, time) => ({
    ready: out.ready + time.ready,
    delays: out.delays + time.delays,
    standby: out.standby + time.standby,
    planned: out.planned + time.planned,
    breakdown: out.breakdown + time.breakdown,
    other: out.other + time.other,
    total: out.total + time.total,
  }), { ready: 0, delays: 0, standby: 0, planned: 0, breakdown: 0, other: 0, total: 0 });
  const available = total.ready + total.delays + total.standby;
  return {
    ...total,
    operating: total.ready,
    availability: total.total > 0 ? available / total.total : null,
    uoa: total.total > 0 ? (available > 0 ? total.ready / available : 0) : null,
  };
}

function TimeCells({ time }: { time: EquipmentTimeSummary }) {
  return (
    <>
      <td className="text-right">{fmt(time.ready, 2)}</td>
      <td className="text-right">{fmt(time.delays, 2)}</td>
      <td className="text-right">{fmt(time.standby, 2)}</td>
      <td className="text-right">{fmt(time.planned, 2)}</td>
      <td className="text-right">{fmt(time.breakdown, 2)}</td>
      <td className="text-right">{fmt(time.other, 2)}</td>
      <td className="text-right font-bold">{fmt(time.total, 2)}</td>
      <td className="text-right">{percent(time.availability)}</td>
      <td className="text-right">{percent(time.uoa)}</td>
    </>
  );
}

function TimeCategoryHead() {
  return (
    <>
      <th scope="col">Ready</th>
      <th scope="col">Delays</th>
      <th scope="col">Standby</th>
      <th scope="col">PL</th>
      <th scope="col">BL</th>
      <th scope="col">BLO</th>
      <th scope="col">Total</th>
      <th scope="col">Avail.</th>
      <th scope="col">UoA</th>
    </>
  );
}

export default function ProductionSummary({ date }: { date: string }) {
  const state = useStoreSelector(selectProductionReportState);
  const { set, say } = useStoreActions();
  const [showEquipmentPicker, setShowEquipmentPicker] = useState(false);
  const [exporting, setExporting] = useState(false);
  const byId = useMemo(
    () => machinesById({ machines: state.machines, archivedMachines: state.archivedMachines }),
    [state.archivedMachines, state.machines]
  );

  const availableMachines = useMemo(() => {
    const ids = new Set(state.machines.map((machine) => machine.id));
    for (const shift of PRODUCTION_SHIFTS) {
      const shiftKey = `${date}|${shift}`;
      for (const id of Object.keys(state.shifts[shiftKey]?.units ?? {})) {
        if (byId.has(id)) ids.add(id);
      }
      const prefix = `${shiftKey}|`;
      for (const key of Object.keys(state.reports ?? {})) {
        if (!key.startsWith(prefix)) continue;
        const id = key.slice(prefix.length);
        if (byId.has(id)) ids.add(id);
      }
    }
    return [...ids]
      .map((id) => byId.get(id))
      .filter((machine): machine is Machine => Boolean(machine))
      .sort((a, b) => {
        const rank = (type: MType) => TYPE_ORDER.indexOf(type);
        return rank(a.type) - rank(b.type) || a.id.localeCompare(b.id, undefined, { numeric: true });
      });
  }, [date, state, byId]);

  const loadingUnits = useMemo(
    () => [...state.archivedMachines, ...state.machines]
      .filter((machine) => machine.type === "Excavator")
      .sort((a, b) => a.id.localeCompare(b.id, undefined, { numeric: true })),
    [state.archivedMachines, state.machines]
  );
  const defaultEquipmentIds = useMemo(
    () => availableMachines.filter((machine) => machine.id.toUpperCase() !== "HE018").map((machine) => machine.id),
    [availableMachines]
  );
  const savedEquipmentIds = state.productionReportMachines?.[date];
  const availableIds = useMemo(() => new Set(availableMachines.map((machine) => machine.id)), [availableMachines]);
  const selectedMachineIds = useMemo(
    () => [...new Set((savedEquipmentIds ?? defaultEquipmentIds).filter((id) => availableIds.has(id)))],
    [savedEquipmentIds, defaultEquipmentIds, availableIds]
  );
  const selectedIds = useMemo(() => new Set(selectedMachineIds), [selectedMachineIds]);
  const details = state.productionReportDetails?.[date] ?? EMPTY_DETAILS;
  const model = useMemo(
    () => buildProductionReportModel(state, date, selectedMachineIds, details),
    [date, selectedMachineIds, details, state]
  );

  const equipmentRows = useMemo<EntryRow[]>(() => {
    const rows: EntryRow[] = [];
    for (const machine of availableMachines.filter((item) => selectedIds.has(item.id))) {
      for (const shift of PRODUCTION_SHIFTS) {
        const entries = state.reports?.[reportLogKey(date, shift, machine.id)]?.productionEntries ?? [];
        if (entries.length) entries.forEach((entry) => rows.push({ machine, shift, entry }));
        else rows.push({ machine, shift, entry: null });
      }
    }
    return rows;
  }, [availableMachines, date, selectedIds, state]);

  const haulingTotals = useMemo(() => {
    const movements = model.haulingFleet.reduce(
      (sum, row) => addMovementBreakdown(sum, row.movement),
      emptyMovementBreakdown()
    );
    const time = aggregateTime(model.haulingFleet.map((row) => row.time));
    return {
      movements,
      time,
      loads: MOVEMENTS.reduce((sum, movement) => sum + movements[movement].loads, 0),
      tonnes: MOVEMENTS.reduce((sum, movement) => sum + movements[movement].tonnes, 0),
    };
  }, [model.haulingFleet]);
  const excavatorTotals = useMemo(() => ({
    time: aggregateTime(model.excavators.map((row) => row.time)),
    tonnes: model.excavators.reduce((sum, row) => sum + row.tonnes, 0),
    loads: model.excavators.reduce((sum, row) => sum + row.loads, 0),
    hours: model.excavators.reduce((sum, row) => sum + row.operatingHours, 0),
  }), [model.excavators]);
  const auxiliaryTotals = useMemo(
    () => aggregateTime(model.auxiliary.map((row) => row.time)),
    [model.auxiliary]
  );
  const dumpListId = "production-summary-destinations";

  const saveEquipmentSelection = (nextIds: string[]) => {
    set((draft) => {
      draft.productionReportMachines ??= {};
      draft.productionReportMachines[date] = [...new Set(nextIds)];
    });
  };

  const updateDetail = (field: keyof ProductionReportDetails, value: string) => {
    set((draft) => {
      draft.productionReportDetails ??= {};
      draft.productionReportDetails[date] ??= {};
      draft.productionReportDetails[date][field] = value;
    });
  };

  const addProductionEntry = (machineId: string, shift: ShiftKey) => {
    if (!loadingUnits.length) {
      say("Add an excavator to the fleet before recording production.");
      return;
    }
    const loadingUnitId = defaultLoadingUnitId(state, date, shift, machineId);
    const entry: ProductionEntry = {
      id: newId(),
      loadingUnitId,
      loadingSlot: loadingUnitId ? firstSourceSlot(state, date, shift, loadingUnitId) : 0,
      movement: "expit",
      dumpLocation: "",
    };
    const key = reportLogKey(date, shift, machineId);
    set((draft) => {
      draft.reports ??= {};
      const log = draft.reports[key] ??= {};
      log.productionEntries ??= [];
      log.productionEntries.push(entry);
    });
    say(`Production row added for ${machineId} (${shiftLabel(shift)} shift).`);
  };

  const updateProductionEntry = (machineId: string, shift: ShiftKey, entryId: string, patch: Partial<ProductionEntry>) => {
    const key = reportLogKey(date, shift, machineId);
    set((draft) => {
      const entry = draft.reports?.[key]?.productionEntries?.find((item) => item.id === entryId);
      if (entry) Object.assign(entry, patch);
    });
  };

  const removeProductionEntry = (machineId: string, shift: ShiftKey, entryId: string) => {
    const key = reportLogKey(date, shift, machineId);
    set((draft) => {
      const log = draft.reports?.[key];
      if (log?.productionEntries) {
        log.productionEntries = log.productionEntries.filter((entry) => entry.id !== entryId);
      }
    });
    say(`Production row removed from ${machineId} (${shiftLabel(shift)} shift).`);
  };

  const updateLoadingUnit = (row: EntryRow, entry: ProductionEntry, loadingUnitId: string) => {
    updateProductionEntry(row.machine.id, row.shift, entry.id, {
      loadingUnitId,
      loadingSlot: loadingUnitId ? firstSourceSlot(state, date, row.shift, loadingUnitId) : 0,
    });
  };

  const updateAuxiliaryField = (machineId: string, shift: ShiftKey, field: "productionLocation" | "productionTask", value: string) => {
    const key = reportLogKey(date, shift, machineId);
    set((draft) => {
      draft.reports ??= {};
      const log = draft.reports[key] ??= {};
      log[field] = value;
    });
  };

  const downloadXlsx = async () => {
    setExporting(true);
    try {
      await exportProductionXLSX(model);
      say(`Production summary exported for ${date}.`);
    } catch {
      say("The production summary Excel export could not be created.");
    } finally {
      setExporting(false);
    }
  };

  const downloadPdf = () => {
    if (!exportProductionPDF(model)) say("Allow pop-ups to export the production report as PDF.");
  };

  const dateText = longDate(date);

  return (
    <div className="production-report space-y-4">
      <header className="rounded-xl border border-line bg-card p-4 shadow-sm sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <p className="font-mono text-[0.62rem] font-bold uppercase tracking-[0.18em] text-mut">Fleet Management System · Operations</p>
            <h1 className="mt-2 font-display text-2xl font-extrabold tracking-tight text-ink sm:text-3xl">Production Summary Report</h1>
            <div className="mt-2 flex flex-wrap gap-2">
              <Chip tone="hi">{dateText}</Chip>
              <Chip>Day + Night shifts</Chip>
              <Chip>{selectedMachineIds.length} equipment included</Chip>
            </div>
          </div>
          <div className="no-print flex flex-wrap gap-2">
            <Btn onClick={() => window.print()} title="Print this report or save it as PDF">
              <Printer aria-hidden className="size-3.5" /> Print
            </Btn>
            <Btn onClick={downloadPdf} title="Opens a print-ready landscape report; choose Save as PDF">
              <FileText aria-hidden className="size-3.5" /> Export PDF
            </Btn>
            <Btn variant="hi" onClick={downloadXlsx} disabled={exporting}>
              <Download aria-hidden className="size-3.5" /> {exporting ? "Preparing…" : "Export XLSX"}
            </Btn>
          </div>
        </div>
        <div className="mt-5 grid grid-cols-2 gap-3 md:grid-cols-4">
          <Kpi label="Total tonnes" value={`${fmt(model.totalTonnes, 2)} t`} sub="Selected equipment · both shifts" accent="var(--orange)" />
          <Kpi label="Load count" value={fmt(model.totalLoads)} sub="Production entries" accent="var(--hi)" />
          <Kpi label="Tonnes / loader hour" value={model.tonnesPerOperatingHour == null ? "—" : fmt(model.tonnesPerOperatingHour, 2)} sub="Tonnes ÷ linked excavator ready hours" accent="var(--up)" />
          <Kpi label="Equipment" value={String(selectedMachineIds.length)} sub="Included in this report" accent="var(--dl)" />
        </div>
      </header>

      <Panel
        title="Report scope"
        className="no-print"
        right={
          <div className="flex flex-wrap items-center justify-end gap-2">
            <Chip tone="hi">{selectedMachineIds.length} / {availableMachines.length} selected</Chip>
            <Btn type="button" onClick={() => setShowEquipmentPicker((show) => !show)} className="px-3 py-2 text-xs">
              {showEquipmentPicker ? "Hide selection" : "Select equipment"}
            </Btn>
          </div>
        }
      >
        <p className="mb-3 text-xs leading-relaxed text-mut">
          Choose which equipment appears in the report. If a selected production entry references a loading unit, that excavator is also listed for attribution.
          Selection is saved for this report date.
        </p>
        <div className="mb-3 flex flex-wrap gap-2">
          <Btn type="button" onClick={() => saveEquipmentSelection(availableMachines.map((machine) => machine.id))} className="px-3 py-2 text-xs">Select all</Btn>
          <Btn type="button" onClick={() => saveEquipmentSelection([])} className="px-3 py-2 text-xs">Clear</Btn>
          <Btn type="button" onClick={() => saveEquipmentSelection(defaultEquipmentIds)} className="px-3 py-2 text-xs">
            <RotateCcw aria-hidden className="size-3.5" /> Restore defaults
          </Btn>
        </div>
        {showEquipmentPicker && (
          <div className="grid gap-4 border-t border-line pt-4 sm:grid-cols-2 xl:grid-cols-3">
            {TYPE_ORDER.map((type) => {
              const group = availableMachines.filter((machine) => machine.type === type);
              if (!group.length) return null;
              return (
                <fieldset key={type} className="min-w-0">
                  <legend className="mb-2 flex items-center gap-2 font-mono text-[0.65rem] font-bold uppercase tracking-wider text-ink">
                    <i className="size-2 rounded-full" style={{ background: TYPE_TONE[type] }} /> {type}
                  </legend>
                  <div className="flex flex-wrap gap-2">
                    {group.map((machine) => {
                      const checked = selectedIds.has(machine.id);
                      return (
                        <label key={machine.id} className={`inline-flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 font-mono text-xs transition-colors ${checked ? "border-hi/50 bg-hi/10 text-ink" : "border-line bg-tint text-mut"}`}>
                          <input
                            type="checkbox"
                            aria-label={`Include ${machine.id} in production summary`}
                            checked={checked}
                            onChange={() => saveEquipmentSelection(checked
                              ? selectedMachineIds.filter((id) => id !== machine.id)
                              : [...selectedMachineIds, machine.id])}
                            className="accent-orange"
                          />
                          {machine.id}
                        </label>
                      );
                    })}
                  </div>
                </fieldset>
              );
            })}
          </div>
        )}
      </Panel>

      <Panel title="Production entry ledger" className="no-print" right={<Chip>{model.productionLines.length} recorded {model.productionLines.length === 1 ? "entry" : "entries"}</Chip>}>
        <p className="mb-3 max-w-5xl text-xs leading-relaxed text-mut">
          Record each movement once, normally in the haul truck&apos;s equipment log. Its linked loading unit receives the same tonnes for excavator productivity; those tonnes are attributed, not added a second time to the report total.
        </p>
        {!loadingUnits.length && <p role="status" className="mb-3 rounded-lg border border-dl/30 bg-dl/5 px-3 py-2 text-xs text-dl">Add an excavator to the fleet before recording production entries.</p>}
        <div className="overflow-x-auto rounded-lg border border-line">
          <table className="w-full min-w-[1420px] border-collapse text-left text-xs">
            <thead>
              <tr className="bg-tint font-mono text-[0.6rem] uppercase tracking-wider text-mut">
                <th scope="col" className="sticky left-0 z-10 bg-tint px-2 py-2">Equipment</th>
                <th scope="col" className="px-2 py-2">Shift</th>
                <th scope="col" className="px-2 py-2">Load time</th>
                <th scope="col" className="px-2 py-2">Loading unit</th>
                <th scope="col" className="px-2 py-2">Inherited source</th>
                <th scope="col" className="px-2 py-2">Dump / destination</th>
                <th scope="col" className="px-2 py-2">Movement</th>
                <th scope="col" className="px-2 py-2 text-right">Loads</th>
                <th scope="col" className="px-2 py-2 text-right">Tonnes</th>
                <th scope="col" className="w-10 px-2 py-2"><span className="sr-only">Actions</span></th>
              </tr>
            </thead>
            <tbody>
              {equipmentRows.map((row) => {
                const entry = row.entry;
                const loadingUnitId = entry?.loadingUnitId || (row.machine.type === "Excavator" ? row.machine.id : "");
                const loadingSlot = entry?.loadingSlot ?? (loadingUnitId ? firstSourceSlot(state, date, row.shift, loadingUnitId) : 0);
                const source = loadingUnitSource(state, date, row.shift, loadingUnitId, loadingSlot);
                const rowKey = `${row.machine.id}|${row.shift}|${entry?.id ?? "empty"}`;
                return (
                  <tr key={rowKey} className="border-t border-line align-top first:border-t-0">
                    <td className="sticky left-0 z-[1] min-w-44 border-r border-line bg-card px-2 py-2">
                      <b className="font-mono text-xs text-ink">{row.machine.id}</b>
                      <span className="mt-0.5 block max-w-48 truncate text-[0.65rem] text-mut">{row.machine.make} {row.machine.model}</span>
                    </td>
                    <td className="min-w-20 px-2 py-2 font-mono">{shiftLabel(row.shift)}</td>
                    {entry ? (
                      <>
                        <td className="min-w-32 px-2 py-2">
                          <SelectInput
                            aria-label={`Load time for ${row.machine.id} ${shiftLabel(row.shift)} production entry`}
                            value={String(loadingSlot)}
                            onChange={(event) => updateProductionEntry(row.machine.id, row.shift, entry.id, { loadingSlot: Number(event.target.value) })}
                            className="min-w-32 px-2 py-2 text-xs"
                          >
                            {Array.from({ length: 48 }, (_, slot) => (
                              <option key={slot} value={slot}>{reportClockLabel(date, row.shift, state.dayStart, slot)}</option>
                            ))}
                          </SelectInput>
                        </td>
                        <td className="min-w-40 px-2 py-2">
                          <SelectInput
                            aria-label={`Loading unit for ${row.machine.id} production row`}
                            value={loadingUnitId}
                            disabled={!loadingUnits.length}
                            onChange={(event) => updateLoadingUnit(row, entry, event.target.value)}
                            className="min-w-40 px-2 py-2 text-xs"
                          >
                            <option value="" disabled>Choose loading unit</option>
                            {loadingUnits.map((machine) => <option key={machine.id} value={machine.id}>{machine.id} · {machine.make} {machine.model}</option>)}
                          </SelectInput>
                        </td>
                        <td className="min-w-40 px-2 py-2 font-mono text-[0.65rem]">
                          {source || <span className="italic text-mut">Not recorded</span>}
                        </td>
                        <td className="min-w-44 px-2 py-2">
                          <TextInput
                            aria-label={`Dump location for ${row.machine.id} ${shiftLabel(row.shift)} production entry`}
                            list={dumpListId}
                            value={entry.dumpLocation ?? ""}
                            onChange={(event) => updateProductionEntry(row.machine.id, row.shift, entry.id, { dumpLocation: event.target.value })}
                            placeholder="Select or type destination"
                            className="min-w-44 px-3 py-2 text-xs"
                          />
                        </td>
                        <td className="min-w-32 px-2 py-2">
                          <SelectInput
                            aria-label={`Movement type for ${row.machine.id} ${shiftLabel(row.shift)} production entry`}
                            value={entry.movement ?? "expit"}
                            onChange={(event) => updateProductionEntry(row.machine.id, row.shift, entry.id, { movement: event.target.value as ProductionMovement })}
                            className="min-w-32 px-2 py-2 text-xs"
                          >
                            {MOVEMENTS.map((movement) => <option key={movement} value={movement}>{MOVEMENT_LABELS[movement]}</option>)}
                          </SelectInput>
                        </td>
                        <td className="w-24 px-2 py-2">
                          <TextInput
                            type="number"
                            min={0}
                            step="1"
                            inputMode="numeric"
                            aria-label={`Load count for ${row.machine.id} production entry`}
                            value={entry.loads ?? ""}
                            onChange={(event) => updateProductionEntry(row.machine.id, row.shift, entry.id, { loads: loadCountValue(event.target.value) })}
                            className="min-w-20 px-2 py-2 text-right font-mono text-xs tabular-nums"
                          />
                        </td>
                        <td className="w-28 px-2 py-2">
                          <TextInput
                            type="number"
                            min={0}
                            step="any"
                            inputMode="decimal"
                            aria-label={`Tonnes for ${row.machine.id} production entry`}
                            value={entry.tonnes ?? ""}
                            onChange={(event) => updateProductionEntry(row.machine.id, row.shift, entry.id, { tonnes: numberValue(event.target.value) })}
                            className="min-w-24 px-2 py-2 text-right font-mono text-xs tabular-nums"
                          />
                        </td>
                        <td className="px-2 py-2 text-right">
                          <button
                            type="button"
                            onClick={() => removeProductionEntry(row.machine.id, row.shift, entry.id)}
                            aria-label={`Remove ${row.machine.id} production entry`}
                            title="Remove production row"
                            className="rounded p-2 text-mut transition-colors hover:bg-dn/10 hover:text-dn"
                          >
                            <Trash2 aria-hidden className="size-4" />
                          </button>
                        </td>
                      </>
                    ) : (
                      <>
                        <td colSpan={7} className="px-3 py-2 text-xs italic text-mut">No production entered for this equipment and shift.</td>
                        <td className="px-2 py-2 text-right">
                          <Btn type="button" variant="ghost" onClick={() => addProductionEntry(row.machine.id, row.shift)} disabled={!loadingUnits.length} className="px-2 py-1 text-xs">
                            Add entry
                          </Btn>
                        </td>
                      </>
                    )}
                  </tr>
                );
              })}
              {!equipmentRows.length && (
                <tr><td colSpan={10} className="px-3 py-8 text-center text-sm text-mut">Select equipment to enter production.</td></tr>
              )}
            </tbody>
          </table>
          <datalist id={dumpListId}>{DUMP_LOCATIONS.map((location) => <option key={location} value={location} />)}</datalist>
        </div>
        <div className="mt-3 flex justify-end">
          <span className="font-mono text-[0.62rem] text-mut">Edit these entries here or in the matching Equipment log. Changes are saved with the date and shift.</span>
        </div>
      </Panel>

      <Panel title="Excavators" bodyClass="p-3 sm:p-4">
        <p className="mb-3 text-xs leading-relaxed text-mut">
          Tonnes and loads are attributed from selected production entries linked to each loading unit. Ready hours use the excavator&apos;s equipment log.
        </p>
        <div className="overflow-x-auto rounded-lg border border-line">
          <table className="w-full min-w-[1700px] border-collapse text-left text-[0.68rem]">
            <thead>
              <tr className="bg-tint font-mono text-[0.57rem] uppercase tracking-wider text-mut">
                <th scope="col" rowSpan={2} className="sticky left-0 z-10 bg-tint px-2 py-2">Equipment</th>
                <th scope="col" rowSpan={2} className="px-2 py-2">Asset description</th>
                <th scope="col" rowSpan={2} className="px-2 py-2">Shift</th>
                <th scope="col" rowSpan={2} className="px-2 py-2">Source</th>
                <th scope="col" rowSpan={2} className="px-2 py-2">Location</th>
                <th scope="col" rowSpan={2} className="px-2 py-2 text-right">Tonnes</th>
                <th scope="col" rowSpan={2} className="px-2 py-2 text-right">Tonnes / operating hour</th>
                <th scope="colgroup" colSpan={9} className="border-l border-line2 px-2 py-2 text-center">Time category</th>
              </tr>
              <tr className="bg-tint font-mono text-[0.55rem] uppercase tracking-wider text-mut"><TimeCategoryHead /></tr>
            </thead>
            <tbody>
              {model.excavators.map((row) => (
                <tr key={`${row.machine.id}|${row.shift}`} className="border-t border-line align-top">
                  <td className="sticky left-0 z-[1] min-w-24 border-r border-line bg-card px-2 py-2 font-mono font-bold">{row.machine.id}</td>
                  <td className="min-w-32 px-2 py-2">{row.machine.make} {row.machine.model}</td>
                  <td className="px-2 py-2 font-mono">{shiftLabel(row.shift)}</td>
                  <td className="min-w-36 px-2 py-2">{row.sources.join(" / ") || "—"}</td>
                  <td className="min-w-36 px-2 py-2">{row.location || "—"}</td>
                  <td className="px-2 py-2 text-right font-mono font-bold tabular-nums">{fmt(row.tonnes, 2)}</td>
                  <td className="px-2 py-2 text-right font-mono tabular-nums">{row.tonnesPerOperatingHour == null ? "—" : fmt(row.tonnesPerOperatingHour, 2)}</td>
                  <TimeCells time={row.time} />
                </tr>
              ))}
              {!!model.excavators.length && (
                <tr className="border-t-2 border-line2 bg-tint/60 font-mono font-bold tabular-nums">
                  <td colSpan={3} className="sticky left-0 z-[1] border-r border-line bg-tint px-2 py-2">TOTAL</td>
                  <td className="px-2 py-2" />
                  <td className="px-2 py-2" />
                  <td className="px-2 py-2 text-right">{fmt(excavatorTotals.tonnes, 2)}</td>
                  <td className="px-2 py-2 text-right">{excavatorTotals.hours > 0 ? fmt(excavatorTotals.tonnes / excavatorTotals.hours, 2) : "—"}</td>
                  <TimeCells time={excavatorTotals.time} />
                </tr>
              )}
              {!model.excavators.length && (
                <tr><td colSpan={16} className="px-3 py-8 text-center text-sm text-mut">No selected or referenced excavators.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </Panel>

      <Panel title="Hauling Fleet / Production" bodyClass="p-3 sm:p-4">
        <p className="mb-3 text-xs leading-relaxed text-mut">
          Production is grouped by movement type. Source is inherited from the linked excavator at the selected load time; destination is the editable dump location.
        </p>
        <div className="overflow-x-auto rounded-lg border border-line">
          <table className="w-full min-w-[2280px] border-collapse text-left text-[0.62rem]">
            <thead>
              <tr className="bg-tint font-mono text-[0.54rem] uppercase tracking-wider text-mut">
                <th scope="col" rowSpan={2} className="sticky left-0 z-10 bg-tint px-2 py-2">Equipment</th>
                <th scope="col" rowSpan={2} className="px-2 py-2">Asset description</th>
                <th scope="col" rowSpan={2} className="px-2 py-2">Shift</th>
                <th scope="col" rowSpan={2} className="px-2 py-2">Excavator</th>
                <th scope="colgroup" colSpan={2} className="border-l border-line2 px-2 py-2 text-center">Ex-pit</th>
                <th scope="colgroup" colSpan={2} className="border-l border-line2 px-2 py-2 text-center">Rehandle</th>
                <th scope="colgroup" colSpan={2} className="border-l border-line2 px-2 py-2 text-center">In-pit</th>
                <th scope="colgroup" colSpan={2} className="border-l border-line2 px-2 py-2 text-center">Total</th>
                <th scope="col" rowSpan={2} className="border-l border-line2 px-2 py-2">Source</th>
                <th scope="col" rowSpan={2} className="px-2 py-2">Destination</th>
                <th scope="colgroup" colSpan={9} className="border-l border-line2 px-2 py-2 text-center">Time category</th>
              </tr>
              <tr className="bg-tint font-mono text-[0.52rem] uppercase tracking-wider text-mut">
                <th scope="col" className="px-2 py-2">Load count</th><th scope="col" className="px-2 py-2">Tonnes</th>
                <th scope="col" className="px-2 py-2">Load count</th><th scope="col" className="px-2 py-2">Tonnes</th>
                <th scope="col" className="px-2 py-2">Load count</th><th scope="col" className="px-2 py-2">Tonnes</th>
                <th scope="col" className="px-2 py-2">Load count</th><th scope="col" className="px-2 py-2">Tonnes</th>
                <TimeCategoryHead />
              </tr>
            </thead>
            <tbody>
              {model.haulingFleet.map((row) => (
                <tr key={`${row.machine.id}|${row.shift}`} className="border-t border-line align-top">
                  <td className="sticky left-0 z-[1] min-w-24 border-r border-line bg-card px-2 py-2 font-mono font-bold">{row.machine.id}</td>
                  <td className="min-w-32 px-2 py-2">{row.machine.make} {row.machine.model}</td>
                  <td className="px-2 py-2 font-mono">{shiftLabel(row.shift)}</td>
                  <td className="min-w-24 px-2 py-2 font-mono">{row.loadingUnitIds.join(" / ") || "—"}</td>
                  {MOVEMENTS.map((movement) => (
                    <Fragment key={movement}>
                      <td className="px-2 py-2 text-right font-mono tabular-nums">{fmt(row.movement[movement].loads)}</td>
                      <td className="px-2 py-2 text-right font-mono tabular-nums">{fmt(row.movement[movement].tonnes, 2)}</td>
                    </Fragment>
                  ))}
                  <td className="border-l border-line2 px-2 py-2 text-right font-mono font-bold tabular-nums">{fmt(row.totalLoads)}</td>
                  <td className="px-2 py-2 text-right font-mono font-bold tabular-nums">{fmt(row.totalTonnes, 2)}</td>
                  <td className="min-w-36 border-l border-line2 px-2 py-2">{row.sources.join(" / ") || "—"}</td>
                  <td className="min-w-36 px-2 py-2">{row.destinations.join(" / ") || "—"}</td>
                  <TimeCells time={row.time} />
                </tr>
              ))}
              {!!model.haulingFleet.length && (
                <tr className="border-t-2 border-line2 bg-tint/60 font-mono font-bold tabular-nums">
                  <td colSpan={4} className="sticky left-0 z-[1] border-r border-line bg-tint px-2 py-2">TOTAL</td>
                  {MOVEMENTS.map((movement) => (
                    <Fragment key={movement}>
                      <td className="px-2 py-2 text-right">{fmt(haulingTotals.movements[movement].loads)}</td>
                      <td className="px-2 py-2 text-right">{fmt(haulingTotals.movements[movement].tonnes, 2)}</td>
                    </Fragment>
                  ))}
                  <td className="border-l border-line2 px-2 py-2 text-right">{fmt(haulingTotals.loads)}</td>
                  <td className="px-2 py-2 text-right">{fmt(haulingTotals.tonnes, 2)}</td>
                  <td className="border-l border-line2 px-2 py-2" />
                  <td className="px-2 py-2" />
                  <TimeCells time={haulingTotals.time} />
                </tr>
              )}
              {!model.haulingFleet.length && (
                <tr><td colSpan={23} className="px-3 py-8 text-center text-sm text-mut">No haul trucks are selected.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </Panel>

      <Panel title="Auxiliary" bodyClass="p-3 sm:p-4">
        <p className="mb-3 text-xs leading-relaxed text-mut">Location and task can be edited here for each auxiliary unit and shift. Time categories come from its Equipment log.</p>
        <div className="overflow-x-auto rounded-lg border border-line">
          <table className="w-full min-w-[1540px] border-collapse text-left text-[0.68rem]">
            <thead>
              <tr className="bg-tint font-mono text-[0.56rem] uppercase tracking-wider text-mut">
                <th scope="col" className="sticky left-0 z-10 bg-tint px-2 py-2">Equipment</th>
                <th scope="col" className="px-2 py-2">Asset description</th>
                <th scope="col" className="px-2 py-2">Shift</th>
                <th scope="col" className="px-2 py-2">Location</th>
                <th scope="col" className="px-2 py-2">Task</th>
                <th scope="colgroup" colSpan={9} className="border-l border-line2 px-2 py-2 text-center">Time category</th>
              </tr>
              <tr className="bg-tint font-mono text-[0.55rem] uppercase tracking-wider text-mut"><th /><th /><th /><th /><th /><TimeCategoryHead /></tr>
            </thead>
            <tbody>
              {model.auxiliary.map((row) => {
                const log = state.reports?.[reportLogKey(date, row.shift, row.machine.id)];
                const location = log?.productionLocation ?? row.location;
                const task = log?.productionTask ?? row.task;
                return (
                  <tr key={`${row.machine.id}|${row.shift}`} className="border-t border-line align-top">
                    <td className="sticky left-0 z-[1] min-w-24 border-r border-line bg-card px-2 py-2 font-mono font-bold">{row.machine.id}</td>
                    <td className="min-w-32 px-2 py-2">{row.machine.make} {row.machine.model}</td>
                    <td className="px-2 py-2 font-mono">{shiftLabel(row.shift)}</td>
                    <td className="min-w-44 px-2 py-2">
                      <div className="no-print"><TextInput aria-label={`${row.machine.id} ${shiftLabel(row.shift)} location`} value={location} onChange={(event) => updateAuxiliaryField(row.machine.id, row.shift, "productionLocation", event.target.value)} className="min-w-40 px-2 py-2 text-xs" placeholder="Location" /></div>
                      <PrintValue>{location}</PrintValue>
                    </td>
                    <td className="min-w-48 px-2 py-2">
                      <div className="no-print"><TextInput aria-label={`${row.machine.id} ${shiftLabel(row.shift)} task`} value={task} onChange={(event) => updateAuxiliaryField(row.machine.id, row.shift, "productionTask", event.target.value)} className="min-w-44 px-2 py-2 text-xs" placeholder="Task / activity" /></div>
                      <PrintValue>{task}</PrintValue>
                    </td>
                    <TimeCells time={row.time} />
                  </tr>
                );
              })}
              {!!model.auxiliary.length && (
                <tr className="border-t-2 border-line2 bg-tint/60 font-mono font-bold tabular-nums">
                  <td colSpan={5} className="sticky left-0 z-[1] border-r border-line bg-tint px-2 py-2">TOTAL</td>
                  <TimeCells time={auxiliaryTotals} />
                </tr>
              )}
              {!model.auxiliary.length && (
                <tr><td colSpan={14} className="px-3 py-8 text-center text-sm text-mut">No selected auxiliary equipment.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </Panel>

      <Panel title="Main Variance">
        <div className="grid gap-4 lg:grid-cols-2">
          {PRODUCTION_SHIFTS.map((shift) => {
            const varianceKey = shift === "day" ? "dayVariance" : "nightVariance";
            const activityKey = shift === "day" ? "dayActivities" : "nightActivities";
            return (
              <section key={shift} className="min-w-0 rounded-lg border border-line bg-tint/30 p-3">
                <h3 className="mb-3 font-mono text-xs font-bold uppercase tracking-wider text-ink">{shiftLabel(shift)} shift</h3>
                <label className="mb-3 block text-xs font-semibold text-mut">
                  Main variance / notes
                  <textarea
                    aria-label={`${shiftLabel(shift)} shift main variance`}
                    value={details[varianceKey] ?? ""}
                    onChange={(event) => updateDetail(varianceKey, event.target.value)}
                    placeholder="Breakdowns, production constraints, or other variance notes…"
                    className={`${inputCls} no-print mt-1.5 min-h-24 resize-y text-sm`}
                  />
                  <span className="hidden print:block min-h-12 whitespace-pre-wrap rounded border border-line px-2 py-2 font-normal text-ink">{details[varianceKey] || "—"}</span>
                </label>
                <label className="block text-xs font-semibold text-mut">
                  Activity
                  <textarea
                    aria-label={`${shiftLabel(shift)} shift activity`}
                    value={details[activityKey] ?? ""}
                    onChange={(event) => updateDetail(activityKey, event.target.value)}
                    placeholder="Key activities and working locations…"
                    className={`${inputCls} no-print mt-1.5 min-h-24 resize-y text-sm`}
                  />
                  <span className="hidden print:block min-h-12 whitespace-pre-wrap rounded border border-line px-2 py-2 font-normal text-ink">{details[activityKey] || "—"}</span>
                </label>
              </section>
            );
          })}
        </div>

        <div className="mt-5 border-t border-line pt-4">
          <h3 className="mb-3 font-mono text-xs font-bold uppercase tracking-wider text-ink">Production by movement</h3>
          <div className="overflow-x-auto rounded-lg border border-line">
            <table className="w-full min-w-[980px] border-collapse text-left text-xs">
              <thead>
                <tr className="bg-tint font-mono text-[0.57rem] uppercase tracking-wider text-mut">
                  <th scope="col" className="px-2 py-2">Shift</th>
                  <th scope="col" className="px-2 py-2">Equipment</th>
                  <th scope="col" className="px-2 py-2">Loading unit</th>
                  <th scope="col" className="px-2 py-2">Source</th>
                  <th scope="col" className="px-2 py-2">Destination</th>
                  <th scope="col" className="px-2 py-2">Movement</th>
                  <th scope="col" className="px-2 py-2 text-right">Load count</th>
                  <th scope="col" className="px-2 py-2 text-right">Tonnes</th>
                </tr>
              </thead>
              <tbody>
                {model.mainVarianceProduction.map((row, index) => (
                  <tr key={`${row.equipmentId}|${row.shift}|${row.movement}|${row.loadingUnitId}|${row.sourceLocation}|${row.dumpLocation}|${index}`} className="border-t border-line">
                    <td className="px-2 py-2 font-mono">{shiftLabel(row.shift)}</td>
                    <td className="px-2 py-2 font-mono">{row.equipmentId}</td>
                    <td className="px-2 py-2 font-mono">{row.loadingUnitId || "—"}</td>
                    <td className="px-2 py-2">{row.sourceLocation || "—"}</td>
                    <td className="px-2 py-2">{row.dumpLocation || "—"}</td>
                    <td className="px-2 py-2">{MOVEMENT_LABELS[row.movement]}</td>
                    <td className="px-2 py-2 text-right font-mono">{fmt(row.loads)}</td>
                    <td className="px-2 py-2 text-right font-mono">{fmt(row.tonnes, 2)}</td>
                  </tr>
                ))}
                {!!model.mainVarianceProduction.length && (
                  <tr className="border-t-2 border-line2 bg-tint/60 font-mono font-bold">
                    <td colSpan={6} className="px-2 py-2">TOTAL</td>
                    <td className="px-2 py-2 text-right">{fmt(model.totalLoads)}</td>
                    <td className="px-2 py-2 text-right">{fmt(model.totalTonnes, 2)}</td>
                  </tr>
                )}
                {!model.mainVarianceProduction.length && (
                  <tr><td colSpan={8} className="px-3 py-6 text-center text-sm text-mut">No production entries recorded for the selected equipment.</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </div>

        <div className="mt-5 grid gap-4 border-t border-line pt-4 sm:grid-cols-2">
          <label className="text-xs font-semibold text-mut">
            Capital Mining Representative
            <TextInput aria-label="Capital Mining representative" value={details.capitalRepresentative ?? ""} onChange={(event) => updateDetail("capitalRepresentative", event.target.value)} placeholder="Name / signature" className="no-print mt-1.5" />
            <span className="hidden print:block min-h-8 border-b border-line py-2 font-normal text-ink">{details.capitalRepresentative || " "}</span>
          </label>
          <label className="text-xs font-semibold text-mut">
            OTML Representative
            <TextInput aria-label="OTML representative" value={details.otmlRepresentative ?? ""} onChange={(event) => updateDetail("otmlRepresentative", event.target.value)} placeholder="Name / signature" className="no-print mt-1.5" />
            <span className="hidden print:block min-h-8 border-b border-line py-2 font-normal text-ink">{details.otmlRepresentative || " "}</span>
          </label>
        </div>
        <div className="no-print mt-4 border-t border-line pt-3 text-[0.65rem] text-mut">Notes and representative names are saved per report date.</div>
      </Panel>

      <footer className="hidden print:flex print:justify-between print:border-t print:border-line print:pt-2 print:text-[0.62rem] print:text-mut">
        <span>FMS · Production Summary Report · {date}</span>
        <span>Generated {new Date().toLocaleString()}</span>
      </footer>
    </div>
  );
}
