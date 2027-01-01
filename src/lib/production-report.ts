import { CODE, clock, type CatKey } from "../data/ffp";
import type { Machine } from "../data/machines";
import type {
  ProductionEntry,
  ProductionMovement,
  ProductionReportDetails,
  ShiftKey,
  State,
} from "./store";
import { shiftWin } from "./store";

const SLOT_MS = 15 * 60 * 1000;
const SLOT_COUNT = 48;
const MOVEMENT_ORDER: ProductionMovement[] = ["expit", "rehandle", "inpit"];

export type ProductionState = Pick<
  State,
  "machines" | "archivedMachines" | "reports" | "shifts" | "dayStart"
>;

export type EquipmentTimeSummary = {
  ready: number;
  delays: number;
  standby: number;
  planned: number;
  breakdown: number;
  other: number;
  total: number;
  operating: number;
  availability: number | null;
  uoa: number | null;
};

export type MovementAmount = { loads: number; tonnes: number };
export type MovementBreakdown = Record<ProductionMovement, MovementAmount>;

export type ProductionLine = {
  machine: Machine;
  shift: ShiftKey;
  entry: ProductionEntry;
  loadingUnit: Machine | undefined;
  loadTime: string;
  sourceLocation: string;
  time: EquipmentTimeSummary;
};

export type ExcavatorShiftSummary = {
  machine: Machine;
  shift: ShiftKey;
  sources: string[];
  location: string;
  loads: number;
  tonnes: number;
  operatingHours: number;
  tonnesPerOperatingHour: number | null;
  time: EquipmentTimeSummary;
};

export type HaulingFleetShiftSummary = {
  machine: Machine;
  shift: ShiftKey;
  loadingUnitIds: string[];
  sources: string[];
  destinations: string[];
  movement: MovementBreakdown;
  totalLoads: number;
  totalTonnes: number;
  time: EquipmentTimeSummary;
};

export type AuxiliaryShiftSummary = {
  machine: Machine;
  shift: ShiftKey;
  location: string;
  task: string;
  time: EquipmentTimeSummary;
};

export type MainVarianceProductionLine = {
  equipmentId: string;
  shift: ShiftKey;
  loadingUnitId: string;
  sourceLocation: string;
  dumpLocation: string;
  movement: ProductionMovement;
  loads: number;
  tonnes: number;
};

export type EquipmentShiftSummary = {
  machine: Machine;
  shift: ShiftKey;
  time: EquipmentTimeSummary;
};

export type ProductionReportModel = {
  date: string;
  selectedMachineIds: string[];
  productionLines: ProductionLine[];
  excavators: ExcavatorShiftSummary[];
  haulingFleet: HaulingFleetShiftSummary[];
  auxiliary: AuxiliaryShiftSummary[];
  mainVarianceProduction: MainVarianceProductionLine[];
  equipmentTimeSummaries: EquipmentShiftSummary[];
  totalTonnes: number;
  totalLoads: number;
  totalLoadingHours: number;
  tonnesPerOperatingHour: number | null;
  details: ProductionReportDetails;
};

export const PRODUCTION_SHIFTS: ShiftKey[] = ["day", "night"];
export const MOVEMENT_LABELS: Record<ProductionMovement, string> = {
  expit: "Ex-pit",
  rehandle: "Rehandle",
  inpit: "In-pit",
};

export function reportLogKey(date: string, shift: ShiftKey, machineId: string) {
  return `${date}|${shift}|${machineId}`;
}

export function machinesById(state: Pick<ProductionState, "machines" | "archivedMachines">) {
  return new Map([...state.archivedMachines, ...state.machines].map((machine) => [machine.id, machine]));
}

function unique(values: string[]) {
  return [...new Set(values.map((value) => value.trim()).filter(Boolean))];
}

function currentStamp(stamps: { t: number; n: string }[] | undefined, at: number) {
  let value = "";
  let latest = Number.NEGATIVE_INFINITY;
  for (const stamp of stamps ?? []) {
    if (stamp.t <= at && stamp.t >= latest) {
      latest = stamp.t;
      value = stamp.n.trim();
    }
  }
  return value;
}

function shiftValues(
  state: ProductionState,
  date: string,
  shift: ShiftKey,
  stamps: { t: number; n: string }[] | undefined
) {
  if (!stamps?.length) return [];
  const [start] = shiftWin(date, shift, state.dayStart);
  const values: string[] = [];
  for (let slot = 0; slot < SLOT_COUNT; slot++) {
    values.push(currentStamp(stamps, start + slot * SLOT_MS));
  }
  return unique(values);
}

/** Resolve a loading unit's source at the selected quarter-hour slot. */
export function loadingUnitSource(
  state: ProductionState,
  date: string,
  shift: ShiftKey,
  loadingUnitId: string | undefined,
  slot = 0
) {
  if (!loadingUnitId) return "";
  const safeSlot = Math.max(0, Math.min(SLOT_COUNT - 1, Math.floor(slot)));
  const log = state.reports?.[reportLogKey(date, shift, loadingUnitId)];

  // The editable source grid is authoritative when it has been saved, including an intentional empty grid.
  if (log?.sources !== undefined) {
    const activeRows = log.sources.filter((row) => Boolean(row.cells?.[safeSlot]) && row.name.trim());
    if (log.sources.some((row) => row.kind !== undefined)) {
      const sources = unique(activeRows.filter((row) => row.kind === "source").map((row) => row.name));
      if (sources.length) return sources.join(" / ");
      return unique(activeRows.filter((row) => row.kind === "location").map((row) => row.name)).join(" / ");
    }

    const [start] = shiftWin(date, shift, state.dayStart);
    const at = start + safeSlot * SLOT_MS;
    const specificSource = currentStamp(state.shifts[`${date}|${shift}`]?.units[loadingUnitId]?.source, at);
    const matchingSource = activeRows.filter((row) => row.name.trim() === specificSource);
    return unique((matchingSource.length ? matchingSource : activeRows).map((row) => row.name)).join(" / ");
  }

  const unit = state.shifts[`${date}|${shift}`]?.units[loadingUnitId];
  if (!unit) return "";

  const [start] = shiftWin(date, shift, state.dayStart);
  const at = start + safeSlot * SLOT_MS;
  // Excavator source takes precedence over its general work location.
  return currentStamp(unit.source, at) || currentStamp(unit.loc, at);
}

function sourceLocationsForShift(state: ProductionState, date: string, shift: ShiftKey, machineId: string) {
  const log = state.reports?.[reportLogKey(date, shift, machineId)];
  if (log?.sources !== undefined) {
    const activeRows = log.sources.filter((row) => row.cells?.some(Boolean));
    if (log.sources.some((row) => row.kind !== undefined)) {
      const sources = unique(activeRows.filter((row) => row.kind === "source").map((row) => row.name));
      return sources.length ? sources : unique(activeRows.filter((row) => row.kind === "location").map((row) => row.name));
    }
    return unique(activeRows.map((row) => row.name));
  }
  const unit = state.shifts[`${date}|${shift}`]?.units[machineId];
  const sources = shiftValues(state, date, shift, unit?.source);
  return sources.length ? sources : shiftValues(state, date, shift, unit?.loc);
}

function locationForShift(state: ProductionState, date: string, shift: ShiftKey, machineId: string) {
  const log = state.reports?.[reportLogKey(date, shift, machineId)];
  if (log?.productionLocation !== undefined) return log.productionLocation.trim();
  if (log?.sources?.some((row) => row.kind !== undefined)) {
    return unique(log.sources
      .filter((row) => row.kind === "location" && row.cells?.some(Boolean))
      .map((row) => row.name)).join(" / ");
  }
  const unit = state.shifts[`${date}|${shift}`]?.units[machineId];
  return shiftValues(state, date, shift, unit?.loc).join(" / ");
}

function taskForShift(state: ProductionState, date: string, shift: ShiftKey, machineId: string) {
  const log = state.reports?.[reportLogKey(date, shift, machineId)];
  if (log?.productionTask !== undefined) return log.productionTask.trim();

  const taskNames: string[] = [];
  if (log?.rows !== undefined) {
    for (const row of log.rows) {
      if (!row.cells?.some(Boolean)) continue;
      const code = row.code == null ? undefined : CODE[row.code];
      if (code && code.cat !== "OT") taskNames.push(code.d);
      const comment = log.activityComments?.[row.id]?.trim();
      if (comment) taskNames.push(comment);
    }
    return unique(taskNames).join("; ");
  }

  const [start, end] = shiftWin(date, shift, state.dayStart);
  const unit = state.shifts[`${date}|${shift}`]?.units[machineId];
  const events = unit?.ev ?? [];
  let pointer = 0;
  for (let slot = 0; slot < SLOT_COUNT; slot++) {
    const at = start + slot * SLOT_MS;
    while (pointer + 1 < events.length && events[pointer + 1].t <= at) pointer++;
    const event = events[pointer];
    const code = event && event.t <= at && event.t < end ? CODE[event.c] : undefined;
    if (code && code.cat !== "OT") taskNames.push(code.d);
  }
  return unique(taskNames).join("; ");
}

function categoryForCode(code: number | null | undefined): CatKey | undefined {
  return code != null ? CODE[code]?.cat : undefined;
}

function addCategory(summary: EquipmentTimeSummary, category: CatKey | undefined, hours: number) {
  if (category === "OT") summary.ready += hours;
  else if (category === "OD" || category === "DS") summary.delays += hours;
  else if (category === "SB") summary.standby += hours;
  else if (category === "PL") summary.planned += hours;
  else if (category === "BL") summary.breakdown += hours;
  else if (category === "BLO") summary.other += hours;
}

function emptyTimeSummary(): EquipmentTimeSummary {
  return {
    ready: 0,
    delays: 0,
    standby: 0,
    planned: 0,
    breakdown: 0,
    other: 0,
    total: 0,
    operating: 0,
    availability: null,
    uoa: null,
  };
}

/**
 * Uses the equipment log's displayed groups (including DS in Operating Delay), then applies the report's formulas:
 * Availability = (Ready + Delays + Standby) / total time; UoA = Ready / available time.
 */
export function equipmentTimeSummary(
  state: ProductionState,
  date: string,
  shift: ShiftKey,
  machineId: string
): EquipmentTimeSummary {
  const summary = emptyTimeSummary();
  const log = state.reports?.[reportLogKey(date, shift, machineId)];
  if (log?.rows !== undefined) {
    for (const row of log.rows) {
      const codeCat = categoryForCode(row.code);
      const groupCat: CatKey | undefined = row.group === "OT" ? "OT"
        : row.group === "OD" ? "OD"
          : row.group === "SB" ? "SB"
            : row.group === "PL" ? "PL"
              : row.group === "BL" ? "BL"
                : row.group === "BLO" ? "BLO" : codeCat;
      addCategory(summary, groupCat, (row.cells ?? []).filter(Boolean).length * 0.25);
    }
  } else {
    const [start, end] = shiftWin(date, shift, state.dayStart);
    const events = state.shifts[`${date}|${shift}`]?.units[machineId]?.ev ?? [];
    let pointer = 0;
    for (let slot = 0; slot < SLOT_COUNT; slot++) {
      const at = start + slot * SLOT_MS;
      while (pointer + 1 < events.length && events[pointer + 1].t <= at) pointer++;
      const event = events[pointer];
      const code = event && event.t <= at && event.t < end ? event.c : undefined;
      if (code !== undefined) addCategory(summary, categoryForCode(code), 0.25);
    }
  }

  summary.total = summary.ready + summary.delays + summary.standby + summary.planned + summary.breakdown + summary.other;
  summary.operating = summary.ready;
  const availableHours = summary.ready + summary.delays + summary.standby;
  if (summary.total > 0) {
    summary.availability = availableHours / summary.total;
    summary.uoa = availableHours > 0 ? summary.ready / availableHours : 0;
  }
  return summary;
}

export function getProductionLines(
  state: ProductionState,
  date: string,
  selectedMachineIds: readonly string[]
): ProductionLine[] {
  const byId = machinesById(state);
  const lines: ProductionLine[] = [];
  for (const machineId of selectedMachineIds) {
    const machine = byId.get(machineId);
    if (!machine) continue;
    for (const shift of PRODUCTION_SHIFTS) {
      const log = state.reports?.[reportLogKey(date, shift, machineId)];
      for (const entry of log?.productionEntries ?? []) {
        const loadingUnitId = entry.loadingUnitId || (machine.type === "Excavator" ? machineId : undefined);
        const loadingSlot = entry.loadingSlot ?? 0;
        lines.push({
          machine,
          shift,
          entry: { ...entry, loadingUnitId },
          loadingUnit: loadingUnitId ? byId.get(loadingUnitId) : undefined,
          loadTime: reportClockLabel(date, shift, state.dayStart, loadingSlot),
          sourceLocation: loadingUnitSource(state, date, shift, loadingUnitId, loadingSlot),
          time: equipmentTimeSummary(state, date, shift, machineId),
        });
      }
    }
  }
  return lines.sort((a, b) => {
    const typeRank = (type: Machine["type"]) => type === "Excavator" ? 0 : type === "Haul truck" ? 1 : 2;
    return typeRank(a.machine.type) - typeRank(b.machine.type)
      || a.machine.type.localeCompare(b.machine.type)
      || a.machine.id.localeCompare(b.machine.id, undefined, { numeric: true })
      || PRODUCTION_SHIFTS.indexOf(a.shift) - PRODUCTION_SHIFTS.indexOf(b.shift);
  });
}

function emptyMovementBreakdown(): MovementBreakdown {
  return {
    expit: { loads: 0, tonnes: 0 },
    rehandle: { loads: 0, tonnes: 0 },
    inpit: { loads: 0, tonnes: 0 },
  };
}

function sumByMovement(lines: ProductionLine[]) {
  const movement = emptyMovementBreakdown();
  for (const line of lines) {
    const key = line.entry.movement ?? "expit";
    movement[key].loads += line.entry.loads ?? 0;
    movement[key].tonnes += line.entry.tonnes ?? 0;
  }
  return movement;
}

export function buildProductionReportModel(
  state: ProductionState,
  date: string,
  selectedMachineIds: readonly string[],
  details: ProductionReportDetails = {}
): ProductionReportModel {
  const byId = machinesById(state);
  const selectedMachines = selectedMachineIds.map((id) => byId.get(id)).filter((machine): machine is Machine => Boolean(machine));
  const productionLines = getProductionLines(state, date, selectedMachineIds);
  const equipmentTimeSummaries = selectedMachines.flatMap((machine) =>
    PRODUCTION_SHIFTS.map((shift) => ({
      machine,
      shift,
      time: equipmentTimeSummary(state, date, shift, machine.id),
    }))
  );

  // Show selected excavators plus any loading unit referenced by selected production entries.
  const loadingUnitIds = new Set([
    ...selectedMachines.filter((machine) => machine.type === "Excavator").map((machine) => machine.id),
    ...productionLines.map((line) => line.entry.loadingUnitId).filter((id): id is string => Boolean(id)),
  ]);
  const excavators: ExcavatorShiftSummary[] = [];
  for (const loadingUnitId of loadingUnitIds) {
    const machine = byId.get(loadingUnitId);
    if (!machine || machine.type !== "Excavator") continue;
    for (const shift of PRODUCTION_SHIFTS) {
      const related = productionLines.filter((line) => line.entry.loadingUnitId === loadingUnitId && line.shift === shift);
      const time = equipmentTimeSummary(state, date, shift, loadingUnitId);
      const sources = unique([
        ...related.map((line) => line.sourceLocation),
        ...sourceLocationsForShift(state, date, shift, loadingUnitId),
      ]);
      const tonnes = related.reduce((sum, line) => sum + (line.entry.tonnes ?? 0), 0);
      const loads = related.reduce((sum, line) => sum + (line.entry.loads ?? 0), 0);
      excavators.push({
        machine,
        shift,
        sources,
        location: locationForShift(state, date, shift, loadingUnitId),
        loads,
        tonnes,
        operatingHours: time.operating,
        tonnesPerOperatingHour: time.operating > 0 ? tonnes / time.operating : null,
        time,
      });
    }
  }

  const haulingFleet: HaulingFleetShiftSummary[] = [];
  for (const machine of selectedMachines.filter((item) => item.type === "Haul truck")) {
    for (const shift of PRODUCTION_SHIFTS) {
      const related = productionLines.filter((line) => line.machine.id === machine.id && line.shift === shift);
      const movement = sumByMovement(related);
      haulingFleet.push({
        machine,
        shift,
        loadingUnitIds: unique(related.map((line) => line.entry.loadingUnitId ?? "")),
        sources: unique(related.map((line) => line.sourceLocation)),
        destinations: unique(related.map((line) => line.entry.dumpLocation ?? "")),
        movement,
        totalLoads: MOVEMENT_ORDER.reduce((sum, key) => sum + movement[key].loads, 0),
        totalTonnes: MOVEMENT_ORDER.reduce((sum, key) => sum + movement[key].tonnes, 0),
        time: equipmentTimeSummary(state, date, shift, machine.id),
      });
    }
  }

  const auxiliary: AuxiliaryShiftSummary[] = [];
  for (const machine of selectedMachines.filter((item) => item.type !== "Excavator" && item.type !== "Haul truck")) {
    for (const shift of PRODUCTION_SHIFTS) {
      auxiliary.push({
        machine,
        shift,
        location: locationForShift(state, date, shift, machine.id),
        task: taskForShift(state, date, shift, machine.id),
        time: equipmentTimeSummary(state, date, shift, machine.id),
      });
    }
  }

  const groupedProduction = new Map<string, MainVarianceProductionLine>();
  for (const line of productionLines) {
    const row = {
      equipmentId: line.machine.id,
      shift: line.shift,
      loadingUnitId: line.entry.loadingUnitId ?? "",
      sourceLocation: line.sourceLocation,
      dumpLocation: line.entry.dumpLocation ?? "",
      movement: line.entry.movement ?? "expit",
      loads: line.entry.loads ?? 0,
      tonnes: line.entry.tonnes ?? 0,
    };
    const key = JSON.stringify([
      row.equipmentId,
      row.shift,
      row.loadingUnitId,
      row.sourceLocation,
      row.dumpLocation,
      row.movement,
    ]);
    const existing = groupedProduction.get(key);
    if (existing) {
      existing.loads += row.loads;
      existing.tonnes += row.tonnes;
    } else {
      groupedProduction.set(key, row);
    }
  }
  const mainVarianceProduction = [...groupedProduction.values()].sort((a, b) =>
    PRODUCTION_SHIFTS.indexOf(a.shift) - PRODUCTION_SHIFTS.indexOf(b.shift)
    || MOVEMENT_ORDER.indexOf(a.movement) - MOVEMENT_ORDER.indexOf(b.movement)
    || a.loadingUnitId.localeCompare(b.loadingUnitId, undefined, { numeric: true })
    || a.equipmentId.localeCompare(b.equipmentId, undefined, { numeric: true })
    || a.dumpLocation.localeCompare(b.dumpLocation)
  );

  const totalTonnes = productionLines.reduce((sum, line) => sum + (line.entry.tonnes ?? 0), 0);
  const totalLoads = productionLines.reduce((sum, line) => sum + (line.entry.loads ?? 0), 0);
  const totalLoadingHours = excavators.reduce((sum, row) => sum + row.operatingHours, 0);

  return {
    date,
    selectedMachineIds: [...selectedMachineIds],
    productionLines,
    excavators: excavators.sort((a, b) =>
      a.machine.id.localeCompare(b.machine.id, undefined, { numeric: true })
      || PRODUCTION_SHIFTS.indexOf(a.shift) - PRODUCTION_SHIFTS.indexOf(b.shift)
    ),
    haulingFleet,
    auxiliary,
    mainVarianceProduction,
    equipmentTimeSummaries,
    totalTonnes,
    totalLoads,
    totalLoadingHours,
    tonnesPerOperatingHour: totalLoadingHours > 0 ? totalTonnes / totalLoadingHours : null,
    details,
  };
}

export function defaultLoadingUnitId(
  state: ProductionState,
  date: string,
  shift: ShiftKey,
  machineId: string
) {
  const byId = machinesById(state);
  const machine = byId.get(machineId);
  if (machine?.type === "Excavator") return machineId;

  const shiftUnit = state.shifts[`${date}|${shift}`]?.units[machineId];
  const assigned = shiftUnit?.exc || [...(shiftUnit?.asg ?? [])].sort((a, b) => b.t - a.t)[0]?.n;
  if (assigned && byId.get(assigned)?.type === "Excavator") return assigned;

  return [...state.machines, ...state.archivedMachines]
    .filter((candidate) => candidate.type === "Excavator")
    .sort((a, b) => a.id.localeCompare(b.id, undefined, { numeric: true }))[0]?.id ?? "";
}

export function firstSourceSlot(
  state: ProductionState,
  date: string,
  shift: ShiftKey,
  loadingUnitId: string
) {
  for (let slot = 0; slot < SLOT_COUNT; slot++) {
    if (loadingUnitSource(state, date, shift, loadingUnitId, slot)) return slot;
  }
  return 0;
}

export function reportClockLabel(date: string, shift: ShiftKey, dayStart: number, slot: number) {
  const [start] = shiftWin(date, shift, dayStart);
  return clock(start + Math.max(0, Math.min(SLOT_COUNT - 1, Math.floor(slot))) * SLOT_MS);
}
