"use client";

import { useState } from "react";
import { MessageSquare, Pencil, RotateCcw, UserPlus } from "lucide-react";
import { CODE, clock, fmt } from "../data/ffp";
import type { Operator } from "../data/operators";
import { logOperatorPeriods } from "../lib/equipment-log";
import { useOperatorQualifications } from "../lib/operator-qualifications";
import type { Ev, Machine, OperatorStamp, ReportLog, ReportRow } from "../lib/store";
import { OperatorField, useOperatorChoice } from "./OperatorField";
import { Btn, Chip, CodeDot, Modal, Panel, inputCls } from "./ui";

function OperatorDialog({
  machine, current, interval, onClose, onSave, onManage,
}: {
  machine: Machine;
  current: string;
  interval: string;
  onClose: () => void;
  onSave: (operator: Operator | null) => void;
  onManage: () => void;
}) {
  const choice = useOperatorChoice(machine);
  return (
    <Modal open onClose={onClose} title={`${machine.id} — ${current ? "Edit" : "Select"} operator`}>
      <form className="space-y-4 p-4" onSubmit={(e) => {
        e.preventDefault();
        if (choice.operator !== undefined) onSave(choice.operator);
      }}>
        <p className="text-sm text-mut">
          Changes apply to <b className="font-mono text-ink">{interval}</b> in this equipment log only.
          Dispatch history stays unchanged.
        </p>
        <OperatorField choice={choice} current={current} onManage={onManage} />
        <div className="flex justify-end gap-2 border-t border-line pt-3">
          <Btn type="button" variant="ghost" onClick={onClose}>Cancel</Btn>
          <Btn type="submit" variant="hi" disabled={choice.operator === undefined}>Save operator</Btn>
        </div>
      </form>
    </Modal>
  );
}

export function ReportOperators({
  machine, stamps, report, start, end, onChange, onManage,
}: {
  machine: Machine;
  stamps: OperatorStamp[];
  report?: ReportLog;
  start: number;
  end: number;
  onChange: (key: string, operator: Operator | null | undefined) => void;
  onManage: () => void;
}) {
  const { operators, refresh } = useOperatorQualifications();
  const [editing, setEditing] = useState<string | null>(null);
  const periods = logOperatorPeriods(stamps, operators, report, start, end);
  const selected = periods.find((p) => p.key === editing);

  return (
    <>
      <ul className="space-y-1.5">
        {periods.map(({ key, operator, original, edited, from, to }) => (
          <li key={key} className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-lg border border-line bg-tint px-3 py-2">
            {operator ? (
              <>
                <b className="text-sm text-ink">{operator.name}</b>
                <span className="font-mono text-[0.65rem] text-mut">ID {operator.idNumber || "—"}</span>
                <span className="font-mono text-[0.65rem] text-mut">Crew {operator.crew || "—"}</span>
              </>
            ) : <span className="text-sm text-mut">Not assigned</span>}
            {edited && <Chip tone="hi">{original ? "Edited" : "Log only"}</Chip>}
            <span className="ml-auto font-mono text-[0.68rem] tabular-nums text-mut">{clock(from)}–{clock(to)}</span>
            <div className="no-print flex items-center gap-3">
              {edited && original && (
                <button
                  type="button"
                  onClick={() => onChange(key, undefined)}
                  title={`Restore ${original.name}`}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-mut hover:text-ink"
                >
                  <RotateCcw className="size-3.5" /> Restore original
                </button>
              )}
              <button
                type="button"
                aria-haspopup="dialog"
                aria-label={`${operator ? `Edit operator ${operator.name}` : "Select operator"} for ${machine.id} at ${clock(from)}`}
                onClick={() => { refresh(); setEditing(key); }}
                className="inline-flex items-center gap-1.5 rounded-md border border-line2 bg-card px-3 py-1.5 text-xs font-bold text-ink transition-colors hover:border-hi hover:text-hi"
              >
                {operator ? <><Pencil className="size-3.5" /> Edit</> : <><UserPlus className="size-3.5" /> Select operator</>}
              </button>
            </div>
          </li>
        ))}
      </ul>
      {selected && (
        <OperatorDialog
          machine={machine}
          current={selected.operator?.name ?? ""}
          interval={`${clock(selected.from)}–${clock(selected.to)}`}
          onClose={() => setEditing(null)}
          onSave={(operator) => {
            onChange(selected.key, operator ?? (selected.original ? null : undefined));
            setEditing(null);
          }}
          onManage={onManage}
        />
      )}
    </>
  );
}

export function ActivityComments({ rows, events, comments, onChange }: {
  rows: ReportRow[];
  events: Ev[];
  comments?: Record<string, string>;
  onChange: (rowId: string, text: string) => void;
}) {
  // A time-grid row groups multiple events with the same code. Keep their individual
  // notes visible even after someone edits the grid or removes the matching row.
  const notes = events.filter((e) => e.comment && CODE[e.c]);
  return (
    <Panel title="Activity comments" right={<Chip>{rows.length} {rows.length === 1 ? "activity" : "activities"}</Chip>} bodyClass="px-4 pb-3">
      {notes.length > 0 && (
        <div className="mb-4 rounded-lg border border-line bg-tint/50 px-3 py-2">
          <h3 className="flex items-center gap-1.5 pb-1 text-xs font-bold text-mut"><MessageSquare className="size-3.5" /> Dispatch comments</h3>
          {notes.map((e, i) => (
            <div key={`${e.t}-${i}`} className="grid items-baseline gap-1 py-1.5 sm:grid-cols-[minmax(14rem,30%)_1fr] sm:gap-4">
              <span className="flex items-center gap-2 text-xs">
                <time className="font-mono text-mut">{clock(e.t)}</time>
                <CodeDot cat={CODE[e.c].cat} /><b>{e.c}</b> {CODE[e.c].d}
              </span>
              <p className="whitespace-pre-wrap text-sm [overflow-wrap:anywhere]">{e.comment}</p>
            </div>
          ))}
        </div>
      )}
      <ul className="divide-y divide-line">
        {rows.map((row, i) => {
          const code = row.code != null ? CODE[row.code] : undefined;
          const text = comments?.[row.id] ?? "";
          return (
            <li key={row.id}>
              <label className="grid items-center gap-2 py-2.5 sm:grid-cols-[minmax(14rem,30%)_1fr] sm:gap-4">
                <span className="flex flex-wrap items-center gap-2 text-xs font-bold text-ink">
                  {code ? <><CodeDot cat={code.cat} /><b className="font-mono">{code.code}</b> {code.d}</> : "No activity selected"}
                  <span className="font-mono text-[0.65rem] font-normal text-mut">{fmt(row.cells.filter(Boolean).length * 0.25, 2)} h</span>
                </span>
                <textarea
                  aria-label={`Comment for activity ${i + 1}: ${code ? `${code.code} ${code.d}` : "no activity"}`}
                  className={`${inputCls} no-print min-h-11 resize-y [field-sizing:content]`}
                  rows={1}
                  value={text}
                  onChange={(e) => onChange(row.id, e.target.value)}
                  placeholder="Add a comment…"
                />
                <span className="hidden whitespace-pre-wrap text-sm [overflow-wrap:anywhere] print:block">{text || "—"}</span>
              </label>
            </li>
          );
        })}
      </ul>
      {!rows.length && <p className="pb-2 text-sm text-mut">Add an activity to the time grid to comment on it.</p>}
    </Panel>
  );
}
