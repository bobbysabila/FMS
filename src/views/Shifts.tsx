"use client";

import { useMemo, useState } from "react";
import { downloadXLSX, shiftModel, useStoreActions, useStoreSelector, useTick, type State } from "../lib/store";
import { dl, fmt, pct1 } from "../data/ffp";
import { Btn, Chip, Empty, PageHead, Panel, type Route } from "../components/ui";
import { Timeline } from "../components/ShiftBits";
import { dispatchNav } from "../lib/nav";
import { ChevronDown, ChevronUp, Download, Radio, Trash2 } from "lucide-react";

const selectShiftsState = (state: State) => ({
  archivedMachines: state.archivedMachines,
  dayStart: state.dayStart,
  machines: state.machines,
  shifts: state.shifts,
});

export default function Shifts({ go }: { go: (r: Route) => void }) {
  const s = useStoreSelector(selectShiftsState);
  const { set, say } = useStoreActions();
  const [open, setOpen] = useState<string | null>(null);
  const list = useMemo(() => Object.values(s.shifts).sort((a, b) => b.start - a.start), [s.shifts]);
  const now = useTick(1000, list.some((shift) => shift.state === "live"));

  const remove = (key: string) => {
    set((d) => delete d.shifts[key]);
    say("Shift deleted.");
  };

  const exportAll = () =>
    downloadXLSX("all-shifts.xlsx", [
      {
        name: "All Shifts",
        rows: [
          ["Date", "Shift", "State", "Units", "Availability %", "Utilisation %", "Production %", "Est. fuel L"],
          ...list.map((r) => {
            const m = shiftModel(s, r, r.end ?? now);
            return [
              r.date,
              r.shift,
              r.state,
              m.units.length,
              pct1(m.K.avail),
              pct1(m.K.util),
              pct1(m.K.prod),
              Math.round(m.fuel),
            ];
          }),
        ],
      },
    ]);

  return (
    <div>
      <PageHead
        kicker="(Every saved dispatch)"
        title="Shifts"
        right={
          <>
            <Chip>{list.length} on file</Chip>
            <Btn onClick={exportAll} disabled={!list.length}>
              <Download className="size-3.5" /> Export all
            </Btn>
          </>
        }
      />

      {!list.length ? (
        <Empty
          title="No shifts saved yet"
          hint="Run a shift in Dispatch — machines, status codes, operators and locations are saved here automatically."
          action={
            <Btn variant="hi" onClick={() => go("disp")}>
              Open dispatch
            </Btn>
          }
        />
      ) : (
        <div className="space-y-3">
          {list.map((r) => {
            const key = r.date + "|" + r.shift;
            const m = shiftModel(s, r, r.end ?? now);
            const isOpen = open === key;
            return (
              <section key={key} className="border border-line bg-card shadow-[var(--shadow)]">
                <div className="flex flex-wrap items-center gap-x-6 gap-y-3 p-4">
                  <button
                    onClick={() => setOpen(isOpen ? null : key)}
                    className="flex items-center gap-3 text-left"
                  >
                    <span className="text-mut transition-colors hover:text-hi">
                      {isOpen ? <ChevronUp className="size-4" /> : <ChevronDown className="size-4" />}
                    </span>
                    <span>
                      <b className="block font-display text-lg font-extrabold uppercase tracking-tight text-ink [font-stretch:115%]">
                        {r.shift} shift
                      </b>
                      <span className="font-mono text-[0.65rem] uppercase tracking-wider text-mut">
                        {dl(r.date, { weekday: "short", day: "numeric", month: "short", year: "numeric" })}
                      </span>
                    </span>
                  </button>

                  <Chip tone={r.state === "live" ? "dl" : "neutral"}>
                    {r.state === "live" && <Radio className="size-3 blip" />}
                    {r.state}
                  </Chip>

                  <div className="grid flex-1 grid-cols-2 gap-x-6 gap-y-2 sm:grid-cols-4">
                    {[
                      ["Units", String(m.units.length)],
                      ["Avail.", pct1(m.K.avail)],
                      ["Util.", pct1(m.K.util)],
                      ["Est. fuel", fmt(m.fuel) + " L"],
                    ].map(([l, v]) => (
                      <div key={l}>
                        <p className="font-mono text-[0.58rem] uppercase tracking-wider text-mut">{l}</p>
                        <p className="font-mono text-sm font-bold tabular-nums text-ink">{v}</p>
                      </div>
                    ))}
                  </div>

                  <div className="flex items-center gap-2">
                    <Btn
                      onClick={() => {
                        dispatchNav.date = r.date;
                        dispatchNav.shift = r.shift;
                        go("disp");
                      }}
                    >
                      Open in dispatch
                    </Btn>
                    {r.state !== "live" && (
                      <button
                        onClick={() => remove(key)}
                        aria-label="Delete shift"
                        className="border border-line2 p-2 text-mut transition-colors hover:border-dn hover:text-dn"
                      >
                        <Trash2 className="size-3.5" />
                      </button>
                    )}
                  </div>
                </div>

                {isOpen && (
                  <div className="rise space-y-4 border-t border-line p-4">
                    <div className="overflow-x-auto">
                      <table className="tbl min-w-[720px]">
                        <thead>
                          <tr>
                            <th>Unit</th>
                            <th>Type</th>
                            <th>Operator</th>
                            <th>Excavator</th>
                            <th>Location / dump</th>
                            <th className="n">Ready h</th>
                            <th className="n">Delay h</th>
                            <th className="n">Standby h</th>
                            <th className="n">Down h</th>
                            <th className="n">Est. fuel</th>
                          </tr>
                        </thead>
                        <tbody>
                          {m.units.map((u) => (
                            <tr key={u.id}>
                              <td className="font-mono text-xs font-bold">{u.id}</td>
                              <td className="text-mut">{u.m.type}</td>
                              <td>{u.op || "—"}</td>
                              <td className="font-mono text-xs">{u.exc || "—"}</td>
                              <td className="text-mut">{u.place || "—"}</td>
                              <td className="n tabular-nums">{fmt(u.M.ot / 3600000, 1)}</td>
                              <td className="n tabular-nums">{fmt(u.M.od / 3600000, 1)}</td>
                              <td className="n tabular-nums">{fmt(u.M.os / 3600000, 1)}</td>
                              <td className="n tabular-nums">{fmt(u.M.dn / 3600000, 1)}</td>
                              <td className="n tabular-nums">{fmt(u.fuel)}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>

                    <Panel title="Timeline">
                      <Timeline rec={r} now={r.end ?? now} />
                    </Panel>
                  </div>
                )}
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
}
