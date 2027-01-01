"use client";

import { useMemo } from "react";
import { DUMP_LOCATIONS, fmt } from "../data/ffp";
import { Btn, Chip, Panel, SelectInput, TextInput } from "./ui";
import { useStoreActions, useStoreSelector, type ProductionEntry, type State } from "../lib/store";
import {
  defaultLoadingUnitId,
  firstSourceSlot,
  loadingUnitSource,
  reportClockLabel,
  reportLogKey,
} from "../lib/production-report";
import { Plus, Trash2 } from "lucide-react";

const selectProductionState = (state: State) => ({
  archivedMachines: state.archivedMachines,
  dayStart: state.dayStart,
  machines: state.machines,
  reports: state.reports,
  shifts: state.shifts,
});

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

export default function ProductionEntries({
  date,
  shift,
  machineId,
}: {
  date: string;
  shift: "day" | "night";
  machineId: string;
}) {
  const state = useStoreSelector(selectProductionState);
  const { set, say } = useStoreActions();
  const key = reportLogKey(date, shift, machineId);
  const entries = state.reports?.[key]?.productionEntries ?? [];
  const loadingUnits = useMemo(
    () => [...state.archivedMachines, ...state.machines]
      .filter((machine) => machine.type === "Excavator")
      .sort((a, b) => a.id.localeCompare(b.id, undefined, { numeric: true })),
    [state.archivedMachines, state.machines]
  );
  const listId = `production-dumps-${machineId}-${shift}`;

  const addEntry = () => {
    const loadingUnitId = defaultLoadingUnitId(state, date, shift, machineId);
    const entry: ProductionEntry = {
      id: newId(),
      loadingUnitId,
      loadingSlot: loadingUnitId ? firstSourceSlot(state, date, shift, loadingUnitId) : 0,
      movement: "expit",
      dumpLocation: "",
    };
    set((draft) => {
      draft.reports ??= {};
      const log = draft.reports[key] ??= {};
      log.productionEntries ??= [];
      log.productionEntries.push(entry);
    });
    say("Production row added to the equipment log.");
  };

  const updateEntry = (entryId: string, patch: Partial<ProductionEntry>) => {
    set((draft) => {
      const entry = draft.reports?.[key]?.productionEntries?.find((item) => item.id === entryId);
      if (entry) Object.assign(entry, patch);
    });
  };

  const removeEntry = (entryId: string) => {
    set((draft) => {
      const log = draft.reports?.[key];
      if (log?.productionEntries) {
        log.productionEntries = log.productionEntries.filter((entry) => entry.id !== entryId);
      }
    });
    say("Production row removed.");
  };

  return (
    <Panel
      title="Production & tonnes"
      right={<Chip tone={entries.length ? "hi" : "neutral"}>{entries.length} {entries.length === 1 ? "entry" : "entries"}</Chip>}
    >
      <p className="mb-4 max-w-4xl text-sm leading-relaxed text-mut">
        Enter this equipment&apos;s production by loading unit and dump. The source location is inherited from the selected loading unit&apos;s Equipment log at the chosen time.
      </p>
      {!loadingUnits.length && (
        <p role="status" className="mb-3 rounded-lg border border-dl/30 bg-dl/5 px-3 py-2 text-xs text-dl">
          Add an excavator to the fleet before entering production against a loading unit.
        </p>
      )}
      <div className="overflow-x-auto">
        <table className="w-full min-w-[980px] border-collapse text-left text-xs">
          <thead>
            <tr className="border-b border-line2 font-mono text-[0.62rem] uppercase tracking-wider text-mut">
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
            {entries.map((entry) => {
              const loadingUnitId = entry.loadingUnitId || "";
              const loadingSlot = entry.loadingSlot ?? 0;
              const sourceLocation = loadingUnitSource(state, date, shift, loadingUnitId, loadingSlot);
              return (
                <tr key={entry.id} className="border-b border-line/70 align-top last:border-0">
                  <td className="min-w-32 px-2 py-2">
                    <SelectInput
                      aria-label={`Load time for ${machineId} production row`}
                      value={String(loadingSlot)}
                      onChange={(event) => updateEntry(entry.id, { loadingSlot: Number(event.target.value) })}
                      className="min-w-32 px-2 py-2 text-xs"
                    >
                      {Array.from({ length: 48 }, (_, slot) => (
                        <option key={slot} value={slot}>{reportClockLabel(date, shift, state.dayStart, slot)}</option>
                      ))}
                    </SelectInput>
                  </td>
                  <td className="min-w-40 px-2 py-2">
                    <SelectInput
                      aria-label={`Loading unit for ${machineId} production row`}
                      value={loadingUnitId}
                      disabled={!loadingUnits.length}
                      onChange={(event) => {
                        const id = event.target.value;
                        updateEntry(entry.id, {
                          loadingUnitId: id,
                          loadingSlot: id ? firstSourceSlot(state, date, shift, id) : 0,
                        });
                      }}
                      className="min-w-40 px-2 py-2 text-xs"
                    >
                      <option value="" disabled>Choose loading unit</option>
                      {loadingUnits.map((unit) => (
                        <option key={unit.id} value={unit.id}>{unit.id} · {unit.make} {unit.model}</option>
                      ))}
                    </SelectInput>
                  </td>
                  <td className="min-w-36 px-2 py-2">
                    <div
                      aria-label={`Inherited source location for ${machineId}`}
                      title={sourceLocation || "No source location is recorded for this loading unit at the selected time"}
                      className={`min-h-10 rounded-lg border border-line bg-tint px-3 py-2 font-mono text-xs ${sourceLocation ? "text-ink" : "text-mut italic"}`}
                    >
                      {sourceLocation || "Not recorded"}
                    </div>
                  </td>
                  <td className="min-w-44 px-2 py-2">
                    <TextInput
                      aria-label={`Dump location for ${machineId} production row`}
                      list={listId}
                      value={entry.dumpLocation ?? ""}
                      onChange={(event) => updateEntry(entry.id, { dumpLocation: event.target.value })}
                      placeholder="Select or type destination"
                      className="min-w-44 px-3 py-2 text-xs"
                    />
                    <datalist id={listId}>
                      {DUMP_LOCATIONS.map((location) => <option key={location} value={location} />)}
                    </datalist>
                  </td>
                  <td className="min-w-32 px-2 py-2">
                    <SelectInput
                      aria-label={`Movement type for ${machineId} production row`}
                      value={entry.movement ?? "expit"}
                      onChange={(event) => updateEntry(entry.id, { movement: event.target.value as ProductionEntry["movement"] })}
                      className="min-w-32 px-2 py-2 text-xs"
                    >
                      <option value="expit">Ex-pit</option>
                      <option value="rehandle">Rehandle</option>
                      <option value="inpit">In-pit</option>
                    </SelectInput>
                  </td>
                  <td className="w-24 px-2 py-2">
                    <TextInput
                      type="number"
                      min={0}
                      step="1"
                      inputMode="numeric"
                      aria-label={`Load count for ${machineId} production row`}
                      value={entry.loads ?? ""}
                      onChange={(event) => updateEntry(entry.id, { loads: loadCountValue(event.target.value) })}
                      className="min-w-20 px-2 py-2 text-right font-mono text-xs tabular-nums"
                    />
                  </td>
                  <td className="w-28 px-2 py-2">
                    <TextInput
                      type="number"
                      min={0}
                      step="any"
                      inputMode="decimal"
                      aria-label={`Tonnes for ${machineId} production row`}
                      value={entry.tonnes ?? ""}
                      onChange={(event) => updateEntry(entry.id, { tonnes: numberValue(event.target.value) })}
                      className="min-w-24 px-2 py-2 text-right font-mono text-xs tabular-nums"
                    />
                    {entry.tonnes != null && (
                      <span className="mt-1 block text-right font-mono text-[0.6rem] text-mut">{fmt(entry.tonnes)} t</span>
                    )}
                  </td>
                  <td className="px-2 py-2 text-right">
                    <button
                      type="button"
                      onClick={() => removeEntry(entry.id)}
                      aria-label={`Remove ${machineId} production row`}
                      title="Remove production row"
                      className="rounded p-2 text-mut transition-colors hover:bg-dn/10 hover:text-dn"
                    >
                      <Trash2 aria-hidden className="size-4" />
                    </button>
                  </td>
                </tr>
              );
            })}
            {!entries.length && (
              <tr>
                <td colSpan={8} className="px-2 py-5 text-center font-mono text-xs text-mut">
                  No production entered for {machineId} on this {shift} shift.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      <div className="mt-4 flex flex-wrap items-center gap-3 border-t border-line pt-4">
        <Btn variant="hi" onClick={addEntry} disabled={!loadingUnits.length}>
          <Plus aria-hidden className="size-3.5" /> Add production row
        </Btn>
        <span className="font-mono text-[0.62rem] text-mut">
          Source is read-only and follows the loading unit&apos;s source log for that time.
        </span>
      </div>
    </Panel>
  );
}
