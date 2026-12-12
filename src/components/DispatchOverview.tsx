import type { ReactNode } from "react";
import { PLURAL } from "../data/ffp";
import type { dispatchSummary } from "../lib/dispatch-summary";
import { Chip, MachineIcon } from "./ui";

export function DispatchOverview({ summary, children }: {
  summary: ReturnType<typeof dispatchSummary>;
  children: ReactNode;
}) {
  const { types, unitCount, dumps, truckCount, unassigned } = summary;
  const locations = [...dumps, ...(unassigned.length ? [{ name: "No dump set", trucks: unassigned }] : [])];

  return (
    <div className="@container mb-4 rounded-xl border border-line bg-card px-4 py-3 shadow-[var(--shadow)]">
      <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-4 gap-y-3 @min-[58rem]:grid-cols-[minmax(0,1fr)_minmax(0,1.16fr)_auto]">
        <section className="contents @min-[58rem]:block" aria-label="On shift by type and model">
          <header className="flex flex-wrap items-center gap-2">
            <h2 className="font-display text-sm font-bold tracking-tight">On shift</h2>
            <Chip>{unitCount} {unitCount === 1 ? "unit" : "units"}</Chip>
          </header>
          <ul className="col-span-full row-start-2 space-y-1.5 @min-[58rem]:mt-2">
            {types.map(({ type, models, count }) => (
              <li key={type} className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
                <span className="flex w-28 items-center gap-1.5 font-bold">
                  <MachineIcon type={type} className="size-4 shrink-0 text-mut" />
                  {count} {count === 1 ? type : PLURAL[type]}
                </span>
                <span className="flex min-w-0 flex-1 flex-wrap gap-x-3 gap-y-1">
                  {models.map(({ make, model, ids }) => (
                    <span key={ids[0]} title={`${make} ${model} · ${ids.join(", ")}`} className="font-mono text-[0.68rem] text-mut [overflow-wrap:anywhere]">
                      {model} <b className="text-ink">×{ids.length}</b>
                    </span>
                  ))}
                </span>
              </li>
            ))}
            {!unitCount && <li className="text-xs text-mut">Add a machine from the tray to start.</li>}
          </ul>
        </section>

        <section aria-label="Dump assignments" className="col-span-full min-w-0 border-t border-line pt-3 @min-[58rem]:col-span-1 @min-[58rem]:border-t-0 @min-[58rem]:border-l @min-[58rem]:pt-0 @min-[58rem]:pl-4">
          <header className="mb-2 flex flex-wrap items-center gap-2">
            <h2 className="font-display text-sm font-bold tracking-tight">Dump assignments</h2>
            <Chip tone={unassigned.length ? "dl" : "neutral"}>{truckCount - unassigned.length} / {truckCount} trucks assigned</Chip>
          </header>
          <div className="flex flex-wrap gap-1.5">
            {locations.map(({ name, trucks }) => (
              <div
                key={trucks[0]}
                role="group"
                aria-label={trucks === unassigned ? "Trucks without a dump" : `${name} dump assignments`}
                className="flex min-w-0 items-center gap-2 rounded-lg border border-line bg-tint/60 px-2 py-1.5"
              >
                <b className={`font-mono text-sm tabular-nums ${trucks === unassigned ? "text-dl" : "text-sb"}`}>
                  {trucks.length}<span className="sr-only"> {trucks.length === 1 ? "truck" : "trucks"}</span>
                </b>
                <div className="min-w-0">
                  <p className="text-xs font-semibold [overflow-wrap:anywhere]">{name}</p>
                  <p className="font-mono text-[0.6rem] text-mut [overflow-wrap:anywhere]">{trucks.join(", ")}</p>
                </div>
              </div>
            ))}
            {!truckCount && <p className="text-xs text-mut">No haul trucks on this shift.</p>}
          </div>
        </section>
        <div className="col-start-2 row-start-1 self-center @min-[58rem]:col-start-3">{children}</div>
      </div>
    </div>
  );
}
