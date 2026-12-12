"use client";

import { useMemo } from "react";
import { Download } from "lucide-react";
import {
  downloadXLSX,
  useStore,
  type AdhocMonthlyEntry,
  type Machine,
  type ShiftKey,
} from "../lib/store";
import { Btn, Chip, Panel } from "./ui";

const SHIFTS: ShiftKey[] = ["day", "night"];
const NUMBER_FIELDS = [
  "startHours",
  "finishHours",
  "readyHours",
  "standbyConservationHours",
  "hoursAvailable",
  "hoursUnavailable",
  "tons",
] as const;
type NumberField = (typeof NUMBER_FIELDS)[number];
type TextField = "operator" | "location" | "department" | "comments" | "load";

type MonthlyRow = {
  key: string;
  date: string;
  machine: Machine;
  shift: ShiftKey;
};

const HEADERS = [
  { label: "Date", width: 100 },
  { label: "Asset No", width: 105 },
  { label: "Description", width: 175 },
  { label: "Start Hours", width: 64, vertical: true },
  { label: "Finish Hours", width: 64, vertical: true },
  { label: "Ready Hours", width: 64, vertical: true },
  { label: "Standby with Operator Diesel Conservation Measures", displayLabel: "Standby · Operator diesel conservation", width: 82, vertical: true },
  { label: "Hours Available", width: 72, vertical: true, tone: "available" },
  { label: "Hours Unavailable", width: 72, vertical: true, tone: "unavailable" },
  { label: "Tons", width: 76, vertical: true },
  { label: "Operator", width: 155, vertical: true },
  { label: "Location", width: 145, vertical: true },
  { label: "Department - EWERD", width: 110, vertical: true },
  { label: "Comments", width: 225 },
  { label: "LOAD", width: 72, vertical: true },
  { label: "Shift", width: 58, vertical: true },
] as const;

const rowKey = (date: string, assetId: string, shift: ShiftKey) => `${date}|${assetId}|${shift}`;
const dateLabel = (date: string) => {
  const [year, month, day] = date.split("-");
  return `${day}/${month}/${year}`;
};
const machineDescription = (machine: Machine) =>
  `${machine.make === "Caterpillar" ? "CAT" : machine.make} ${machine.model}`;
const shiftLabel = (shift: ShiftKey) => (shift === "day" ? "D" : "N");

function NumericCell({
  value,
  label,
  onChange,
}: {
  value: number | undefined;
  label: string;
  onChange: (raw: string) => void;
}) {
  return (
    <input
      type="number"
      min={0}
      step="any"
      inputMode="decimal"
      value={value ?? ""}
      aria-label={label}
      onChange={(event) => onChange(event.target.value)}
      className="w-full min-w-0 border border-transparent bg-transparent px-1.5 py-1.5 text-right font-mono text-[0.68rem] tabular-nums text-ink outline-none transition-colors hover:border-line2 focus:border-hi focus:bg-card"
    />
  );
}

function TextCell({
  value,
  label,
  onChange,
}: {
  value: string | undefined;
  label: string;
  onChange: (next: string) => void;
}) {
  return (
    <input
      type="text"
      value={value ?? ""}
      aria-label={label}
      onChange={(event) => onChange(event.target.value)}
      className="w-full min-w-0 border border-transparent bg-transparent px-1.5 py-1.5 font-sans text-[0.68rem] text-ink outline-none transition-colors hover:border-line2 focus:border-hi focus:bg-card"
    />
  );
}

export default function AdhocMonthly({ month }: { month: string }) {
  const { s, set, say } = useStore();
  const monthEntries = useMemo(() => s.adhocMonthly ?? {}, [s.adhocMonthly]);

  const machines = useMemo(() => {
    const archivedIdsWithEntries = new Set(
      Object.keys(monthEntries)
        .filter((key) => key.startsWith(`${month}-`))
        .map((key) => key.split("|")[1])
    );
    const list = [
      ...s.machines,
      ...s.archivedMachines.filter((machine) => archivedIdsWithEntries.has(machine.id)),
    ];
    const rank = (machine: Machine) => machine.type === "Excavator" ? 0 : machine.type === "Haul truck" ? 1 : 2;
    return list.sort((a, b) => rank(a) - rank(b) || a.type.localeCompare(b.type) ||
      a.id.localeCompare(b.id, undefined, { numeric: true }));
  }, [month, monthEntries, s.machines, s.archivedMachines]);

  const rows = useMemo<MonthlyRow[]>(() => {
    const [year, monthNumber] = month.split("-").map(Number);
    if (!year || !monthNumber || monthNumber < 1 || monthNumber > 12) return [];
    const dayCount = new Date(year, monthNumber, 0).getDate();
    return Array.from({ length: dayCount }, (_, index) => {
      const date = `${month}-${String(index + 1).padStart(2, "0")}`;
      return machines.flatMap((machine) => SHIFTS.map((shift) => ({
        key: rowKey(date, machine.id, shift),
        date,
        machine,
        shift,
      })));
    }).flat();
  }, [month, machines]);

  const updateNumber = (key: string, field: NumberField, raw: string) => {
    const value = raw.trim() === "" ? undefined : Number(raw);
    if (value !== undefined && (!Number.isFinite(value) || value < 0)) return;
    set((draft) => {
      draft.adhocMonthly ??= {};
      const entry = draft.adhocMonthly[key] ??= {};
      if (value === undefined) delete entry[field];
      else entry[field] = value;
    });
  };

  const updateText = (key: string, field: TextField, value: string) => {
    set((draft) => {
      draft.adhocMonthly ??= {};
      const entry = draft.adhocMonthly[key] ??= {};
      if (!value) delete entry[field];
      else entry[field] = value;
    });
  };

  const exportMonth = () => {
    const headers = HEADERS.map((header) => header.label);
    const data = rows.map((row) => {
      const entry = monthEntries[row.key] ?? {};
      return [
        dateLabel(row.date),
        row.machine.id,
        machineDescription(row.machine),
        entry.startHours ?? "",
        entry.finishHours ?? "",
        entry.readyHours ?? "",
        entry.standbyConservationHours ?? "",
        entry.hoursAvailable ?? "",
        entry.hoursUnavailable ?? "",
        entry.tons ?? "",
        entry.operator ?? "",
        entry.location ?? "",
        entry.department ?? "",
        entry.comments ?? "",
        entry.load ?? "",
        shiftLabel(row.shift),
      ];
    });
    downloadXLSX(`adhoc-monthly-${month}.xlsx`, [{ name: "Adhoc Monthly", rows: [headers, ...data] }]);
    say(`Adhoc monthly report for ${month} exported.`);
  };

  const monthName = useMemo(() => {
    const parsed = new Date(`${month}-01T00:00:00`);
    return Number.isNaN(parsed.getTime()) ? month :
      parsed.toLocaleDateString(undefined, { month: "long", year: "numeric" });
  }, [month]);

  return (
    <section role="tabpanel" aria-label="Adhoc monthly report" className="space-y-4">
      <Panel
        title="Adhoc monthly register"
        right={<Chip tone="hi">{monthName} · {rows.length} rows</Chip>}
        bodyClass="p-3 sm:p-4"
      >
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <p className="max-w-3xl font-sans text-xs leading-relaxed text-mut">
            One row is provided for every active asset, date, and day/night shift. Fields save automatically as you type; scroll horizontally for all columns.
          </p>
          <Btn type="button" onClick={exportMonth} className="shrink-0 px-3 py-2 text-xs">
            <Download aria-hidden className="size-3.5" /> Export Excel
          </Btn>
        </div>

        <div
          role="region"
          aria-label="Adhoc monthly entry table"
          tabIndex={0}
          className="max-h-[70vh] overflow-auto border border-line2 focus-visible:outline-offset-[-2px]"
        >
          <table className="w-full table-fixed border-collapse" style={{ minWidth: 1674 }}>
            <caption className="sr-only">Monthly adhoc equipment entries for {monthName}</caption>
            <colgroup>
              {HEADERS.map((header) => <col key={header.label} style={{ width: header.width }} />)}
            </colgroup>
            <thead>
              <tr>
                {HEADERS.map((header) => (
                  <th
                    key={header.label}
                    scope="col"
                    title={header.label}
                    className={`sticky top-0 z-20 border border-line2 px-1 py-2 text-center text-[0.62rem] font-bold ${
                      "tone" in header && header.tone === "available"
                        ? "bg-emerald-600 text-white"
                        : "tone" in header && header.tone === "unavailable"
                          ? "bg-red-600 text-white"
                          : "bg-[#c4c4c4] text-[#111]"
                    }`}
                    style={{ height: 112 }}
                  >
                    {"vertical" in header && header.vertical ? (
                      <span
                        className="mx-auto inline-block max-h-24 whitespace-normal break-words leading-tight"
                        style={{ writingMode: "vertical-rl", transform: "rotate(180deg)", overflowWrap: "anywhere" }}
                      >
                        {"displayLabel" in header ? header.displayLabel : header.label}
                      </span>
                    ) : (
                      <span className="block whitespace-normal leading-tight">{header.label}</span>
                    )}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((row, index) => {
                const entry = monthEntries[row.key] ?? {};
                const rowLabel = `${row.machine.id} on ${dateLabel(row.date)} (${row.shift} shift)`;
                const separatedDate = index === 0 || rows[index - 1]?.date !== row.date;
                return (
                  <tr key={row.key} className={separatedDate ? "border-t-2 border-line2" : ""}>
                    <td className="border border-line2 bg-card px-2 py-1.5 font-mono text-[0.68rem] tabular-nums text-ink">
                      {dateLabel(row.date)}
                    </td>
                    <td className="border border-line2 bg-card px-2 py-1.5 font-mono text-xs font-bold text-ink">
                      {row.machine.id}
                    </td>
                    <td className="border border-line2 bg-card px-2 py-1.5 font-sans text-xs text-ink">
                      <span title={`${row.machine.make} ${row.machine.model}`} className="block truncate">
                        {machineDescription(row.machine)}
                      </span>
                    </td>
                    {NUMBER_FIELDS.map((field, fieldIndex) => (
                      <td key={field} className="border border-line2 px-0.5 py-0.5">
                        <NumericCell
                          value={entry[field]}
                          label={`${HEADERS[fieldIndex + 3].label} for ${rowLabel}`}
                          onChange={(raw) => updateNumber(row.key, field, raw)}
                        />
                      </td>
                    ))}
                    <td className="border border-line2 px-0.5 py-0.5">
                      <TextCell value={entry.operator} label={`Operator for ${rowLabel}`} onChange={(value) => updateText(row.key, "operator", value)} />
                    </td>
                    <td className="border border-line2 px-0.5 py-0.5">
                      <TextCell value={entry.location} label={`Location for ${rowLabel}`} onChange={(value) => updateText(row.key, "location", value)} />
                    </td>
                    <td className="border border-line2 px-0.5 py-0.5">
                      <TextCell value={entry.department} label={`Department for ${rowLabel}`} onChange={(value) => updateText(row.key, "department", value)} />
                    </td>
                    <td className="border border-line2 px-0.5 py-0.5">
                      <TextCell value={entry.comments} label={`Comments for ${rowLabel}`} onChange={(value) => updateText(row.key, "comments", value)} />
                    </td>
                    <td className="border border-line2 px-0.5 py-0.5">
                      <TextCell value={entry.load} label={`Load for ${rowLabel}`} onChange={(value) => updateText(row.key, "load", value)} />
                    </td>
                    <td className="border border-line2 bg-card px-2 py-1.5 text-center font-mono text-xs font-bold text-ink">
                      {shiftLabel(row.shift)}
                    </td>
                  </tr>
                );
              })}
              {!rows.length && (
                <tr>
                  <td colSpan={HEADERS.length} className="border border-line2 px-4 py-10 text-center font-mono text-xs uppercase tracking-wider text-mut">
                    No assets are available for this month.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        <p className="mt-2 font-mono text-[0.6rem] uppercase tracking-wider text-mut">
          {machines.length} assets · Day (D) and Night (N) rows · Automatically saved with this workspace
        </p>
      </Panel>
    </section>
  );
}
