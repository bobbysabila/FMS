"use client";

import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { ChevronDown, Download, Filter, Pencil, Search, X } from "lucide-react";
import {
  downloadXLSX,
  useStoreActions,
  useStoreSelector,
  type AdhocMonthlyEntry,
  type Machine,
  type ShiftKey,
  type State,
} from "../lib/store";
import { Btn, Chip, Field, Modal, Panel, TextInput } from "./ui";

const selectAdhocState = (state: State) => ({
  machines: state.machines,
  archivedMachines: state.archivedMachines,
  adhocMonthly: state.adhocMonthly,
  adhocMonthlyMachines: state.adhocMonthlyMachines,
  adhocMonthlyStandbyHeaders: state.adhocMonthlyStandbyHeaders,
});

const SHIFTS: ShiftKey[] = ["day", "night"];
const HEADER_HEIGHT = 100;
const ROW_HEIGHT = 36;
const FALLBACK_VIRTUAL_WINDOW_ROWS = 64;
const VIRTUAL_OVERSCAN_ROWS = 12;
const NUMBER_FIELDS = [
  "startHours",
  "finishHours",
  "readyHours",
  "standbyConservationHours",
  "hoursAvailable",
  "hoursUnavailable",
] as const;
type NumberField = (typeof NUMBER_FIELDS)[number] | "tons";
type TextField = "operator" | "location" | "department" | "comments" | "load";

type MonthlyRow = {
  key: string;
  date: string;
  machine: Machine;
  shift: ShiftKey;
};

const DEFAULT_STANDBY_HEADER = "Standby with Operator Diesel Conservation Measures";
const MONTH_NAMES = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];
const monthNameOf = (month: string) => {
  const [year, monthNumber] = month.split("-");
  return MONTH_NAMES[Number(monthNumber) - 1] ? `${MONTH_NAMES[Number(monthNumber) - 1]} ${year}` : month;
};

const HEADERS = [
  { label: "Date", width: 86 },
  { label: "Asset No", width: 74 },
  { label: "Description", width: 118 },
  { label: "Shift", width: 52, vertical: true },
  { label: "Start Hours", width: 55, vertical: true },
  { label: "Finish Hours", width: 55, vertical: true },
  { label: "Ready Hours", width: 55, vertical: true },
  { key: "standby", label: DEFAULT_STANDBY_HEADER, displayLabel: "Standby with Operator", width: 70, vertical: true },
  { label: "Hours Available", width: 58, vertical: true, tone: "available" },
  { label: "Hours Unavailable", width: 66, vertical: true, tone: "unavailable" },
  { label: "LOAD", width: 56, vertical: true },
  { label: "Tons", width: 58, vertical: true },
  { label: "Operator", width: 100, vertical: true },
  { label: "Location", width: 100, vertical: true },
  { label: "Department", width: 90, vertical: true },
  { label: "Comments", width: 130 },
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
  const s = useStoreSelector(selectAdhocState);
  const { set, say } = useStoreActions();
  const monthEntries = useMemo(() => s.adhocMonthly ?? {}, [s.adhocMonthly]);
  const [machineFilterOpen, setMachineFilterOpen] = useState(false);
  const [machineQuery, setMachineQuery] = useState("");
  const machineFilterRef = useRef<HTMLDivElement>(null);
  const tableViewportRef = useRef<HTMLDivElement>(null);
  const [tableScrollTop, setTableScrollTop] = useState(0);
  const [tableViewportHeight, setTableViewportHeight] = useState(0);
  const [showStandbyHeaderEditor, setShowStandbyHeaderEditor] = useState(false);
  const [standbyHeaderDraft, setStandbyHeaderDraft] = useState(DEFAULT_STANDBY_HEADER);
  const standbyHeader = s.adhocMonthlyStandbyHeaders?.[month] ?? DEFAULT_STANDBY_HEADER;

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
  const savedSelection = s.adhocMonthlyMachines?.[month];
  const includedMachines = useMemo(() => {
    if (!savedSelection) return machines;
    const includedIds = new Set(savedSelection);
    return machines.filter((machine) => includedIds.has(machine.id));
  }, [machines, savedSelection]);
  const includedIds = useMemo(
    () => new Set(includedMachines.map((machine) => machine.id)),
    [includedMachines]
  );

  const saveMachineSelection = (nextIds: string[]) => {
    set((draft) => {
      draft.adhocMonthlyMachines ??= {};
      if (nextIds.length === machines.length) delete draft.adhocMonthlyMachines[month];
      else draft.adhocMonthlyMachines[month] = nextIds;
    });
    if (tableViewportRef.current) tableViewportRef.current.scrollTop = 0;
    setTableScrollTop(0);
  };
  const toggleMachine = (id: string, checked: boolean) => {
    const nextIds = new Set(includedMachines.map((machine) => machine.id));
    if (checked) nextIds.add(id);
    else nextIds.delete(id);
    saveMachineSelection(machines.filter((machine) => nextIds.has(machine.id)).map((machine) => machine.id));
  };
  const saveStandbyHeader = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const next = standbyHeaderDraft.trim();
    if (!next) {
      say("Enter a heading before saving.");
      return;
    }
    set((draft) => {
      draft.adhocMonthlyStandbyHeaders ??= {};
      if (next === DEFAULT_STANDBY_HEADER) delete draft.adhocMonthlyStandbyHeaders[month];
      else draft.adhocMonthlyStandbyHeaders[month] = next;
    });
    setShowStandbyHeaderEditor(false);
    say(`Standby heading saved for ${monthName}.`);
  };
  const resetStandbyHeader = () => {
    set((draft) => {
      if (draft.adhocMonthlyStandbyHeaders) delete draft.adhocMonthlyStandbyHeaders[month];
    });
    setShowStandbyHeaderEditor(false);
    setStandbyHeaderDraft(DEFAULT_STANDBY_HEADER);
    say(`Standby heading reset for ${monthName}.`);
  };
  const filteredMachines = useMemo(() => {
    const query = machineQuery.trim().toLowerCase();
    if (!query) return machines;
    return machines.filter((machine) =>
      `${machine.id} ${machine.make} ${machine.model}`.toLowerCase().includes(query)
    );
  }, [machineQuery, machines]);

  useEffect(() => {
    if (!machineFilterOpen) return;
    const closeOnOutsidePointer = (event: PointerEvent) => {
      if (!machineFilterRef.current?.contains(event.target as Node)) setMachineFilterOpen(false);
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      setMachineFilterOpen(false);
      machineFilterRef.current?.querySelector<HTMLButtonElement>("[data-machine-filter-trigger]")?.focus();
    };
    document.addEventListener("pointerdown", closeOnOutsidePointer);
    window.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("pointerdown", closeOnOutsidePointer);
      window.removeEventListener("keydown", closeOnEscape);
    };
  }, [machineFilterOpen]);

  useEffect(() => {
    const viewport = tableViewportRef.current;
    if (!viewport || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(([entry]) => {
      setTableViewportHeight(entry.contentRect.height);
    });
    observer.observe(viewport);
    return () => observer.disconnect();
  }, []);

  const rows = useMemo<MonthlyRow[]>(() => {
    const [year, monthNumber] = month.split("-").map(Number);
    if (!year || !monthNumber || monthNumber < 1 || monthNumber > 12) return [];
    const dayCount = new Date(year, monthNumber, 0).getDate();
    return Array.from({ length: dayCount }, (_, index) => {
      const date = `${month}-${String(index + 1).padStart(2, "0")}`;
      return includedMachines.flatMap((machine) => SHIFTS.map((shift) => ({
        key: rowKey(date, machine.id, shift),
        date,
        machine,
        shift,
      })));
    }).flat();
  }, [month, includedMachines]);

  const firstVisibleRow = Math.floor(Math.max(0, tableScrollTop - HEADER_HEIGHT) / ROW_HEIGHT);
  const virtualWindowRows = tableViewportHeight > 0
    ? Math.ceil(tableViewportHeight / ROW_HEIGHT) + VIRTUAL_OVERSCAN_ROWS * 2
    : FALLBACK_VIRTUAL_WINDOW_ROWS;
  const maxStart = Math.max(0, rows.length - virtualWindowRows);
  const startIndex = Math.min(maxStart, Math.max(0, firstVisibleRow - VIRTUAL_OVERSCAN_ROWS));
  const endIndex = Math.min(rows.length, startIndex + virtualWindowRows);
  const visibleRows = rows.slice(startIndex, endIndex);
  const topSpacerHeight = startIndex * ROW_HEIGHT;
  const bottomSpacerHeight = (rows.length - endIndex) * ROW_HEIGHT;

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
    const headers = HEADERS.map((header) =>
      "key" in header && header.key === "standby" ? standbyHeader : header.label
    );
    const data = rows.map((row) => {
      const entry = monthEntries[row.key] ?? {};
      return [
        dateLabel(row.date),
        row.machine.id,
        machineDescription(row.machine),
        shiftLabel(row.shift),
        entry.startHours ?? "",
        entry.finishHours ?? "",
        entry.readyHours ?? "",
        entry.standbyConservationHours ?? "",
        entry.hoursAvailable ?? "",
        entry.hoursUnavailable ?? "",
        entry.load ?? "",
        entry.tons ?? "",
        entry.operator ?? "",
        entry.location ?? "",
        entry.department ?? "",
        entry.comments ?? "",
      ];
    });
    downloadXLSX(`adhoc-monthly-${month}.xlsx`, [{ name: "Adhoc Monthly", rows: [headers, ...data] }]);
    say(`Adhoc monthly report for ${month} exported.`);
  };

  const monthName = monthNameOf(month);

  return (
    <section role="tabpanel" aria-label="Adhoc monthly report" className="space-y-4">
      <Panel
        title="Adhoc monthly register"
        right={<Chip tone="hi">{monthName} · {rows.length} rows</Chip>}
        className="!overflow-visible"
        bodyClass="p-3 sm:p-4"
      >
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <div ref={machineFilterRef} className="relative z-30">
              <Btn
                type="button"
                data-machine-filter-trigger
                aria-label={`Filter machines; ${includedMachines.length} of ${machines.length} selected`}
                aria-haspopup="dialog"
                aria-expanded={machineFilterOpen}
                aria-controls="adhoc-machine-filter"
                onClick={() => {
                  if (machineFilterOpen) setMachineFilterOpen(false);
                  else {
                    setMachineQuery("");
                    setMachineFilterOpen(true);
                  }
                }}
                className="shrink-0 px-3 py-2 text-xs"
              >
                <Filter aria-hidden className="size-3.5" />
                Machines
                <span className="rounded bg-bg/60 px-1.5 py-0.5 font-mono text-[0.6rem]">{includedMachines.length}/{machines.length}</span>
                <ChevronDown aria-hidden className={`size-3.5 transition-transform ${machineFilterOpen ? "rotate-180" : ""}`} />
              </Btn>
              {machineFilterOpen && (
                <div
                  id="adhoc-machine-filter"
                  role="dialog"
                  aria-label="Filter machines"
                  className="absolute left-0 top-full z-50 mt-2 overflow-hidden rounded-lg border border-line2 bg-card shadow-[var(--shadow)]"
                  style={{ width: "min(22rem, calc(100vw - 3rem))" }}
                >
                  <div className="flex items-center justify-between border-b border-line px-3 py-2.5">
                    <div>
                      <p className="font-sans text-xs font-bold text-ink">Filter machines</p>
                      <p className="mt-0.5 font-mono text-[0.6rem] text-mut">{includedMachines.length} of {machines.length} selected</p>
                    </div>
                    <button
                      type="button"
                      aria-label="Close machine filter"
                      onClick={() => setMachineFilterOpen(false)}
                      className="grid size-7 place-items-center rounded text-mut hover:bg-tint hover:text-ink"
                    >
                      <X aria-hidden className="size-3.5" />
                    </button>
                  </div>
                  <label className="relative block px-3 py-2">
                    <Search aria-hidden className="pointer-events-none absolute left-5 top-1/2 size-3.5 -translate-y-1/2 text-mut" />
                    <input
                      type="search"
                      aria-label="Search machines"
                      placeholder="Search asset or model"
                      value={machineQuery}
                      onChange={(event) => setMachineQuery(event.target.value)}
                      className="w-full rounded border border-line bg-bg py-2 pl-8 pr-2 font-sans text-xs text-ink outline-none focus:border-hi"
                    />
                  </label>
                  <div className="flex items-center justify-between border-y border-line px-3 py-1.5">
                    <div className="flex gap-3">
                      <button type="button" disabled={includedMachines.length === machines.length} onClick={() => saveMachineSelection(machines.map((machine) => machine.id))} className="font-sans text-[0.68rem] font-semibold text-hi hover:underline disabled:opacity-40">Select all</button>
                      <button type="button" disabled={includedMachines.length === 0} onClick={() => saveMachineSelection([])} className="font-sans text-[0.68rem] font-semibold text-hi hover:underline disabled:opacity-40">Clear all</button>
                    </div>
                    <span className="font-mono text-[0.58rem] text-mut">{filteredMachines.length} assets</span>
                  </div>
                  <div className="max-h-60 overflow-y-auto py-1">
                    {filteredMachines.map((machine) => (
                      <label key={machine.id} title={`${machine.make} ${machine.model}`} className="flex cursor-pointer items-center gap-2 px-3 py-2 font-sans text-xs text-ink transition-colors hover:bg-tint">
                        <input
                          type="checkbox"
                          aria-label={`Include ${machine.id} in Adhoc monthly`}
                          checked={includedIds.has(machine.id)}
                          onChange={(event) => toggleMachine(machine.id, event.target.checked)}
                          className="size-3.5 shrink-0 accent-orange"
                        />
                        <span className="min-w-0 truncate font-mono font-bold">{machine.id}</span>
                        <span className="min-w-0 truncate text-mut">{machine.make === "Caterpillar" ? "CAT" : machine.make} {machine.model}</span>
                      </label>
                    ))}
                    {!filteredMachines.length && <p className="px-3 py-5 text-center font-sans text-xs text-mut">No machines match this search.</p>}
                  </div>
                  <div className="flex items-center justify-between border-t border-line px-3 py-2">
                    <span className="font-mono text-[0.58rem] text-mut">Changes apply immediately</span>
                    <button type="button" onClick={() => setMachineFilterOpen(false)} className="rounded bg-hi px-3 py-1.5 font-sans text-xs font-bold text-hi-ink">Done</button>
                  </div>
                </div>
              )}
            </div>
            <p className="font-sans text-xs leading-relaxed text-mut">Filter assets for {monthName}; unchecked assets keep their saved entries.</p>
          </div>
          <Btn type="button" onClick={exportMonth} className="shrink-0 px-3 py-2 text-xs">
            <Download aria-hidden className="size-3.5" /> Export Excel
          </Btn>
        </div>

        <div
          ref={tableViewportRef}
          role="region"
          aria-label="Adhoc monthly entry table"
          tabIndex={0}
          onScroll={(event) => setTableScrollTop(event.currentTarget.scrollTop)}
          className="max-h-[70vh] overflow-auto border border-line2 focus-visible:outline-offset-[-2px]"
        >
          <table aria-rowcount={rows.length ? rows.length + 1 : 2} className="w-full table-fixed border-collapse" style={{ minWidth: 1223 }}>
            <caption className="sr-only">Monthly adhoc equipment entries for {monthName}</caption>
            <colgroup>
              {HEADERS.map((header) => <col key={header.label} style={{ width: header.width }} />)}
            </colgroup>
            <thead>
              <tr aria-rowindex={1} style={{ height: HEADER_HEIGHT }}>
                {HEADERS.map((header) => {
                  const isStandbyHeader = "key" in header && header.key === "standby";
                  const isVertical = "vertical" in header && header.vertical;
                  const heading = isStandbyHeader ? standbyHeader : header.label;
                  const visibleHeading = isStandbyHeader && standbyHeader === DEFAULT_STANDBY_HEADER && "displayLabel" in header
                    ? header.displayLabel
                    : heading;
                  const headerSurface = "tone" in header && header.tone === "available"
                    ? "bg-emerald-600 text-white"
                    : "tone" in header && header.tone === "unavailable"
                      ? "bg-red-600 text-white"
                      : "bg-card text-mut";
                  return (
                    <th
                      key={header.label}
                      scope="col"
                      title={heading}
                      className={`sticky top-0 z-20 whitespace-normal border border-line2 px-1 py-2 text-center align-middle font-mono text-[0.625rem] font-normal uppercase leading-tight tracking-[0.12em] ${headerSurface} ${isStandbyHeader ? "relative" : ""}`}
                      style={{ height: HEADER_HEIGHT }}
                    >
                      {isVertical ? (
                        <span
                          className="mx-auto inline-block max-h-[84px] whitespace-normal break-words leading-tight"
                          style={{ writingMode: "vertical-rl", textOrientation: "mixed", overflowWrap: "anywhere" }}
                        >
                          {visibleHeading}
                        </span>
                      ) : (
                        <span className="block whitespace-normal leading-tight">{visibleHeading}</span>
                      )}
                      {isStandbyHeader && (
                        <button
                          type="button"
                          aria-label="Edit standby header"
                          title="Edit standby column header"
                          onClick={() => {
                            setStandbyHeaderDraft(standbyHeader);
                            setShowStandbyHeaderEditor(true);
                          }}
                          className="absolute bottom-1 right-1 grid size-5 place-items-center rounded bg-card/80 text-mut transition-colors hover:text-hi focus-visible:outline focus-visible:outline-hi"
                        >
                          <Pencil aria-hidden className="size-3" />
                        </button>
                      )}
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody>
              {topSpacerHeight > 0 && (
                <tr aria-hidden style={{ height: topSpacerHeight }}>
                  <td colSpan={HEADERS.length} style={{ height: topSpacerHeight, padding: 0, border: 0 }} />
                </tr>
              )}
              {visibleRows.map((row, visibleIndex) => {
                const index = startIndex + visibleIndex;
                const entry = monthEntries[row.key] ?? {};
                const rowLabel = `${row.machine.id} on ${dateLabel(row.date)} (${row.shift} shift)`;
                const separatedDate = index === 0 || rows[index - 1]?.date !== row.date;
                return (
                  <tr key={row.key} aria-rowindex={index + 2} style={{ height: ROW_HEIGHT }} className={separatedDate ? "border-t-2 border-line2" : ""}>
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
                    <td className="border border-line2 bg-card px-2 py-1.5 text-center font-mono text-xs font-bold text-ink">
                      {shiftLabel(row.shift)}
                    </td>
                    {NUMBER_FIELDS.map((field, fieldIndex) => (
                      <td key={field} className="border border-line2 px-0.5 py-0.5">
                        <NumericCell
                          value={entry[field]}
                          label={`${HEADERS[fieldIndex + 4].label} for ${rowLabel}`}
                          onChange={(raw) => updateNumber(row.key, field, raw)}
                        />
                      </td>
                    ))}
                    <td className="border border-line2 px-0.5 py-0.5">
                      <TextCell value={entry.load} label={`Load for ${rowLabel}`} onChange={(value) => updateText(row.key, "load", value)} />
                    </td>
                    <td className="border border-line2 px-0.5 py-0.5">
                      <NumericCell value={entry.tons} label={`Tons for ${rowLabel}`} onChange={(raw) => updateNumber(row.key, "tons", raw)} />
                    </td>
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
                  </tr>
                );
              })}
              {bottomSpacerHeight > 0 && (
                <tr aria-hidden style={{ height: bottomSpacerHeight }}>
                  <td colSpan={HEADERS.length} style={{ height: bottomSpacerHeight, padding: 0, border: 0 }} />
                </tr>
              )}
              {!rows.length && (
                <tr aria-rowindex={2}>
                  <td colSpan={HEADERS.length} className="border border-line2 px-4 py-10 text-center font-mono text-xs uppercase tracking-wider text-mut">
                    {machines.length ? "No assets selected for this month. Tick one or more machines above." : "No assets are available in the fleet."}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        <p className="mt-2 font-mono text-[0.6rem] uppercase tracking-wider text-mut">
          {includedMachines.length} included of {machines.length} assets · Day (D) and Night (N) rows · Automatically saved with this workspace
        </p>
      </Panel>
      <Modal
        open={showStandbyHeaderEditor}
        onClose={() => setShowStandbyHeaderEditor(false)}
        title="Edit standby column header"
      >
        <form onSubmit={saveStandbyHeader} className="space-y-4 p-4">
          <Field label="Standby column heading" hint={`This custom heading is saved for ${monthName} only.`}>
            <TextInput
              autoFocus
              maxLength={60}
              aria-label="Standby column heading"
              value={standbyHeaderDraft}
              onChange={(event) => setStandbyHeaderDraft(event.target.value)}
            />
          </Field>
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line pt-3">
            <Btn type="button" variant="ghost" onClick={resetStandbyHeader} disabled={standbyHeader === DEFAULT_STANDBY_HEADER} className="!px-3 !py-2 text-xs">
              Reset to default
            </Btn>
            <div className="flex gap-2">
              <Btn type="button" variant="ghost" onClick={() => setShowStandbyHeaderEditor(false)} className="!px-3 !py-2 text-xs">
                Cancel
              </Btn>
              <Btn type="submit" variant="hi" disabled={!standbyHeaderDraft.trim()} className="!px-3 !py-2 text-xs">
                Save heading
              </Btn>
            </div>
          </div>
        </form>
      </Modal>
    </section>
  );
}
