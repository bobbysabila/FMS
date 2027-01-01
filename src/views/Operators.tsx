"use client";

import { memo, useMemo, useState, type FormEvent } from "react";
import { ArrowLeftRight, Search, Trash2, UserPlus } from "lucide-react";
import { Btn, Chip, Empty, Field, Modal, PageHead, Panel, SelectInput, TextInput } from "../components/ui";
import {
  OPERATOR_CREWS,
  OPERATOR_ID_NUMBER_LIMIT,
  OPERATOR_NAME_LIMIT,
  fleetModels,
  isOperatorCrew,
  isOperatorIdNumber,
  normalizeOperatorIdNumber,
  normalizeOperatorName,
  type NewOperator,
  type Operator,
} from "../data/operators";
import { useOperatorQualifications } from "../lib/operator-qualifications";
import { useStoreActions, useStoreSelector, type State } from "../lib/store";

const selectOperatorsState = (state: State) => ({ machines: state.machines });

type RosterDialog = { kind: "add" } | { kind: "remove"; operator: Operator };

export default memo(function Operators() {
  const s = useStoreSelector(selectOperatorsState);
  const { say } = useStoreActions();
  const { operators, saved, savingQualifications, pendingQualification, status, refresh, addOperator, removeOperator, setQualification } = useOperatorQualifications();
  const [query, setQuery] = useState("");
  const [crew, setCrew] = useState("");
  const [dialog, setDialog] = useState<RosterDialog | null>(null);
  const models = useMemo(() => fleetModels(s.machines), [s.machines]);
  const filtered = useMemo(() => {
    const needle = normalizeOperatorName(query).toLowerCase();
    return operators.filter((operator) =>
      (!needle || `${operator.name} ${operator.idNumber ?? ""}`.toLowerCase().includes(needle)) &&
      (!crew || crew === (operator.crew ?? "unassigned"))
    );
  }, [operators, query, crew]);
  const filtersActive = query.length > 0 || crew !== "";

  const resetFilters = () => {
    setQuery("");
    setCrew("");
  };
  const closeDialog = () => setDialog(null);
  const handleAdd = async (input: NewOperator) => {
    const operator = await addOperator(input);
    setQuery(operator.name);
    setCrew(operator.crew ?? "unassigned");
    closeDialog();
    say("Operator added. Tick the models they can operate.");
  };
  const handleRemove = async (operator: Operator) => {
    await removeOperator(operator.id);
    if (filtered.length === 1) resetFilters();
    closeDialog();
    say("Operator removed from the roster.");
  };

  return (
    <div>
      <PageHead
        kicker="(Crew roster & machine qualifications)"
        title="Operators"
        right={
          <>
            {status === "ready" && <Chip tone="hi">{operators.length} {operators.length === 1 ? "operator" : "operators"}</Chip>}
            <Chip>{models.length} machine {models.length === 1 ? "model" : "models"}</Chip>
            <Btn variant="hi" type="button" aria-haspopup="dialog" onClick={() => setDialog({ kind: "add" })} disabled={status !== "ready"}>
              <UserPlus aria-hidden className="size-4" /> Add operator
            </Btn>
          </>
        }
      />

      <Panel className="mb-4" bodyClass="p-3">
        <div className="flex flex-wrap items-center gap-3">
          <label className="flex min-w-0 grow basis-full items-center gap-2 rounded-lg border border-line bg-tint px-3 focus-within:border-hi sm:basis-auto">
            <Search aria-hidden className="size-4 shrink-0 text-mut" />
            <input
              aria-label="Search operators"
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search operator name…"
              className="min-w-0 flex-1 bg-transparent py-2.5 font-sans text-sm text-ink outline-none placeholder:text-mut"
            />
          </label>
          <div className="min-w-36 grow sm:grow-0 sm:basis-44">
            <SelectInput aria-label="Filter by crew" value={crew} onChange={(e) => setCrew(e.target.value)}>
              <option value="">All crews</option>
              {OPERATOR_CREWS.map((option) => <option key={option} value={option}>Crew {option}</option>)}
              <option value="unassigned">Unassigned crew</option>
            </SelectInput>
          </div>
          {filtersActive && <Btn variant="ghost" onClick={resetFilters}>Clear filters</Btn>}
        </div>
      </Panel>

      <Panel
        title="Operator roster"
        right={status === "ready" ? <Chip>{filtered.length} shown</Chip> : undefined}
        bodyClass="p-0"
      >
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b border-line px-5 pb-4">
          <p className="max-w-xl text-sm leading-relaxed text-mut">
            Columns follow the active fleet. Tick a model to make that operator available in Dispatch and equipment logs for every matching machine.
          </p>
          <span role="status" className="font-mono text-[0.65rem] uppercase tracking-wider text-mut">
            {status === "loading" ? "Loading roster…" : status === "error" ? "Roster unavailable" :
              savingQualifications ? "Saving changes…" : "Changes save automatically"}
          </span>
        </div>
        {status === "error" && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line bg-dn/10 px-5 py-2.5">
            <p role="alert" className="text-sm text-ink">Couldn’t load the operator roster.</p>
            <Btn onClick={refresh}>Retry</Btn>
          </div>
        )}
        {models.length === 0 && (
          <p className="border-b border-line px-5 py-3 text-sm text-mut">No active machine models. Add a machine in Burn rates to create a column.</p>
        )}
        {filtered.length > 0 ? (
          <>
            <div
              role="region"
              aria-label="Operator model qualifications"
              tabIndex={0}
              className="max-h-[min(66vh,660px)] overflow-auto focus-visible:outline-offset-[-2px]"
            >
              <table className="tbl min-w-max">
                <caption className="sr-only">Operator qualifications by machine model</caption>
                <colgroup span={3} />
                {models.length > 0 && <colgroup span={models.length} />}
                <thead className="sticky top-0 z-20 bg-card">
                  <tr>
                    <th scope="col" rowSpan={models.length ? 2 : 1} className="sticky left-0 z-10 min-w-44 border-r border-line bg-card">
                      Operator
                    </th>
                    <th scope="col" rowSpan={models.length ? 2 : 1} className="min-w-28 border-r border-line">
                      ID Number
                    </th>
                    <th scope="col" rowSpan={models.length ? 2 : 1} className="border-r border-line">
                      Crew
                    </th>
                    {models.length > 0 && (
                      <th scope="colgroup" colSpan={models.length} className="bg-tint/60">
                        <span className="block text-center font-bold text-ink">Operates</span>
                      </th>
                    )}
                  </tr>
                  {models.length > 0 && (
                    <tr>
                      {models.map((model) => (
                        <th key={model.key} scope="col" className="min-w-[98px]" title={model.type}>
                          <span className="block text-center font-bold text-ink">{model.model}</span>
                          <span className="mt-0.5 block text-center font-sans normal-case tracking-normal">{model.make}</span>
                        </th>
                      ))}
                    </tr>
                  )}
                </thead>
                <tbody>
                  {filtered.map((operator) => (
                    <tr key={operator.id} className="group">
                      <th scope="row" className="sticky left-0 z-10 border-r border-line bg-card group-hover:bg-tint focus-within:bg-tint">
                        <div className="flex items-center justify-between gap-2">
                          <span title={operator.name} className="max-w-32 truncate font-sans text-[0.8rem] font-bold normal-case tracking-normal text-ink sm:max-w-40">
                            {operator.name}
                          </span>
                          <button
                            type="button"
                            onClick={() => setDialog({ kind: "remove", operator })}
                            aria-label={`Remove ${operator.name}`}
                            aria-haspopup="dialog"
                            title={`Remove ${operator.name}`}
                            disabled={status !== "ready" || savingQualifications}
                            className="grid size-7 shrink-0 cursor-pointer place-items-center rounded-md text-mut transition-colors hover:bg-dn/10 hover:text-dn disabled:cursor-default disabled:opacity-50"
                          >
                            <Trash2 aria-hidden className="size-3.5" />
                          </button>
                        </div>
                      </th>
                      <td className="whitespace-nowrap border-r border-line">
                        <span className="font-mono text-[0.65rem] text-mut">{operator.idNumber ?? "—"}</span>
                      </td>
                      <td className="whitespace-nowrap border-r border-line">
                        <span className="font-mono text-[0.65rem] text-mut">{operator.crew ? `Crew ${operator.crew}` : "Unassigned"}</span>
                      </td>
                      {models.map((model) => {
                        const pending = pendingQualification(operator.id, model.key);
                        const checked = pending ?? (saved.get(operator.id)?.has(model.key) ?? false);
                        return (
                          <td key={model.key} className={checked ? "bg-orange/5" : undefined}>
                            <label className="flex min-h-6 cursor-pointer items-center justify-center has-disabled:cursor-default">
                              <input
                                type="checkbox"
                                aria-label={`${operator.name} can operate ${model.make} ${model.model}`}
                                checked={checked}
                                disabled={status !== "ready" || pending !== undefined}
                                onChange={(e) => void setQualification(operator.id, model.key, e.target.checked)}
                                className="size-4 cursor-pointer accent-orange disabled:cursor-default disabled:opacity-50"
                              />
                            </label>
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {models.length > 0 && (
              <p className="flex items-center gap-2 border-t border-line px-5 py-3 font-mono text-[0.65rem] text-mut">
                <ArrowLeftRight aria-hidden className="size-3.5 shrink-0" /> Scroll sideways if more models are off-screen.
              </p>
            )}
          </>
        ) : status === "ready" && (
          <div className="p-4">
            {operators.length === 0 ? (
              <Empty title="No operators yet" hint="Use Add operator to start building your crew roster." />
            ) : (
              <Empty title="No operators match" hint="Try a different name or crew." action={<Btn onClick={resetFilters}>Clear filters</Btn>} />
            )}
          </div>
        )}
      </Panel>

      {dialog?.kind === "add" && <AddOperatorDialog onClose={closeDialog} onAdd={handleAdd} />}
      {dialog?.kind === "remove" && <RemoveOperatorDialog operator={dialog.operator} onClose={closeDialog} onRemove={handleRemove} />}
    </div>
  );
});

function AddOperatorDialog({ onClose, onAdd }: { onClose: () => void; onAdd: (input: NewOperator) => Promise<void> }) {
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [idNumber, setIdNumber] = useState("");
  const [crew, setCrew] = useState<Operator["crew"]>("A");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (busy) return;
    const name = normalizeOperatorName(`${firstName} ${lastName}`);
    const normalizedIdNumber = normalizeOperatorIdNumber(idNumber);
    if (!isOperatorIdNumber(normalizedIdNumber)) {
      setError("Enter a valid ID number.");
      return;
    }
    if (!name || name.length > OPERATOR_NAME_LIMIT) {
      setError(`Enter a first and last name (up to ${OPERATOR_NAME_LIMIT} characters).`);
      return;
    }
    setBusy(true);
    setError("");
    try {
      await onAdd({ name, idNumber: normalizedIdNumber, crew });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not add the operator.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal open size="lg" title="Add operator" onClose={() => { if (!busy) onClose(); }}>
      <form onSubmit={submit}>
        <div className="grid grid-cols-1 gap-x-5 gap-y-4 p-4 sm:grid-cols-2 sm:p-5">
          <Field label="First name">
            <TextInput autoFocus required value={firstName} maxLength={OPERATOR_NAME_LIMIT} disabled={busy}
              onChange={(e) => setFirstName(e.target.value)} autoComplete="given-name" className="py-3" />
          </Field>
          <Field label="Last name">
            <TextInput required value={lastName} maxLength={OPERATOR_NAME_LIMIT} disabled={busy}
              onChange={(e) => setLastName(e.target.value)} autoComplete="family-name" className="py-3" />
          </Field>
          <Field label="ID Number">
            <TextInput required value={idNumber} maxLength={OPERATOR_ID_NUMBER_LIMIT} disabled={busy}
              onChange={(e) => setIdNumber(e.target.value)} autoCapitalize="characters" spellCheck={false}
              className="py-3" />
          </Field>
          <Field label="Crew">
            <SelectInput value={crew ?? ""} disabled={busy} className="py-3" onChange={(e) => {
              const value = e.target.value;
              setCrew(isOperatorCrew(value) ? value : null);
            }}>
              <option value="">Unassigned</option>
              {OPERATOR_CREWS.map((option) => <option key={option} value={option}>Crew {option}</option>)}
            </SelectInput>
          </Field>
        </div>
        {error && <p role="alert" className="px-5 pb-3 text-sm text-dn">{error}</p>}
        <div className="flex justify-end gap-2 border-t border-line px-4 py-3 sm:px-5">
          <Btn type="button" variant="ghost" disabled={busy} onClick={onClose}>Cancel</Btn>
          <Btn type="submit" variant="hi" disabled={busy || !firstName.trim() || !lastName.trim() || !idNumber.trim()}>
            {busy ? "Adding…" : "Add operator"}
          </Btn>
        </div>
      </form>
    </Modal>
  );
}

function RemoveOperatorDialog({ operator, onClose, onRemove }: {
  operator: Operator;
  onClose: () => void;
  onRemove: (operator: Operator) => Promise<void>;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await onRemove(operator);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not remove the operator.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal open title="Remove operator" onClose={() => { if (!busy) onClose(); }}>
      <form onSubmit={submit} className="space-y-4 p-4">
        <p className="text-sm leading-relaxed text-ink">
          Remove <strong>{operator.name}</strong> from the roster? Their model checkboxes will be cleared, and they won’t appear as an option for new Dispatch assignments. Existing assignments and shift history won’t change.
        </p>
        {error && <p role="alert" className="text-sm text-dn">{error}</p>}
        <div className="flex justify-end gap-2 border-t border-line pt-3">
          <Btn autoFocus type="button" variant="default" disabled={busy} onClick={onClose}>Cancel</Btn>
          <Btn type="submit" variant="danger" disabled={busy}>{busy ? "Removing…" : "Remove operator"}</Btn>
        </div>
      </form>
    </Modal>
  );
}
