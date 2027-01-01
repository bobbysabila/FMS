"use client";

import { useMemo, useState, type FormEvent } from "react";
import { ArrowUpRight, Download, Plus, Search, Trash2 } from "lucide-react";
import { downloadXLSX, useFleetActions, useStoreActions, useStoreSelector, type State } from "../lib/store";
import { TYPES } from "../data/ffp";
import {
  BURN_RATE_LIMIT, FLEET_NUMBER_LIMIT, MACHINE_NAME_LIMIT, MACHINE_PRIORITIES,
  isBurnRate, isFleetNumber, isMachineName, isMachinePriority, isMachineStatus, isMachineType,
  normalizeFleetNumber, normalizeMachineName,
  type Machine, type MachineSettings, type MStatus, type Priority,
} from "../data/machines";
import { fleetModels, machineModelKey, type FleetModel } from "../data/operators";
import {
  Btn, Chip, Field, MachineIcon, Modal, PageHead, Panel, Segmented, SelectInput, StatusBadge, TextInput, type Route,
} from "../components/ui";

const selectRatesState = (state: State) => ({ machines: state.machines });

type SortBy = "id" | "make" | "model" | "type" | "rate" | "status";
type Dialog = { kind: "add" } | { kind: "remove"; machine: Machine };
const statusOptions: { value: MStatus; label: string }[] = [
  { value: "up", label: "Up" }, { value: "standby", label: "Standby" }, { value: "down", label: "Down" },
];

export default function Rates({ go }: { go: (route: Route) => void }) {
  const s = useStoreSelector(selectRatesState);
  const fleet = useFleetActions();
  const { say } = useStoreActions();
  const [q, setQ] = useState("");
  const [type, setType] = useState("");
  const [make, setMake] = useState("");
  const [status, setStatus] = useState("");
  const [by, setBy] = useState<SortBy>("id");
  const [dir, setDir] = useState<1 | -1>(1);
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const ready = fleet.status === "ready";

  const models = useMemo(() => fleetModels(s.machines), [s.machines]);
  const makes = useMemo(() => Array.from(new Set(models.map((m) => m.make))).sort(), [models]);
  const rows = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return s.machines.filter((m) =>
      (!needle || `${m.id} ${m.make} ${m.model}`.toLowerCase().includes(needle)) &&
      (!type || m.type === type) && (!make || m.make.toLowerCase() === make.toLowerCase()) &&
      (!status || m.status === status)
    ).sort((a, b) => {
      const va = a[by];
      const vb = b[by];
      return (typeof va === "number" && typeof vb === "number"
        ? va - vb : String(va).localeCompare(String(vb), undefined, { numeric: true })) * dir;
    });
  }, [s.machines, q, type, make, status, by, dir]);

  const counts = {
    up: s.machines.filter((m) => m.status === "up").length,
    standby: s.machines.filter((m) => m.status === "standby").length,
    down: s.machines.filter((m) => m.status === "down").length,
  };
  const closeDialog = () => setDialog(null);
  const resetFilters = (search = "") => {
    setQ(search);
    setType("");
    setMake("");
    setStatus("");
  };
  const handleAdd = async (input: Machine) => {
    const newModel = !models.some((model) => model.key === machineModelKey(input));
    const machine = await fleet.addMachine(input);
    resetFilters(machine.id);
    closeDialog();
    say(newModel ? `${machine.id} added. Its model is now under Operators → Operates.` : `${machine.id} added to the fleet.`);
  };
  const handleRemove = async (machine: Machine) => {
    await fleet.removeMachine(machine.id);
    if (rows.length === 1) resetFilters();
    closeDialog();
    say(`${machine.id} removed from the fleet. Shift records were kept.`);
  };
  const saveSettings = async (id: string, patch: MachineSettings) => {
    try {
      await fleet.updateMachine(id, patch);
      if (patch.status) say(`${id} → ${patch.status.toUpperCase()}`);
    } catch (err) {
      say(err instanceof Error ? err.message : "Could not save machine settings.");
    }
  };
  const exportXls = () => downloadXLSX("fleet-burn-rates.xlsx", [{
    name: "Burn Rates",
    rows: [
      ["Fleet no.", "Make", "Model", "Type", "L/hr", "Status", "Priority"],
      ...rows.map((m) => [m.id, m.make, m.model, m.type, m.rate, m.status, m.priority]),
    ],
  }]);

  const th = (key: SortBy, label: string, className = "") => (
    <th scope="col" aria-sort={by === key ? dir === 1 ? "ascending" : "descending" : undefined} className={className}>
      <button type="button" className="cursor-pointer rounded-sm text-inherit transition-colors hover:text-ink" onClick={() => {
        if (by === key) setDir((d) => (d === 1 ? -1 : 1));
        else { setBy(key); setDir(1); }
      }}>
        {label}{by === key ? (dir === 1 ? " ▲" : " ▼") : ""}
      </button>
    </th>
  );

  return (
    <div>
      <PageHead
        kicker="(Fleet list & burn rates)"
        title="Burn rates"
        right={
          <>
            <Chip tone="up">{counts.up} up</Chip>
            <Chip tone="sb">{counts.standby} standby</Chip>
            <Chip tone="dn">{counts.down} down</Chip>
            <Btn onClick={exportXls} disabled={!rows.length}><Download aria-hidden className="size-3.5" /> Excel</Btn>
            <Btn variant="hi" aria-haspopup="dialog" disabled={!ready} onClick={() => setDialog({ kind: "add" })}>
              <Plus aria-hidden className="size-4" /> Add machine
            </Btn>
          </>
        }
      />

      <Panel className="mb-4" bodyClass="p-3">
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
          <label className="flex items-center gap-2 rounded-lg border border-line bg-tint px-3 focus-within:border-hi">
            <Search aria-hidden className="size-4 shrink-0 text-mut" />
            <input aria-label="Search machines" type="search" value={q} onChange={(e) => setQ(e.target.value)}
              placeholder="Search fleet no., make or model…"
              className="min-w-0 flex-1 bg-transparent py-2.5 font-sans text-sm text-ink outline-none placeholder:text-mut" />
          </label>
          <SelectInput value={type} onChange={(e) => setType(e.target.value)} aria-label="Filter by type">
            <option value="">All types</option>
            {TYPES.map((t) => <option key={t}>{t}</option>)}
          </SelectInput>
          <SelectInput value={make} onChange={(e) => setMake(e.target.value)} aria-label="Filter by make">
            <option value="">All makes</option>
            {makes.map((name) => <option key={name}>{name}</option>)}
          </SelectInput>
          <SelectInput value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Filter by status">
            <option value="">All statuses</option>
            {statusOptions.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
          </SelectInput>
        </div>
      </Panel>

      <Panel title={`${rows.length} ${rows.length === 1 ? "machine" : "machines"}`} right={<Chip>Active fleet</Chip>} bodyClass="p-0">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-5 pb-4 text-sm text-mut">
          <p>New models automatically appear under <b className="text-ink">Operates</b>.</p>
          <button type="button" onClick={() => go("operators")} className="inline-flex items-center gap-1.5 font-semibold text-hi hover:underline">
            Operator qualifications <ArrowUpRight aria-hidden className="size-3.5" />
          </button>
        </div>
        {fleet.status === "loading" && <p role="status" className="border-b border-line px-5 py-3 text-sm text-mut">Loading the fleet registry…</p>}
        {fleet.status === "error" && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line bg-dn/10 px-5 py-3">
            <p role="alert" className="text-sm text-ink">Couldn’t load the fleet registry. The list is read-only until it reconnects.</p>
            <Btn onClick={() => void fleet.refresh()}>Retry</Btn>
          </div>
        )}
        <div className="overflow-x-auto" tabIndex={0} role="region" aria-label="Active fleet machines">
          <table className="tbl min-w-[910px]">
            <thead>
              <tr>
                {th("id", "Fleet no.", "sticky left-0 z-10 min-w-36 border-r border-line bg-card")}
                {th("make", "Make")}
                {th("model", "Model")}
                {th("type", "Type")}
                {th("rate", "L/hr", "n")}
                <th scope="col">Priority</th>
                {th("status", "Status")}
              </tr>
            </thead>
            <tbody>
              {rows.map((m) => {
                const disabled = !ready || fleet.saving.has(m.id);
                return (
                  <tr key={m.id} className="group">
                    <td className="sticky left-0 z-10 border-r border-line bg-card group-hover:bg-tint">
                      <div className="flex items-center justify-between gap-2">
                        <span className="flex min-w-0 items-center gap-2">
                          <MachineIcon type={m.type} className="size-4 shrink-0 text-mut" />
                          <b title={m.id} className="max-w-24 truncate font-mono">{m.id}</b>
                        </span>
                        <button type="button" onClick={() => setDialog({ kind: "remove", machine: m })}
                          aria-label={`Remove ${m.id}`} title={`Remove ${m.id}`} aria-haspopup="dialog" disabled={disabled}
                          className="grid size-7 shrink-0 cursor-pointer place-items-center rounded-md text-mut transition-colors hover:bg-dn/10 hover:text-dn disabled:cursor-default disabled:opacity-50">
                          <Trash2 aria-hidden className="size-3.5" />
                        </button>
                      </div>
                    </td>
                    <td>{m.make}</td>
                    <td className="text-mut">{m.model}</td>
                    <td className="text-mut">{m.type}</td>
                    <td className="n">
                      <RateInput machine={m} disabled={disabled} onSave={(rate) => saveSettings(m.id, { rate })} />
                    </td>
                    <td>
                      <select value={m.priority} disabled={disabled} aria-label={`Priority for ${m.id}`}
                        onChange={(e) => { if (isMachinePriority(e.target.value)) void saveSettings(m.id, { priority: e.target.value }); }}
                        className="rounded border border-line bg-tint px-2 py-1 font-mono text-[0.68rem] uppercase text-ink outline-none focus:border-hi disabled:opacity-50">
                        {MACHINE_PRIORITIES.map((priority) => <option key={priority}>{priority}</option>)}
                      </select>
                    </td>
                    <td>
                      {disabled ? <StatusBadge status={m.status} /> : (
                        <Segmented<MStatus> size="sm" value={m.status} options={statusOptions}
                          onChange={(value) => { if (value !== m.status) void saveSettings(m.id, { status: value }); }} />
                      )}
                    </td>
                  </tr>
                );
              })}
              {rows.length === 0 && (
                <tr><td colSpan={7}>
                  <p className="py-8 text-center font-mono text-xs uppercase tracking-wider text-mut">
                    {s.machines.length ? "No machines match those filters." : "No machines in the active fleet."}
                  </p>
                </td></tr>
              )}
            </tbody>
          </table>
        </div>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-line px-4 py-3 font-mono text-[0.62rem] uppercase tracking-wider text-mut">
          <span>Fleet status:</span>
          <StatusBadge status="up" />
          <StatusBadge status="standby" />
          <StatusBadge status="down" />
          <span className="ml-auto">Burn rates save when you leave the field.</span>
        </div>
      </Panel>

      {dialog?.kind === "add" && <AddMachineDialog models={models} makes={makes} onClose={closeDialog} onAdd={handleAdd} />}
      {dialog?.kind === "remove" && <RemoveMachineDialog machine={dialog.machine} onClose={closeDialog} onRemove={handleRemove} />}
    </div>
  );
}

function RateInput({ machine, disabled, onSave }: { machine: Machine; disabled: boolean; onSave: (rate: number) => Promise<void> }) {
  const [draft, setDraft] = useState<string | null>(null);
  return (
    <input type="number" min={0} max={BURN_RATE_LIMIT} step="any" value={draft ?? machine.rate} disabled={disabled}
      aria-label={`Burn rate for ${machine.id}`} onChange={(e) => setDraft(e.target.value)}
      onBlur={() => {
        if (draft === null) return;
        const value = draft.trim() === "" ? NaN : Number(draft);
        setDraft(null);
        if (isBurnRate(value) && value !== machine.rate) void onSave(value);
      }}
      onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); }}
      className="w-20 rounded border border-line bg-tint px-2 py-1 text-right font-mono text-xs tabular-nums text-ink outline-none focus:border-hi disabled:opacity-50" />
  );
}

function AddMachineDialog({ models, makes, onClose, onAdd }: {
  models: FleetModel[]; makes: string[]; onClose: () => void; onAdd: (machine: Machine) => Promise<void>;
}) {
  const [id, setId] = useState("");
  const [make, setMake] = useState("");
  const [model, setModel] = useState("");
  const [type, setType] = useState<Machine["type"] | "">("");
  const [rate, setRate] = useState("");
  const [status, setStatus] = useState<MStatus>("up");
  const [priority, setPriority] = useState<Priority>("Normal");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const modelSuggestions = models.filter((option) => option.make.toLowerCase() === normalizeMachineName(make).toLowerCase());
  const knownModel = models.some((option) => option.key === machineModelKey({ make, model }));

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (saving) return;
    const fleetNo = normalizeFleetNumber(id);
    const machineMake = normalizeMachineName(make);
    const machineModel = normalizeMachineName(model);
    const burnRate = rate.trim() ? Number(rate) : NaN;
    if (!isFleetNumber(fleetNo)) { setError("Use letters, numbers, dots, dashes or underscores for the fleet number."); return; }
    if (!isMachineName(machineMake) || !isMachineName(machineModel)) { setError("Enter a valid make and model."); return; }
    if (!isMachineType(type)) { setError("Select a machine type."); return; }
    if (!isBurnRate(burnRate)) { setError("Enter a valid burn rate in litres per hour."); return; }
    setSaving(true);
    setError("");
    try {
      await onAdd({ id: fleetNo, make: machineMake, model: machineModel, type, rate: burnRate, status, priority });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not add the machine.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal open title="Add machine" onClose={() => { if (!saving) onClose(); }}>
      <form onSubmit={submit} className="space-y-4 p-4 sm:p-5">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Fleet number">
            <TextInput autoFocus required disabled={saving} maxLength={FLEET_NUMBER_LIMIT} value={id}
              onChange={(e) => setId(e.target.value)} placeholder="e.g. HT107" autoCapitalize="characters" spellCheck={false} />
          </Field>
          <Field label="Machine type">
            <SelectInput aria-label="Machine type" required disabled={saving} value={type} onChange={(e) => setType(isMachineType(e.target.value) ? e.target.value : "")}>
              <option value="">Select a type…</option>
              {TYPES.map((option) => <option key={option}>{option}</option>)}
            </SelectInput>
          </Field>
          <Field label="Make">
            <TextInput required disabled={saving} maxLength={MACHINE_NAME_LIMIT} value={make} list="fleet-makes"
              onChange={(e) => setMake(e.target.value)} placeholder="e.g. Caterpillar" />
          </Field>
          <Field label="Model">
            <TextInput required disabled={saving} maxLength={MACHINE_NAME_LIMIT} value={model} list="fleet-models"
              onChange={(e) => setModel(e.target.value)} placeholder="e.g. 785D" />
          </Field>
          <datalist id="fleet-makes">{makes.map((name) => <option key={name} value={name} />)}</datalist>
          <datalist id="fleet-models">{modelSuggestions.map((option) => <option key={option.key} value={option.model} />)}</datalist>
          <Field label="Burn rate (L/hr)" className="sm:col-span-2">
            <TextInput required disabled={saving} type="number" min={0} max={BURN_RATE_LIMIT} step="any" inputMode="decimal"
              value={rate} onChange={(e) => setRate(e.target.value)} placeholder="e.g. 85" />
          </Field>
          <Field label="Status">
            <SelectInput aria-label="Status" disabled={saving} value={status} onChange={(e) => { if (isMachineStatus(e.target.value)) setStatus(e.target.value); }}>
              {statusOptions.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
            </SelectInput>
          </Field>
          <Field label="Planning priority">
            <SelectInput aria-label="Planning priority" disabled={saving} value={priority} onChange={(e) => { if (isMachinePriority(e.target.value)) setPriority(e.target.value); }}>
              {MACHINE_PRIORITIES.map((option) => <option key={option}>{option}</option>)}
            </SelectInput>
          </Field>
        </div>
        <p className="rounded-lg border border-line bg-tint px-3 py-2.5 text-sm text-mut">
          {knownModel ? "This model already has an Operates column. Its existing operator qualifications apply to this machine." :
            <>A new model automatically gets a checkbox column in <b className="text-ink">Operators → Operates</b>.</>}
        </p>
        {error && <p role="alert" className="text-sm text-dn">{error}</p>}
        <div className="flex justify-end gap-2 border-t border-line pt-3">
          <Btn type="button" variant="ghost" disabled={saving} onClick={onClose}>Cancel</Btn>
          <Btn type="submit" variant="hi" disabled={saving}>{saving ? "Adding…" : "Add machine"}</Btn>
        </div>
      </form>
    </Modal>
  );
}

function RemoveMachineDialog({ machine, onClose, onRemove }: {
  machine: Machine; onClose: () => void; onRemove: (machine: Machine) => Promise<void>;
}) {
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (saving) return;
    setSaving(true);
    setError("");
    try {
      await onRemove(machine);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not remove the machine.");
    } finally {
      setSaving(false);
    }
  };
  return (
    <Modal open title="Remove machine" onClose={() => { if (!saving) onClose(); }}>
      <form onSubmit={submit} className="space-y-4 p-4">
        <p className="text-sm leading-relaxed text-ink">
          Remove <strong>{machine.id} · {machine.make} {machine.model}</strong> from the fleet?
          It won’t be available for new dispatch or current and future plans. Existing shifts keep the machine, and its fleet number stays reserved.
        </p>
        {error && <p role="alert" className="text-sm text-dn">{error}</p>}
        <div className="flex justify-end gap-2 border-t border-line pt-3">
          <Btn autoFocus type="button" disabled={saving} onClick={onClose}>Cancel</Btn>
          <Btn type="submit" variant="danger" disabled={saving}>{saving ? "Removing…" : "Remove machine"}</Btn>
        </div>
      </form>
    </Modal>
  );
}
