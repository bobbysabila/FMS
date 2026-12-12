"use client";

import { useMemo, useState } from "react";
import { operatorsForModel } from "../data/operators";
import type { Machine } from "../data/machines";
import { useOperatorQualifications } from "../lib/operator-qualifications";
import { Field, SelectInput } from "./ui";

const CLEAR_OPERATOR = "__clear_operator__";

/** Both forms resolve against the latest qualified roster, even if it changed while open.
 * undefined keeps the existing assignment; null explicitly clears it. */
export function useOperatorChoice(machine: Machine) {
  const { operators, saved, status, refresh } = useOperatorQualifications();
  const [value, setValue] = useState("");
  const eligible = useMemo(
    () => status === "ready" ? operatorsForModel(machine, operators, saved) : [],
    [machine, operators, saved, status]
  );
  const operator = value === CLEAR_OPERATOR ? null : eligible.find((o) => o.id === value);
  const invalid = value !== "" && operator === undefined;
  return { machine, status, refresh, eligible, operator, value, setValue, invalid };
}

export function OperatorField({
  choice,
  current,
  onManage,
}: {
  choice: ReturnType<typeof useOperatorChoice>;
  current: string;
  onManage: () => void;
}) {
  const { machine, status, refresh, eligible, value, setValue, invalid } = choice;
  const canChoose = eligible.length > 0;
  const placeholder = current ? "Keep current operator" : status === "loading" ? "Loading operators…" :
    status === "error" ? "Operator list unavailable" : canChoose ? "Choose an operator…" : "No qualified operators";

  return (
    <div className="space-y-2">
      {current && <p className="text-sm text-mut">Current operator: <b className="text-ink">{current}</b></p>}
      <Field label="Operator">
        <SelectInput
          autoFocus={canChoose || Boolean(current)}
          disabled={!canChoose && !current}
          value={invalid ? "" : value}
          onChange={(e) => setValue(e.target.value)}
        >
          <option value="">{placeholder}</option>
          {eligible.map((operator) => (
            <option key={operator.id} value={operator.id}>
              {operator.name}{operator.idNumber ? ` · ID ${operator.idNumber}` : ""}{operator.crew ? ` · Crew ${operator.crew}` : ""}
            </option>
          ))}
          {current && <option value={CLEAR_OPERATOR}>Clear operator</option>}
        </SelectInput>
      </Field>
      {invalid && <p role="alert" className="text-xs text-dn">That operator is no longer available. Choose again.</p>}
      {status === "loading" && <p role="status" className="text-xs text-mut">Checking the operator roster…</p>}
      {status === "ready" && (
        <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1 text-xs text-mut">
          <p>
            {canChoose ? "Showing operators checked for" : "No operators are checked for"} {machine.make} {machine.model}.
          </p>
          <button type="button" onClick={onManage} className="font-semibold text-hi hover:underline">
            Manage qualifications
          </button>
        </div>
      )}
      {status === "error" && (
        <div className="flex flex-wrap items-baseline gap-2 text-xs text-mut">
          <p role="alert">Couldn’t load operator qualifications.</p>
          <button type="button" onClick={refresh} className="font-semibold text-hi hover:underline">Retry</button>
        </div>
      )}
    </div>
  );
}
