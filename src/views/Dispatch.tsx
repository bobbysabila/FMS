"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  CODE_PRESTART,
  CODE_WAIT_DIG,
  lastEv,
  nowShift,
  propagateDigUnit,
  shiftModel,
  shiftWin,
  sk,
  unitOf,
  useStore,
  useTick,
  type ShiftKey,
  type Unit,
} from "../lib/store";
import { exportShiftXLSX, exportShiftPDF } from "../lib/exports";
import {
  CATS,
  CODE,
  DUMP_LOCATIONS,
  WORK_AREAS,
  clock,
  dl,
  dur,
  fmt,
  longDate,
  todayStr,
} from "../data/ffp";
import {
  Btn,
  Chip,
  CodeDot,
  Empty,
  Field,
  MachineIcon,
  Modal,
  PageHead,
  Panel,
  Segmented,
  SelectInput,
  TextInput,
  type Route,
} from "../components/ui";
import { SummaryPanel, Timeline } from "../components/ShiftBits";
import { dispatchNav } from "../lib/nav";
import {
  Download,
  FileText,
  GripVertical,
  MoreVertical,
  Play,
  Plus,
  Radio,
  Search,
  Send,
  Square,
  Trash2,
  User,
  X,
} from "lucide-react";

type MenuState = { id: string; x: number; y: number } | null;

export default function Dispatch({ go }: { go: (r: Route) => void }) {
  const { s, set, say } = useStore();
  const now = useTick(1000);
  const init = useMemo(
    () =>
      dispatchNav.date
        ? { date: dispatchNav.date, shift: dispatchNav.shift }
        : nowShift(s.dayStart),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    []
  );
  useEffect(() => {
    dispatchNav.date = "";
  }, []);
  const [date, setDate] = useState(init.date);
  const [shift, setShift] = useState<ShiftKey>(init.shift);
  const [q, setQ] = useState("");
  const [dragId, setDragId] = useState<string | null>(null);
  const [overExc, setOverExc] = useState<string | null>(null);
  const [menu, setMenu] = useState<MenuState>(null);
  const [codeFor, setCodeFor] = useState<string | null>(null);
  const [codeQ, setCodeQ] = useState("");
  const [detailFor, setDetailFor] = useState<string | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const menuRef = useRef<HTMLDivElement>(null);

  const key = sk(date, shift);
  const rec = s.shifts[key] ?? null;

  useEffect(() => {
    if (!menu) return;
    const close = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) setMenu(null);
    };
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setMenu(null);
    window.addEventListener("mousedown", close);
    window.addEventListener("keydown", esc);
    return () => {
      window.removeEventListener("mousedown", close);
      window.removeEventListener("keydown", esc);
    };
  }, [menu]);

  /* ---------------- actions ---------------- */

  const startShift = () => {
    set((d) => {
      const k = sk(date, shift);
      if (!d.shifts[k]) {
        const [ws] = shiftWin(date, shift, d.dayStart);
        d.shifts[k] = {
          date,
          shift,
          start: Math.max(ws, Math.min(Date.now(), ws + 12 * 3600000)),
          end: null,
          state: "live",
          units: {},
        };
      } else {
        d.shifts[k].state = "live";
        d.shifts[k].end = null;
      }
    });
    say(`${shift === "day" ? "Day" : "Night"} shift started — ${dl(date)}.`);
  };

  const endShift = () => {
    if (!rec) return;
    set((d) => {
      const r = d.shifts[key];
      if (r) {
        r.end = Date.now();
        r.state = "closed";
      }
    });
    say("Shift closed. Summary and timeline are locked in.");
  };

  const addUnit = (id: string, exc: string | null = null) => {
    if (!rec) return;
    const m = s.machines.find((x) => x.id === id);
    if (!m || m.status === "down") {
      say(`${id} is DOWN — bring it up in Burn rates before dispatching.`);
      return;
    }
    if (rec.units[id]) {
      if (exc) assign(id, exc);
      return;
    }
    set((d) => {
      const r = d.shifts[key];
      if (!r) return;
      const u = unitOf(r, id);
      const [ws, we] = shiftWin(r.date, r.shift, d.dayStart);
      const t0 = Math.max(ws, Math.min(Date.now(), we));
      u.ev.push({ t: t0, c: t0 <= ws + 30 * 60000 ? CODE_PRESTART : 100 });
      if (exc) {
        u.exc = exc;
        u.asg.push({ t: t0, n: exc });
      }
    });
    say(`${id} on the shift${exc ? ` → assigned to ${exc}` : ""}.`);
  };

  const removeUnit = (id: string) => {
    set((d) => {
      const r = d.shifts[key];
      if (!r) return;
      delete r.units[id];
      Object.values(r.units).forEach((u) => {
        if (u.exc === id) {
          u.exc = null;
          u.asg.push({ t: Date.now(), n: "" });
        }
      });
    });
    say(`${id} removed from the shift.`);
  };

  const assign = (truck: string, exc: string | null) => {
    const m = s.machines.find((x) => x.id === truck);
    if (m && m.type !== "Haul truck") {
      say("Only haul trucks can be assigned to an excavator.");
      return;
    }
    if (rec && !rec.units[truck]) {
      addUnit(truck, exc);
      return;
    }
    if (exc && !rec?.units[exc]) {
      say(`${exc} is not on this shift.`);
      return;
    }
    set((d) => {
      const r = d.shifts[key];
      if (!r) return;
      const u = unitOf(r, truck);
      u.exc = exc;
      u.asg.push({ t: Date.now(), n: exc || "" });
      if (exc) propagateDigUnit(r, exc);
    });
    say(exc ? `${truck} → ${exc}` : `${truck} unassigned.`);
  };

  const setCode = (id: string, code: number) => {
    if (!rec) return;
    const u = rec.units[id];
    const last = lastEv(u);
    if (last?.c === code) {
      setCodeFor(null);
      return;
    }
    set((d) => {
      const r = d.shifts[key];
      if (!r) return;
      const unit = unitOf(r, id);
      const l = lastEv(unit);
      if (!l || l.c !== code) unit.ev.push({ t: Date.now(), c: code });
      const dig = unit.exc
        ? null
        : r.units[id] && d.machines.find((m) => m.id === id)?.type === "Excavator";
      if (dig) propagateDigUnit(r, id);
    });
    setCodeFor(null);
    setCodeQ("");
    const c = CODE[code];
    say(`${id} → ${code} ${c.d}`);
  };

  const setDetail = (id: string, op: string, place: string) => {
    set((d) => {
      const r = d.shifts[key];
      if (!r) return;
      const u = unitOf(r, id);
      const m = d.machines.find((x) => x.id === id);
      const t = Date.now();
      if (op.trim() && (u.op.length === 0 || u.op[u.op.length - 1].n !== op.trim()))
        u.op.push({ t, n: op.trim() });
      if (place.trim() && m) {
        const arr = m.type === "Haul truck" ? u.dump : u.loc;
        if (arr.length === 0 || arr[arr.length - 1].n !== place.trim())
          arr.push({ t, n: place.trim() });
      }
    });
    setDetailFor(null);
    say(`${id} details saved.`);
  };

  const sendToActuals = () => {
    if (!rec) return;
    const m = shiftModel(s, rec, Date.now());
    const fuel = Math.round(m.fuel);
    set((d) => {
      const a = d.act[rec.date] || { day: 0, night: 0 };
      a[rec.shift] = fuel;
      d.act[rec.date] = a;
    });
    say(`${fmt(fuel)} L sent to Actuals for ${rec.date} ${rec.shift}.`);
  };

  /* ---------------- derived ---------------- */

  const digUnits = rec
    ? Object.keys(rec.units)
        .filter((id) => s.machines.find((m) => m.id === id)?.type === "Excavator")
        .sort()
    : [];

  const onBoard = rec
    ? Object.keys(rec.units).filter(
        (id) => !rec.units[id].exc && s.machines.find((m) => m.id === id)?.type !== "Excavator"
      )
    : [];

  const tray = s.machines.filter(
    (m) =>
      !rec?.units[m.id] &&
      (m.id + " " + m.make + " " + m.model).toLowerCase().includes(q.trim().toLowerCase())
  );

  const codeUnit = codeFor ? { id: codeFor, m: s.machines.find((x) => x.id === codeFor) } : null;

  const openMenu = (e: React.MouseEvent, id: string) => {
    e.preventDefault();
    setMenu({
      id,
      x: Math.min(e.clientX, window.innerWidth - 240),
      y: Math.min(e.clientY, window.innerHeight - 280),
    });
  };

  /* ---------------- card ---------------- */

  const toggleSelect = (id: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const bulkReassign = (excId: string | null) => {
    selected.forEach((truckId) => assign(truckId, excId));
    setSelected(new Set());
    say(excId ? `${selected.size} trucks → ${excId}` : `${selected.size} trucks unassigned.`);
  };

  const renderCard = (id: string, inExc = false) => {
    const u: Unit | undefined = rec?.units[id];
    const m = s.machines.find((x) => x.id === id);
    if (!u || !m) return null;
    const last = lastEv(u);
    const code = last ? CODE[last.c] : null;
    const cat = code ? CATS[code.cat] : null;
    const op = u.op.length ? u.op[u.op.length - 1].n : "";
    const place =
      m.type === "Haul truck"
        ? u.dump.length
          ? u.dump[u.dump.length - 1].n
          : ""
        : u.loc.length
          ? u.loc[u.loc.length - 1].n
          : "";
    const elapsed = (rec!.end ?? now) - (last?.t ?? rec!.start);
    const isTruck = m.type === "Haul truck";
    const isSelected = selected.has(id);
    const isEditable = rec!.state === "live";

    return (
      <div
        key={id}
        draggable
        onDragStart={(e) => {
          e.dataTransfer.setData("text/plain", id);
          e.dataTransfer.effectAllowed = "move";
          setDragId(id);
        }}
        onDragEnd={() => {
          setDragId(null);
          setOverExc(null);
        }}
        onContextMenu={(e) => openMenu(e, id)}
        className={`group rounded-lg border bg-card transition-shadow hover:shadow-[var(--shadow)] ${
          dragId === id ? "opacity-40" : ""
        } ${isSelected ? "border-orange ring-2 ring-orange/30" : "border-line"} ${inExc ? "" : "border-l-2"}`}
        style={!inExc && cat && !isSelected ? { borderLeftColor: cat.c } : undefined}
      >
        <div className="flex items-start gap-2 p-2.5">
          {isTruck && inExc && isEditable ? (
            <label className="mt-1 flex cursor-pointer items-center" title="Select for bulk reassignment">
              <input
                type="checkbox"
                checked={isSelected}
                onChange={() => toggleSelect(id)}
                className="sr-only"
              />
              <span
                className={`flex size-4 items-center justify-center rounded border transition-colors ${
                  isSelected ? "border-orange bg-orange" : "border-line2 bg-tint"
                }`}
              >
                {isSelected && (
                  <svg
                    viewBox="0 0 12 10"
                    className="size-2.5 text-white"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                  >
                    <path d="M1 5l3.5 3.5L11 1" />
                  </svg>
                )}
              </span>
            </label>
          ) : (
            <span className="mt-0.5 cursor-grab text-line2 transition-colors group-hover:text-mut">
              <GripVertical className="size-3.5" />
            </span>
          )}
          <MachineIcon type={m.type} className="mt-0.5 size-5 shrink-0 text-mut" />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-x-2">
              <b className="font-mono text-xs tracking-wide text-ink">{m.id}</b>
              <span className="truncate font-mono text-[0.6rem] text-mut">
                {m.make} {m.model}
              </span>
            </div>
            <p className="mt-1 truncate font-mono text-[0.6rem] text-mut">
              <User className="mr-1 inline size-3 align-[-2px]" />
              {op || "no operator"}
              {place && (
                <span className="text-mut">
                  {" "}
                  · {m.type === "Haul truck" ? "→ " : ""}
                  {place}
                </span>
              )}
            </p>
          </div>
          <div className="flex shrink-0 flex-col items-end gap-1.5">
            <button
              onClick={() => setCodeFor(id)}
              title={code ? `${code.code} ${code.d}` : "Set status code"}
              className="flex items-center gap-1.5 border px-1.5 py-1 font-mono text-[0.6rem] uppercase tracking-wider transition-transform hover:scale-[1.03]"
              style={
                cat
                  ? { borderColor: cat.c + "80", background: cat.c + "1f", color: "var(--ink)" }
                  : undefined
              }
            >
              {cat && <CodeDot cat={code!.cat} />}
              <b>{code?.code ?? "—"}</b>
              <span className="max-w-[9rem] truncate">{code?.d ?? "set code"}</span>
            </button>
            <span className="font-mono text-[0.62rem] tabular-nums text-mut">{dur(elapsed)}</span>
          </div>
          <button
            onClick={(e) => openMenu(e as unknown as React.MouseEvent, id)}
            aria-label={`Actions for ${id}`}
            className="mt-0.5 text-line2 transition-colors hover:text-ink"
          >
            <MoreVertical className="size-4" />
          </button>
        </div>
      </div>
    );
  };

  /* ---------------- render ---------------- */

  return (
    <div>
      <PageHead
        kicker="(Run the shift live)"
        title="Dispatch board"
        right={
          <>
            <Segmented<ShiftKey>
              size="sm"
              value={shift}
              onChange={(v) => setShift(v)}
              options={[
                { value: "day", label: "Day" },
                { value: "night", label: "Night" },
              ]}
            />
            <input
              type="date"
              value={date}
              onChange={(e) => e.target.value && setDate(e.target.value)}
              className="border border-line2 bg-card px-2 py-1.5 font-mono text-xs text-ink outline-none focus:border-hi"
            />
            {rec?.state === "live" ? (
              <Chip tone="dl">
                <Radio className="size-3 blip" /> Live · {clock(now)}
              </Chip>
            ) : (
              <Chip>{rec ? "Closed" : "Not started"}</Chip>
            )}
            <Btn
              onClick={() => {
                setDate(todayStr());
                setShift(nowShift(s.dayStart).shift);
              }}
            >
              Now
            </Btn>
          </>
        }
      />

      {/* action bar */}
      <div className="mb-4 flex flex-wrap items-center gap-2 border border-line bg-card p-3">
        {!rec ? (
          <Btn variant="hi" onClick={startShift}>
            <Play className="size-3.5" /> Start shift
          </Btn>
        ) : rec.state === "live" ? (
          <Btn variant="danger" onClick={endShift}>
            <Square className="size-3.5" /> End shift
          </Btn>
        ) : (
          <Btn variant="hi" onClick={startShift}>
            <Play className="size-3.5" /> Reopen shift
          </Btn>
        )}
        <span className="mx-1 hidden h-6 w-px bg-line sm:block" />
        <Btn onClick={() => go("plan")} disabled={!rec}>
          Edit plan
        </Btn>
        <Btn onClick={() => rec && exportShiftXLSX(s, rec, Date.now())} disabled={!rec}>
          <Download className="size-3.5" /> Export Excel
        </Btn>
        <Btn onClick={() => rec && exportShiftPDF(s, rec, Date.now())} disabled={!rec}>
          <FileText className="size-3.5" /> Export PDF
        </Btn>
        <Btn variant="hi" onClick={sendToActuals} disabled={!rec}>
          <Send className="size-3.5" /> To Actuals
        </Btn>
        <span className="ml-auto font-mono text-[0.62rem] uppercase tracking-wider text-mut">
          {rec
            ? `${longDate(rec.date)} · ${shift === "day" ? "Day" : "Night"} · window ${clock(
                shiftWin(rec.date, rec.shift, s.dayStart)[0]
              )}–${clock(shiftWin(rec.date, rec.shift, s.dayStart)[1])}`
            : "start the shift to open the board"}
        </span>
      </div>

      {!rec ? (
        <Panel title="Board">
          <Empty
            title="No shift open for this date"
            hint={`Start the ${shift} shift of ${dl(date)} to drag machines onto the board, assign haul trucks to excavators and record status codes live.`}
            action={
              <Btn variant="hi" onClick={startShift}>
                <Play className="size-3.5" /> Start shift
              </Btn>
            }
          />
        </Panel>
      ) : (
        <>
          <div className="grid gap-4 lg:grid-cols-[300px_1fr]">
            {/* tray */}
            <Panel
              title="Machine tray"
              right={<Chip>{tray.length}</Chip>}
              bodyClass="p-3"
              className="h-fit"
            >
              <div className="mb-3 flex items-center gap-2 border border-line bg-tint px-2">
                <Search className="size-3.5 shrink-0 text-mut" />
                <input
                  value={q}
                  onChange={(e) => setQ(e.target.value)}
                  placeholder="Search fleet…"
                  className="w-full bg-transparent py-1.5 font-mono text-xs text-ink outline-none placeholder:text-mut"
                />
              </div>
              <div className="max-h-[540px] space-y-3 overflow-y-auto pr-1">
                {tray.length ? (
                  ["Haul truck", "Excavator", "Dozer", "Grader", "Drill", "Aux", "Other"]
                    .map((t) => ({ t, list: tray.filter((m) => m.type === t) }))
                    .filter((g) => g.list.length)
                    .map((g) => (
                      <div key={g.t}>
                        <div className="mb-1.5 flex items-center justify-between">
                          <span className="font-mono text-[0.6rem] uppercase tracking-wider text-mut">
                            {g.t}s
                          </span>
                          <span className="font-mono text-[0.6rem] text-mut">{g.list.length}</span>
                        </div>
                        <div className="space-y-1.5">
                          {g.list.map((m) => {
                            const down = m.status === "down";
                            const planned = s.plans[date]?.ids.includes(m.id);
                            return (
                              <div
                                key={m.id}
                                draggable={!down}
                                onDragStart={(e) => {
                                  e.dataTransfer.setData("text/plain", m.id);
                                  setDragId(m.id);
                                }}
                                onDragEnd={() => setDragId(null)}
                                className={`flex items-center gap-2 border border-line bg-card p-2 ${
                                  down ? "opacity-50" : "cursor-grab hover:border-hi"
                                } ${dragId === m.id ? "opacity-40" : ""}`}
                              >
                                <MachineIcon type={m.type} className="size-4 shrink-0 text-mut" />
                                <div className="min-w-0 flex-1">
                                  <b className="block font-mono text-[0.68rem]">{m.id}</b>
                                  <span className="block truncate font-mono text-[0.58rem] text-mut">
                                    {m.make} {m.model}
                                  </span>
                                </div>
                                {down ? (
                                  <Chip tone="dn">Down</Chip>
                                ) : planned ? (
                                  <Chip tone="hi">Plan</Chip>
                                ) : (
                                  <Chip>Off</Chip>
                                )}
                                <button
                                  onClick={() => addUnit(m.id)}
                                  disabled={down}
                                  aria-label={`Add ${m.id}`}
                                  className="border border-line2 p-1 text-mut transition-colors hover:border-hi hover:text-hi disabled:opacity-30"
                                >
                                  <Plus className="size-3" />
                                </button>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    ))
                ) : (
                  <p className="py-6 text-center font-mono text-[0.65rem] uppercase tracking-wider text-mut">
                    {q ? "No machines match." : "Every machine is on the shift."}
                  </p>
                )}
              </div>
            </Panel>

            {/* board */}
            <div className="space-y-4">
              <div
                onDragOver={(e: React.DragEvent) => e.preventDefault()}
                onDrop={(e: React.DragEvent) => {
                  e.preventDefault();
                  const id = e.dataTransfer.getData("text/plain");
                  if (id) addUnit(id);
                  setDragId(null);
                }}
              >
                <Panel
                  title="Operations board"
                  right={
                    <span className="font-mono text-[0.62rem] uppercase tracking-wider text-mut">
                      drop machines here · {onBoard.length} units
                    </span>
                  }
                >
                  {onBoard.length ? (
                    <div className="grid gap-2.5 sm:grid-cols-2 xl:grid-cols-3">
                      {onBoard.map((id) => renderCard(id))}
                    </div>
                  ) : (
                    <p
                      className={`py-8 text-center font-mono text-[0.65rem] uppercase tracking-wider ${
                        overExc ? "text-hi" : "text-mut"
                      }`}
                    >
                      Drag machines from the tray — excavators and haul trucks first
                    </p>
                  )}
                </Panel>
              </div>

              <div>
                <div className="mb-2 flex items-center gap-2.5">
                  <span className="size-1.5 bg-hi" />
                  <h2 className="font-mono text-[0.65rem] uppercase tracking-[0.18em] text-mut">
                    Dig units &amp; assigned trucks
                  </h2>
                </div>
                {/* Bulk reassign bar */}
                {selected.size > 0 && (
                  <div className="mb-3 flex flex-wrap items-center gap-3 rounded-lg border border-orange bg-orange/10 p-3">
                    <span className="font-sans text-sm font-bold">
                      {selected.size} truck{selected.size > 1 ? "s" : ""} selected
                    </span>
                    <span className="h-5 w-px bg-line2" />
                    <span className="font-sans text-xs font-bold uppercase text-mut">Reassign to:</span>
                    {digUnits.map((d) => (
                      <Btn key={d} variant="default" className="py-1.5 px-3 text-xs" onClick={() => bulkReassign(d)}>
                        {d}
                      </Btn>
                    ))}
                    <Btn variant="ghost" className="py-1.5 px-3 text-xs" onClick={() => bulkReassign(null)}>
                      Unassign
                    </Btn>
                    <Btn
                      variant="ghost"
                      className="ml-auto py-1.5 px-3 text-xs"
                      onClick={() => setSelected(new Set())}
                    >
                      <X className="size-3.5" /> Clear
                    </Btn>
                  </div>
                )}
                {digUnits.length ? (
                  <div className="grid gap-3 xl:grid-cols-2">
                    {digUnits.map((excId) => {
                      const trucks = Object.keys(rec.units).filter((id) => rec.units[id].exc === excId);
                      const hauling = trucks.filter((t) => {
                        const e = lastEv(rec.units[t]);
                        return e ? CODE[e.c]?.cat === "OT" : false;
                      }).length;
                      const waiting = trucks.filter((t) => lastEv(rec.units[t])?.c === CODE_WAIT_DIG).length;
                      return (
                        <div
                          key={excId}
                          onDragOver={(e) => {
                            e.preventDefault();
                            setOverExc(excId);
                          }}
                          onDragLeave={() => setOverExc((v) => (v === excId ? null : v))}
                          onDrop={(e) => {
                            e.preventDefault();
                            const id = e.dataTransfer.getData("text/plain");
                            setOverExc(null);
                            setDragId(null);
                            if (id) {
                              if (!rec.units[id]) addUnit(id, excId);
                              else assign(id, excId);
                            }
                          }}
                          className={`border bg-card transition-colors ${
                            overExc === excId ? "border-hi bg-hi/5" : "border-line"
                          }`}
                        >
                          <div className="border-b border-line p-2.5">{renderCard(excId)}</div>
                          <div className="space-y-2 p-2.5">
                            {trucks.length ? (
                              trucks.map((t) => renderCard(t, true))
                            ) : (
                              <p className="py-4 text-center font-mono text-[0.62rem] uppercase tracking-wider text-mut">
                                Drop haul trucks here, or use the ⋯ menu
                              </p>
                            )}
                          </div>
                          <footer className="flex items-center gap-4 border-t border-line px-3 py-2 font-mono text-[0.6rem] uppercase tracking-wider text-mut">
                            <span className="text-ink">{trucks.length} trucks</span>
                            <span>{hauling} hauling</span>
                            <span className={waiting ? "text-dl" : ""}>{waiting} waiting</span>
                          </footer>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <div className="border border-dashed border-line2 p-6 text-center">
                    <p className="font-mono text-[0.65rem] uppercase tracking-wider text-mut">
                      No excavator on the shift
                    </p>
                    <p className="mt-2 text-sm text-mut">
                      Add one from the tray to start assigning haul trucks to it.
                    </p>
                  </div>
                )}
              </div>
            </div>
          </div>

          <div className="mt-4 space-y-4">
            <Panel title="Live timeline" right={<Chip>{dl(rec.date)}</Chip>}>
              <Timeline rec={rec} now={now} />
            </Panel>
            <SummaryPanel rec={rec} now={now} onSend={sendToActuals} />
          </div>
        </>
      )}

      {/* ---------------- context menu ---------------- */}
      {menu && rec && (
        <div
          ref={menuRef}
          className="no-print fixed z-[105] w-56 border border-line2 bg-card shadow-[var(--shadow)]"
          style={{ left: menu.x, top: menu.y }}
        >
          <p className="border-b border-line px-3 py-2 font-mono text-[0.62rem] uppercase tracking-wider text-mut">
            {menu.id} actions
          </p>
          <button
            onClick={() => {
              setDetailFor(menu.id);
              setMenu(null);
            }}
            className="flex w-full items-center gap-2 px-3 py-2 text-left font-mono text-[0.7rem] uppercase tracking-wider text-ink transition-colors hover:bg-tint"
          >
            <User className="size-3.5" /> Operator &amp; location
          </button>
          <button
            onClick={() => {
              setCodeFor(menu.id);
              setMenu(null);
            }}
            className="flex w-full items-center gap-2 px-3 py-2 text-left font-mono text-[0.7rem] uppercase tracking-wider text-ink transition-colors hover:bg-tint"
          >
            <CodeDot cat="OT" /> Change status code
          </button>
          {s.machines.find((m) => m.id === menu.id)?.type === "Haul truck" && (
            <div className="border-t border-line">
              <p className="px-3 pt-2 font-mono text-[0.58rem] uppercase tracking-wider text-mut">
                Assign to excavator
              </p>
              {digUnits.length ? (
                digUnits.map((d) => (
                  <button
                    key={d}
                    onClick={() => {
                      assign(menu.id, d);
                      setMenu(null);
                    }}
                    className="flex w-full items-center justify-between px-3 py-1.5 font-mono text-[0.7rem] text-ink transition-colors hover:bg-tint"
                  >
                    {d}
                    {rec.units[menu.id]?.exc === d && <span className="text-hi">●</span>}
                  </button>
                ))
              ) : (
                <p className="px-3 pb-2 font-mono text-[0.6rem] text-mut">No excavators on shift</p>
              )}
              {rec.units[menu.id]?.exc && (
                <button
                  onClick={() => {
                    assign(menu.id, null);
                    setMenu(null);
                  }}
                  className="w-full px-3 py-1.5 text-left font-mono text-[0.7rem] text-mut transition-colors hover:bg-tint hover:text-ink"
                >
                  Unassign
                </button>
              )}
            </div>
          )}
          <button
            onClick={() => {
              removeUnit(menu.id);
              setMenu(null);
            }}
            className="flex w-full items-center gap-2 border-t border-line px-3 py-2 text-left font-mono text-[0.7rem] uppercase tracking-wider text-dn transition-colors hover:bg-dn hover:text-white"
          >
            <Trash2 className="size-3.5" /> Remove from shift
          </button>
        </div>
      )}

      {/* ---------------- code picker ---------------- */}
      <Modal
        open={!!codeFor}
        onClose={() => setCodeFor(null)}
        title={
          codeUnit
            ? `${codeUnit.id} — ${codeUnit.m?.make} ${codeUnit.m?.model}`
            : "Status code"
        }
      >
        <div className="sticky top-0 z-10 border-b border-line bg-card p-3">
          <div className="flex items-center gap-2 border border-line bg-tint px-2">
            <Search className="size-3.5 text-mut" />
            <input
              autoFocus
              value={codeQ}
              onChange={(e) => setCodeQ(e.target.value)}
              placeholder="Search code or description…"
              className="w-full bg-transparent py-2 font-mono text-xs text-ink outline-none placeholder:text-mut"
            />
            {codeQ && (
              <button onClick={() => setCodeQ("")} aria-label="Clear search">
                <X className="size-3.5 text-mut" />
              </button>
            )}
          </div>
        </div>
        <div className="p-3">
          {codeUnit?.m &&
            (["OT", "OD", "DS", "SB", "BLO", "BL", "PL"] as const).map((cat) => {
              const list = (codeUnit.m
                ? Array.from(
                    new Map(
                      Object.values(CODE)
                        .filter((c) => c.cat === cat)
                        .map((c) => [c.code, c])
                    ).values()
                  )
                : []
              ).filter(
                (c) =>
                  (c.ty === "*" ||
                    c.ty.includes(
                      {
                        "Haul truck": "T",
                        Excavator: "D",
                        Dozer: "Z",
                        Grader: "G",
                        Drill: "R",
                        Aux: "A",
                        Other: "A",
                      }[codeUnit.m!.type] || "A"
                    )) &&
                  (c.code + " " + c.d).toLowerCase().includes(codeQ.trim().toLowerCase())
              );
              if (!list.length) return null;
              return (
                <div key={cat} className="mb-4">
                  <div className="mb-2 flex items-center gap-2">
                    <CodeDot cat={cat} />
                    <span className="font-mono text-[0.6rem] uppercase tracking-wider text-mut">
                      {CATS[cat].n} · {CATS[cat].tc}
                    </span>
                    <span className="h-px flex-1 bg-line" />
                  </div>
                  <div className="grid gap-1.5 sm:grid-cols-2">
                    {list.map((c) => (
                      <button
                        key={c.code}
                        onClick={() => codeUnit && setCode(codeUnit.id, c.code)}
                        className="flex items-center gap-2 border border-line bg-tint px-2.5 py-2 text-left transition-colors hover:border-hi"
                      >
                        <b className="font-mono text-xs tabular-nums">{c.code}</b>
                        <span className="truncate font-mono text-[0.68rem] uppercase text-mut">
                          {c.d}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              );
            })}
          {codeQ &&
            !Object.values(CODE).some(
              (c) =>
                (c.code + " " + c.d).toLowerCase().includes(codeQ.trim().toLowerCase()) &&
                (c.ty === "*" ||
                  c.ty.includes(
                    {
                      "Haul truck": "T",
                      Excavator: "D",
                      Dozer: "Z",
                      Grader: "G",
                      Drill: "R",
                      Aux: "A",
                      Other: "A",
                    }[codeUnit?.m?.type ?? "Other"] || "A"
                  ))
            ) && (
              <p className="py-6 text-center font-mono text-[0.65rem] uppercase tracking-wider text-mut">
                No codes match for this machine type.
              </p>
            )}
        </div>
      </Modal>

      {/* ---------------- operator / location ---------------- */}
      <DetailModal
        machineId={detailFor}
        onClose={() => setDetailFor(null)}
        onSave={setDetail}
      />
    </div>
  );
}

function DetailModal({
  machineId,
  onClose,
  onSave,
}: {
  machineId: string | null;
  onClose: () => void;
  onSave: (id: string, op: string, place: string) => void;
}) {
  const { s } = useStore();
  const m = machineId ? s.machines.find((x) => x.id === machineId) : null;
  const [op, setOp] = useState("");
  const [place, setPlace] = useState("");

  useEffect(() => {
    if (machineId) {
      const rec = Object.values(s.shifts).find((r) => r.units[machineId]);
      const u = rec?.units[machineId];
      setOp(u?.op.length ? u.op[u.op.length - 1].n : "");
      setPlace(
        u
          ? m?.type === "Haul truck"
            ? u.dump.length
              ? u.dump[u.dump.length - 1].n
              : ""
            : u.loc.length
              ? u.loc[u.loc.length - 1].n
              : ""
          : ""
      );
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [machineId]);

  if (!m) return null;
  const isTruck = m.type === "Haul truck";
  const options = isTruck ? DUMP_LOCATIONS : WORK_AREAS;

  return (
    <Modal open={!!machineId} onClose={onClose} title={`${m.id} — operator & location`}>
      <div className="space-y-4 p-4">
        <Field label="Operator">
          <TextInput
            autoFocus
            value={op}
            onChange={(e) => setOp(e.target.value)}
            placeholder="e.g. R. Kila"
            list={`ops-${m.id}`}
          />
          <datalist id={`ops-${m.id}`}>
            {Array.from(
              new Set(
                Object.values(s.shifts).flatMap((r) =>
                  Object.values(r.units).flatMap((u) => u.op.map((x) => x.n))
                )
              )
            ).map((n) => (
              <option key={n} value={n} />
            ))}
          </datalist>
        </Field>
        <Field
          label={isTruck ? "Dump location" : "Work location"}
          hint={isTruck ? "Where this truck tips." : "Where this machine works."}
        >
          <SelectInput value={place} onChange={(e) => setPlace(e.target.value)}>
            <option value="">Not set…</option>
            {options.map((o) => (
              <option key={o} value={o}>
                {o}
              </option>
            ))}
          </SelectInput>
        </Field>
        <div className="flex justify-end gap-2 border-t border-line pt-3">
          <Btn variant="ghost" onClick={onClose}>
            Cancel
          </Btn>
          <Btn variant="hi" onClick={() => onSave(m.id, op, place)}>
            Save
          </Btn>
        </div>
      </div>
    </Modal>
  );
}
