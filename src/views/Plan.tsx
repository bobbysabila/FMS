"use client";

import { useEffect, useState } from "react";
import {
  defaultPlan,
  downloadXLSX,
  planCalc,
  planSuggestions,
  printReport,
  useStoreActions,
  useStoreSelector,
  useFleetActions,
  type PlanMode,
  type State,
} from "../lib/store";
import { addDays, dl, fmt, todayStr } from "../data/ffp";
import { MACHINE_PRIORITIES, isMachinePriority } from "../data/machines";
import {
  Bar,
  Btn,
  Chip,
  Empty,
  Field,
  Kpi,
  MachineIcon,
  PageHead,
  Panel,
  Segmented,
  SelectInput,
  TextInput,
  TYPE_COLORS,
  type Route,
} from "../components/ui";
import {
  Calendar,
  ChevronLeft,
  ChevronRight,
  Download,
  Plus,
  Printer,
  Trash2,
  Wand2,
} from "lucide-react";

const selectPlanState = (state: State) => ({
  archivedMachines: state.archivedMachines,
  date: state.date,
  machines: state.machines,
  plans: state.plans,
});

export default function Plan({ go }: { go: (r: Route) => void }) {
  const s = useStoreSelector(selectPlanState);
  const { set, say } = useStoreActions();
  const fleet = useFleetActions();
  const date = s.date;
  const [addId, setAddId] = useState("");

  useEffect(() => {
    if (!s.plans[date])
      set((d) => {
        if (!d.plans[date]) d.plans[date] = defaultPlan();
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [date]);

  const c = planCalc(s, date);
  const tips = planSuggestions(c);

  const upd = (fn: (p: NonNullable<(typeof s.plans)[string]>) => void) =>
    set((d) => {
      if (!d.plans[date]) d.plans[date] = defaultPlan();
      fn(d.plans[date]);
    });

  const changeMode = (m: PlanMode) => {
    const cur = planCalc(s, date);
    upd((p) => {
      if (m === "manual") {
        const hours: Record<string, { day: number; night: number }> = {};
        cur.rows.forEach((r) => (hours[r.m.id] = { day: r.day, night: r.night }));
        p.hours = hours;
        p.mode = "manual";
      } else {
        p.mode = m;
      }
    });
  };

  const inPlan = new Set(c.p.ids);
  const candidates = s.machines.filter((m) => !inPlan.has(m.id));
  const availableId = candidates.some((m) => m.id === addId) ? addId : "";
  const archivedIds = new Set(s.archivedMachines.map((m) => m.id));

  const addAllMachines = () => upd((p) => { p.ids = [...new Set([...p.ids, ...s.machines.map((m) => m.id)])]; });
  const addMachine = (id: string) => {
    if (!candidates.some((m) => m.id === id)) return;
    upd((p) => { if (!p.ids.includes(id)) p.ids.push(id); });
    setAddId("");
    say(`${id} added to the ${dl(date)} plan.`);
  };

  const exportXls = () =>
    downloadXLSX(`fuel-plan-${date}.xlsx`, [
      {
        name: "Fuel Plan",
        rows: [
          [
            "Fleet no.",
            "Machine",
            "Type",
            "L/hr",
            "Priority",
            "Day hr",
            "Night hr",
            "Day L",
            "Night L",
            "Total L",
          ],
          ...c.rows.map((r) => [
            r.m.id,
            `${r.m.make} ${r.m.model}`,
            r.m.type,
            r.m.rate,
            r.m.priority,
            r.day.toFixed(1),
            r.night.toFixed(1),
            Math.round(r.fd),
            Math.round(r.fn),
            Math.round(r.fd + r.fn),
          ]),
          [
            "",
            "",
            "",
            "",
            "",
            "TOTAL",
            c.mh.toFixed(1),
            Math.round(c.dayL),
            Math.round(c.nightL),
            Math.round(c.totalL),
          ],
        ],
      },
    ]);

  const manual = c.p.mode === "manual";
  const scale = Math.max(c.totalL, c.p.cap, 1);

  return (
    <div>
      <PageHead
        kicker="(24 hour fuel ceiling)"
        title="Fuel plan"
        right={
          <>
            <button
              onClick={() => set((d) => (d.date = addDays(d.date, -1)))}
              className="border border-line2 p-2 text-mut transition-colors hover:border-hi hover:text-hi"
              aria-label="Previous day"
            >
              <ChevronLeft className="size-4" />
            </button>
            <label className="flex items-center gap-2 border border-line2 bg-card px-3 py-1.5">
              <Calendar className="size-3.5 text-mut" />
              <input
                type="date"
                value={date}
                onChange={(e) => e.target.value && set((d) => (d.date = e.target.value))}
                className="bg-transparent font-mono text-xs text-ink outline-none"
              />
            </label>
            <button
              onClick={() => set((d) => (d.date = addDays(d.date, 1)))}
              className="border border-line2 p-2 text-mut transition-colors hover:border-hi hover:text-hi"
              aria-label="Next day"
            >
              <ChevronRight className="size-4" />
            </button>
            <Btn
              variant="ghost"
              onClick={() => set((d) => (d.date = todayStr()))}
              disabled={date === todayStr()}
            >
              Today
            </Btn>
            <Btn onClick={exportXls}>
              <Download className="size-3.5" /> CSV
            </Btn>
            <Btn onClick={printReport}>
              <Printer className="size-3.5" /> Print
            </Btn>
          </>
        }
      />

      {/* read row */}
      <div className="mb-4 grid grid-cols-2 gap-4 xl:grid-cols-4">
        <Kpi label="Planned fuel" value={fmt(c.p.cap) + " L"} sub="24 hour ceiling" accent="var(--hi)" />
        <Kpi label="Allocated" value={fmt(c.totalL) + " L"} sub={`${fmt(c.dayL)} day · ${fmt(c.nightL)} night`} />
        <Kpi
          label={c.over > 0 ? "Over ceiling" : "Not allocated"}
          value={fmt(c.over > 0 ? c.over : c.headroom) + " L"}
          sub={c.over > 0 ? "trim ready hours" : "room left in the tank"}
          accent={c.over > 0 ? "var(--dn)" : "var(--up)"}
        />
        <Kpi label="Ready hours" value={fmt(c.mh, 1) + " hr"} sub={`${c.rows.length} machines planned`} accent="var(--sb)" />
      </div>

      {/* tank */}
      <Panel title={`Tank — ${dl(date, { weekday: "long", day: "numeric", month: "long" })}`} className="mb-4">
        <div className="relative h-12 w-full overflow-hidden border border-line bg-tint">
          {c.rows.map((r, i) => {
            const share = ((r.fd + r.fn) / scale) * 100;
            if (share <= 0) return null;
            return (
              <div
                key={r.m.id}
                title={`${r.m.id} — ${fmt(r.fd + r.fn)} L`}
                className="absolute inset-y-0 border-r border-bg/40 transition-[width] duration-500"
                style={{
                  left: `${(c.rows.slice(0, i).reduce((a, x) => a + x.fd + x.fn, 0) / scale) * 100}%`,
                  width: `${share}%`,
                  background: TYPE_COLORS[r.m.type],
                  opacity: 0.9,
                }}
              />
            );
          })}
          {c.p.cap > 0 && (
            <div
              className="absolute inset-y-0 w-0.5 bg-ink"
              style={{ left: `${(c.p.cap / scale) * 100}%` }}
            >
              <span className="absolute -top-0.5 left-1 whitespace-nowrap bg-ink px-1 font-mono text-[0.55rem] uppercase tracking-wider text-hi">
                ceiling
              </span>
            </div>
          )}
          {c.over > 0 && (
            <div
              className="absolute inset-y-0 right-0 bg-dn/80"
              style={{ width: `${(c.over / scale) * 100}%` }}
            />
          )}
        </div>
        <div className="mt-2 flex flex-wrap items-center justify-between gap-3 font-mono text-[0.62rem] uppercase tracking-wider text-mut">
          <span>0 L</span>
          <span className="flex flex-wrap gap-3">
            {Object.entries(TYPE_COLORS)
              .filter(([t]) => c.rows.some((r) => r.m.type === t))
              .map(([t, col]) => (
                <span key={t} className="inline-flex items-center gap-1.5">
                  <i className="size-2" style={{ background: col }} /> {t}
                </span>
              ))}
          </span>
          <span className="tabular-nums">
            {fmt(c.totalL)} / {fmt(c.p.cap)} L
          </span>
        </div>
      </Panel>

      <div className="grid gap-4 lg:grid-cols-3">
        {/* machines table */}
        <Panel
          title="Machines for this date"
          right={<Chip tone="hi">{c.rows.length} planned</Chip>}
          className="lg:col-span-2"
          bodyClass="p-0"
        >
          {c.rows.length ? (
            <div className="overflow-x-auto">
              <table className="tbl min-w-[760px]">
                <thead>
                  <tr>
                    <th>Fleet no.</th>
                    <th>Machine</th>
                    <th className="n">L/hr</th>
                    <th>Priority</th>
                    <th className="n">Day hr</th>
                    <th className="n">Night hr</th>
                    <th className="n">Est. fuel (L)</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {c.rows.map((r) => (
                    <tr key={r.m.id}>
                      <td>
                        <span className="flex items-center gap-2">
                          <MachineIcon type={r.m.type} className="size-4 text-mut" />
                          <b className="font-mono text-xs">{r.m.id}</b>
                          {archivedIds.has(r.m.id) ? <Chip>Removed</Chip> : r.m.status === "down" ? <Chip tone="dn">Down</Chip> : null}
                        </span>
                      </td>
                      <td>
                        <span className="text-ink">{r.m.make}</span>{" "}
                        <span className="text-mut">{r.m.model}</span>
                        <span className="ml-2 font-mono text-[0.6rem] uppercase text-mut">
                          {r.m.type}
                        </span>
                      </td>
                      <td className="n tabular-nums">{r.m.rate}</td>
                      <td>
                        <select
                          aria-label={`Priority for ${r.m.id}`}
                          value={r.m.priority}
                          disabled={archivedIds.has(r.m.id) || fleet.status !== "ready" || fleet.saving.has(r.m.id)}
                          onChange={(e) => {
                            const priority = e.target.value;
                            if (isMachinePriority(priority)) void fleet.updateMachine(r.m.id, { priority })
                              .catch((err: unknown) => say(err instanceof Error ? err.message : "Could not save machine priority."));
                          }}
                          className="border border-line bg-tint px-2 py-1 font-mono text-[0.68rem] uppercase text-ink outline-none focus:border-hi"
                        >
                          {MACHINE_PRIORITIES.map((priority) => <option key={priority}>{priority}</option>)}
                        </select>
                      </td>
                      {(["day", "night"] as const).map((sh) => (
                        <td key={sh} className="n">
                          {manual ? (
                            <input
                              type="number"
                              min={0}
                              step={0.5}
                              value={(c.p.hours[r.m.id]?.[sh] ?? 0) || ""}
                              placeholder="0"
                              onChange={(e) =>
                                upd((p) => {
                                  const v = Math.max(0, Number(e.target.value) || 0);
                                  p.hours[r.m.id] = p.hours[r.m.id] || { day: 0, night: 0 };
                                  p.hours[r.m.id][sh] = v;
                                })
                              }
                              aria-label={`${sh} hours for ${r.m.id}`}
                              className="w-20 border border-line bg-tint px-2 py-1 text-right font-mono text-xs tabular-nums text-ink outline-none focus:border-hi"
                            />
                          ) : (
                            <span className="tabular-nums text-mut">
                              {fmt(sh === "day" ? r.day : r.night, 1)}
                            </span>
                          )}
                        </td>
                      ))}
                      <td className="n">
                        <b className="tabular-nums">{fmt(r.fd + r.fn)}</b>
                      </td>
                      <td className="n">
                        <button
                          onClick={() => upd((p) => (p.ids = p.ids.filter((x) => x !== r.m.id)))}
                          aria-label={`Remove ${r.m.id}`}
                          className="text-mut transition-colors hover:text-dn"
                        >
                          <Trash2 className="size-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="p-4">
              <Empty
                title="No machines planned"
                hint="Add machines to start allocating the ceiling across the Day and Night shifts."
                action={
                  s.machines.length ? (
                    <Btn variant="hi" onClick={addAllMachines}><Plus className="size-3.5" /> Add all machines</Btn>
                  ) : <Btn onClick={() => go("rates")}>Manage fleet</Btn>
                }
              />
            </div>
          )}

          {c.rows.length > 0 && (
            <div className="flex flex-wrap items-end gap-3 border-t border-line p-4">
              <Field label="Add a machine" className="min-w-[220px] flex-1">
                <SelectInput aria-label="Add a machine" value={availableId} onChange={(e) => setAddId(e.target.value)}>
                  <option value="">Choose fleet no…</option>
                  {candidates.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.id} — {m.make} {m.model}
                    </option>
                  ))}
                </SelectInput>
              </Field>
              <Btn variant="hi" onClick={() => addMachine(availableId)} disabled={!availableId}>
                <Plus className="size-3.5" /> Add machine
              </Btn>
              <Btn
                onClick={addAllMachines}
                disabled={candidates.length === 0}
              >
                Add all shown
              </Btn>
              <Btn
                variant="danger"
                onClick={() => upd((p) => (p.ids = []))}
                disabled={!c.rows.length}
              >
                Clear this date
              </Btn>
            </div>
          )}
        </Panel>

        {/* controls + suggestions */}
        <div className="space-y-4">
          <Panel title="Allocation controls">
            <div className="space-y-4">
              <Field label="Fuel ceiling, 24 hr (L)">
                <TextInput
                  type="number"
                  min={0}
                  step={500}
                  inputMode="decimal"
                  value={c.p.cap || ""}
                  placeholder="Enter litres"
                  onChange={(e) => upd((p) => (p.cap = Math.max(0, Number(e.target.value) || 0)))}
                />
              </Field>
              <Field label="Hours per shift" hint="Each planned machine runs up to this many hours per shift.">
                <TextInput
                  type="number"
                  min={0}
                  max={24}
                  step={0.5}
                  value={c.p.win || ""}
                  onChange={(e) => upd((p) => (p.win = Math.max(0, Number(e.target.value) || 0)))}
                />
              </Field>
              <div>
                <span className="mb-1.5 block font-mono text-[0.62rem] uppercase tracking-[0.16em] text-mut">
                  Allocation mode
                </span>
                <Segmented<PlanMode>
                  value={c.p.mode}
                  onChange={changeMode}
                  options={[
                    { value: "eq", label: "Equal" },
                    { value: "prio", label: "Priority" },
                    { value: "manual", label: "Manual" },
                  ]}
                />
                <p className="mt-2 font-mono text-[0.62rem] leading-relaxed text-mut">
                  {c.p.mode === "eq" && "Every machine works the same hours; the ceiling decides how many."}
                  {c.p.mode === "prio" &&
                    "Hours scale with priority — High 3×, Normal 2×, Low 1× — until the ceiling is used."}
                  {c.p.mode === "manual" && "You enter ready hours per machine, per shift. Totals update live."}
                </p>
              </div>
              <div className="grid grid-cols-2 gap-3 border-t border-line pt-4 font-mono text-[0.68rem] uppercase tracking-wider">
                <span className="text-mut">
                  Day <b className="block text-ink tabular-nums">{fmt(c.dayL)} L</b>
                </span>
                <span className="text-right text-mut">
                  Night <b className="block text-ink tabular-nums">{fmt(c.nightL)} L</b>
                </span>
              </div>
            </div>
          </Panel>

          <Panel title="Suggestions" right={<Wand2 className="size-4 text-mut" />}>
            <ul className="space-y-3">
              {tips.map((t, i) => (
                <li key={i} className="flex gap-3">
                  <span className="mt-1.5 size-1.5 shrink-0 bg-hi" />
                  <p className="text-xs leading-relaxed text-mut">{t}</p>
                </li>
              ))}
            </ul>
            <Btn className="mt-4 w-full" onClick={() => go("disp")}>
              Take this plan to dispatch →
            </Btn>
          </Panel>

          <Panel title="Fuel by machine type">
            <div className="space-y-3">
              {Object.entries(TYPE_COLORS)
                .map(([t, col]) => {
                  const v = c.rows
                    .filter((r) => r.m.type === t)
                    .reduce((a, r) => a + r.fd + r.fn, 0);
                  return { t, col, v };
                })
                .filter((x) => x.v > 0)
                .sort((a, b) => b.v - a.v)
                .map((x) => (
                  <div key={x.t}>
                    <div className="mb-1 flex justify-between font-mono text-[0.62rem] uppercase tracking-wider">
                      <span className="text-mut">{x.t}</span>
                      <span className="tabular-nums text-ink">{fmt(x.v)} L</span>
                    </div>
                    <Bar pct={(x.v / Math.max(1, c.totalL)) * 100} color={x.col} />
                  </div>
                ))}
              {!c.rows.length && <p className="font-mono text-xs text-mut">Nothing planned yet.</p>}
            </div>
          </Panel>
        </div>
      </div>
    </div>
  );
}
