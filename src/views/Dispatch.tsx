"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  CODE_PRESTART,
  CODE_WAIT_DIG,
  cur,
  lastEv,
  nowShift,
  propagateDigUnit,
  shiftModel,
  shiftWin,
  sk,
  unitOf,
  useStoreActions,
  useStoreSelector,
  useTick,
  type Machine,
  type ShiftKey,
  type Unit,
  type State,
} from "../lib/store";
import { dispatchSummary } from "../lib/dispatch-summary";
import { DispatchOverview } from "../components/DispatchOverview";
import {
  CATS,
  CODE,
  DUMP_LOCATIONS,
  WORK_AREAS,
  appliesTo,
  type CatKey,
  clock,
  dl,
  dur,
  fmt,
  longDate,
  TYPES,
  PLURAL,
} from "../data/ffp";
import {
  Btn,
  Chip,
  CodeDot,
  Empty,
  Field,
  MachineIcon,
  inputCls,
  Modal,
  PageHead,
  Panel,
  Segmented,
  TextInput,
  type Route,
} from "../components/ui";
import { SummaryPanel, Timeline } from "../components/ShiftBits";
import { OperatorField, useOperatorChoice } from "../components/OperatorField";
import type { Operator } from "../data/operators";
import { dispatchNav } from "../lib/nav";
import { useOperatorQualifications } from "../lib/operator-qualifications";
import {
  GripVertical,
  MessageSquare,
  MoreVertical,
  Play,
  Plus,
  Radio,
  Search,
  Square,
  Trash2,
  User,
  X,
} from "lucide-react";

const selectDispatchState = (state: State) => ({
  archivedMachines: state.archivedMachines,
  dayStart: state.dayStart,
  machines: state.machines,
  plans: state.plans,
  shifts: state.shifts,
});

type MenuState = { id: string; x: number; y: number } | null;
type OperatorChange = Operator | null | undefined;

type TumGroup = "ready" | "delay" | "standby" | "down";
const TUM_GROUPS: Record<TumGroup, { label: string; color: string; categories: readonly CatKey[] }> = {
  ready: { label: "Ready", color: "var(--up)", categories: ["OT"] },
  delay: { label: "Delay", color: "var(--dl)", categories: ["OD", "DS"] },
  standby: { label: "Standby", color: "var(--sb)", categories: ["SB"] },
  down: { label: "Down", color: "var(--dn)", categories: ["BLO", "BL", "PL"] },
};
const TUM_ORDER: TumGroup[] = ["ready", "delay", "standby", "down"];
const groupForCategory = (category?: CatKey): TumGroup =>
  category === "OT" ? "ready" : category === "OD" || category === "DS" ? "delay" :
    category === "SB" ? "standby" : category === "BLO" || category === "BL" || category === "PL" ? "down" : "ready";

export default function Dispatch({ go }: { go: (r: Route) => void }) {
  const s = useStoreSelector(selectDispatchState);
  const { set, say } = useStoreActions();
  const { refresh: refreshRoster } = useOperatorQualifications();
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
  const [overDig, setOverDig] = useState(false);
  const [menu, setMenu] = useState<MenuState>(null);
  const [codeFor, setCodeFor] = useState<string | null>(null);
  const [codeQ, setCodeQ] = useState("");
  const [commentFor, setCommentFor] = useState<{ shiftKey: string; id: string; index: number } | null>(null);
  const [commentDraft, setCommentDraft] = useState("");
  const [tumFilters, setTumFilters] = useState<Record<string, TumGroup>>({});
  const [detailFor, setDetailFor] = useState<string | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const menuRef = useRef<HTMLDivElement>(null);
  const modifierSelection = useRef<{ id: string; at: number } | null>(null);

  const key = sk(date, shift);
  const rec = s.shifts[key] ?? null;
  const now = useTick(1000, rec?.state === "live");
  const commentEvent = commentFor ? s.shifts[commentFor.shiftKey]?.units[commentFor.id]?.ev[commentFor.index] : undefined;
  const knownMachines = useMemo(() => new Map(
    [...s.archivedMachines, ...s.machines].map((m) => [m.id, m])
  ), [s.archivedMachines, s.machines]);
  const detailMachine = detailFor ? knownMachines.get(detailFor) : undefined;
  const detailUnit = detailFor ? rec?.units[detailFor] : undefined;
  const filterFor = (id: string): TumGroup => {
    const unit = rec?.units[id];
    const currentCode = unit ? lastEv(unit) : null;
    return tumFilters[`${key}|${id}`] ?? groupForCategory(currentCode ? CODE[currentCode.c]?.cat : undefined);
  };
  const openCodePicker = (id: string) => {
    setCodeQ("");
    setCodeFor(id);
  };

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
    if (!m) {
      say(`${id} is no longer in the active fleet.`);
      return;
    }
    if (m.status === "down") {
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
    const m = knownMachines.get(truck);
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

  const setCode = (id: string, code: number, t: number) => {
    const chosen = CODE[code];
    const machine = knownMachines.get(id);
    const u = rec?.units[id];
    if (!rec || !u || !machine || !chosen ||
      !TUM_GROUPS[filterFor(id)].categories.includes(chosen.cat) || !appliesTo(chosen, machine.type)) return;
    // Record at selection time. Picking the current description again leaves its
    // clock untouched; comments are added or edited inline on the machine card.
    const changed = lastEv(u)?.c !== code;
    if (commentFor?.shiftKey === key && commentFor.id === id) saveComment();
    if (changed) {
      set((d) => {
        const r = d.shifts[key];
        const unit = r?.units[id];
        if (!unit || lastEv(unit)?.c === code) return;
        unit.ev.push({ t, c: code });
        if (!unit.exc && machine.type === "Excavator") propagateDigUnit(r, id);
      });
    }
    setCodeFor(null);
    setCodeQ("");
    setTumFilters((filters) => ({ ...filters, [`${key}|${id}`]: groupForCategory(chosen.cat) }));
  };

  const closeCommentEditor = () => {
    setCommentFor(null);
    setCommentDraft("");
  };

  const editComment = (id: string, index: number) => {
    const event = rec?.units[id]?.ev[index];
    if (!event) return;
    if (commentFor && (commentFor.shiftKey !== key || commentFor.id !== id || commentFor.index !== index)) saveComment();
    setCommentFor({ shiftKey: key, id, index });
    setCommentDraft(event.comment ?? "");
  };

  const saveComment = () => {
    if (!commentFor || !commentEvent) return;
    const { shiftKey, id, index } = commentFor;
    const comment = commentDraft.trim();
    const eventCode = commentEvent.c;
    set((d) => {
      const event = d.shifts[shiftKey]?.units[id]?.ev[index];
      if (!event || event.t !== commentEvent.t || event.c !== eventCode) return;
      if (comment) event.comment = comment;
      else delete event.comment;
    });
    closeCommentEditor();
    say(comment
      ? `${id} → ${eventCode} ${CODE[eventCode].d} comment saved.`
      : `${id} → ${eventCode} ${CODE[eventCode].d} comment cleared.`);
  };

  const openDetails = (id: string) => {
    refreshRoster();
    setDetailFor(id);
  };

  const setDetail = (id: string, operator: OperatorChange, place: string, source: string) => {
    const machine = knownMachines.get(id);
    if (!machine || !rec?.units[id]) return;
    const t = Date.now();
    set((d) => {
      const unit = d.shifts[key]?.units[id];
      if (!unit) return;
      const current = unit.op[unit.op.length - 1];
      if (operator && (current?.operatorId !== operator.id || current.n !== operator.name)) {
        unit.op.push({ t, n: operator.name, operatorId: operator.id });
      } else if (operator === null && current?.n) {
        unit.op.push({ t, n: "" });
      }
      const places = machine.type === "Haul truck" ? unit.dump : unit.loc;
      if (cur(places) !== place.trim()) places.push({ t, n: place.trim() });
      if (machine.type === "Excavator") {
        unit.source = unit.source ?? [];
        if (cur(unit.source) !== source.trim()) unit.source.push({ t, n: source.trim() });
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
      d.adate = rec.date;
    });
    say(`${fmt(fuel)} L sent to Actuals for ${rec.date} ${rec.shift}.`);
  };

  /* ---------------- derived ---------------- */

  const digUnits = rec
    ? Object.keys(rec.units)
        .filter((id) => knownMachines.get(id)?.type === "Excavator")
        .sort()
    : [];

  const onBoard = rec
    ? Object.keys(rec.units).filter(
        (id) => !rec.units[id].exc && knownMachines.get(id)?.type !== "Excavator"
      )
    : [];

  const tray = s.machines.filter(
    (m) =>
      !rec?.units[m.id] &&
      (m.id + " " + m.make + " " + m.model).toLowerCase().includes(q.trim().toLowerCase())
  );

  const overview = useMemo(() => dispatchSummary(rec?.units ?? {}, knownMachines), [rec, knownMachines]);
  const [windowStart, windowEnd] = shiftWin(date, shift, s.dayStart);
  const codeUnit = codeFor ? { id: codeFor, m: knownMachines.get(codeFor) } : null;
  const activeTumGroup = codeUnit ? filterFor(codeUnit.id) : "ready";
  const machineForCodes = codeUnit?.m;
  const matchingCodes = machineForCodes ? Object.values(CODE).filter((entry) =>
    TUM_GROUPS[activeTumGroup].categories.includes(entry.cat) &&
    appliesTo(entry, machineForCodes.type) &&
    `${entry.code} ${entry.d}`.toLowerCase().includes(codeQ.trim().toLowerCase())
  ) : [];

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

  const toggleModifierSelect = (id: string, at: number) => {
    const previous = modifierSelection.current;
    // Control-click can arrive as both a click and a context-menu event on macOS.
    if (previous?.id === id && at - previous.at < 120) return;
    modifierSelection.current = { id, at };
    toggleSelect(id);
  };

  const bulkReassign = (excId: string | null) => {
    selected.forEach((truckId) => assign(truckId, excId));
    setSelected(new Set());
    say(excId ? `${selected.size} trucks → ${excId}` : `${selected.size} trucks unassigned.`);
  };

  const renderCard = (id: string, inExc = false) => {
    const u: Unit | undefined = rec?.units[id];
    const m = knownMachines.get(id);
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
    const source = m.type === "Excavator" ? cur(u.source ?? []) : "";
    const elapsed = (rec!.end ?? now) - (last?.t ?? rec!.start);
    const isTruck = m.type === "Haul truck";
    const isSelected = selected.has(id);
    const isEditable = rec!.state === "live";
    const canBulkSelect = isTruck && inExc && isEditable;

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
        onClickCapture={(e) => {
          if (!canBulkSelect || (!e.ctrlKey && !e.metaKey)) return;
          e.preventDefault();
          e.stopPropagation();
          toggleModifierSelect(id, e.timeStamp);
        }}
        onContextMenu={(e) => {
          if (canBulkSelect && (e.ctrlKey || e.metaKey)) {
            e.preventDefault();
            toggleModifierSelect(id, e.timeStamp);
          } else openMenu(e, id);
        }}
        className={`group @container rounded-lg border bg-card transition-shadow hover:shadow-[var(--shadow)] ${
          dragId === id ? "opacity-40" : ""
        } ${isSelected ? "border-orange ring-2 ring-orange/30" : "border-line"} ${inExc ? "" : "border-l-2"}`}
        style={!inExc && cat && !isSelected ? { borderLeftColor: cat.c } : undefined}
      >
        <div className="flex min-w-0 flex-wrap items-start gap-2 p-2.5">
          {canBulkSelect ? (
            <label className="mt-1 flex cursor-pointer items-center" title="Tick or Ctrl/⌘-click the card to select for bulk reassignment">
              <input
                type="checkbox"
                aria-label={`Select ${id} for bulk reassignment`}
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
            <div className="flex min-w-0 flex-wrap items-center gap-x-2">
              <b className="shrink-0 font-mono text-xs tracking-wide text-ink">{m.id}</b>
              {"archivedAt" in m && <span className="font-mono text-[0.55rem] uppercase text-mut" title="Removed from the active fleet">Removed</span>}
              <button
                type="button"
                aria-label={`Edit operator and location for ${id}`}
                aria-haspopup="dialog"
                onClick={() => openDetails(id)}
                title={`${m.make} ${m.model}`}
                className={`min-w-0 truncate text-left font-mono text-[0.6rem] transition-colors hover:text-hi ${
                  op ? "text-ink/80" : "text-mut"
                }`}
              >
                {op || "Add operator"}
              </button>
            </div>
            {(place || source) && (
              <button
                type="button"
                aria-label={`Edit location and source for ${id}`}
                aria-haspopup="dialog"
                onClick={() => openDetails(id)}
                className="mt-1 flex max-w-full items-center gap-1 text-left font-mono text-[0.6rem] text-mut transition-colors hover:text-hi"
              >
                <User aria-hidden className="size-3 shrink-0" />
                <span className="min-w-0 truncate">
                  {place && <>{m.type === "Haul truck" ? "→ " : ""}{place}</>}
                  {source && <>{place ? " · " : ""}Source: {source}</>}
                  {!place && !source && "Set location"}
                </span>
              </button>
            )}
          </div>
          <div className="order-last flex min-w-0 basis-full items-center justify-between gap-1.5 @min-[20rem]:order-none @min-[20rem]:basis-auto @min-[20rem]:flex-col @min-[20rem]:items-end">
            <button
              type="button"
              onClick={() => openCodePicker(id)}
              title={code ? `${code.code} ${code.d}` : "Set status code"}
              aria-label={`Change status code for ${id} (showing ${TUM_GROUPS[filterFor(id)].label} codes)`}
              className="flex max-w-[11rem] min-w-0 items-center gap-1.5 border px-1.5 py-1 font-mono text-[0.6rem] uppercase tracking-wider transition-transform hover:scale-[1.03]"
              style={
                cat
                  ? { borderColor: cat.c + "80", background: cat.c + "1f", color: "var(--ink)" }
                  : undefined
              }
            >
              {cat && <CodeDot cat={code!.cat} />}
              <b>{code?.code ?? "—"}</b>
              <span className="min-w-0 truncate">{code?.d ?? "set code"}</span>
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
        {commentFor?.shiftKey === key && commentFor.id === id && commentFor.index === u.ev.length - 1 ? (
          <form
            className="px-3 pb-2"
            onSubmit={(e) => { e.preventDefault(); saveComment(); }}
            onDragStart={(e) => e.preventDefault()}
          >
            <div className="flex items-start gap-2">
              <MessageSquare aria-hidden className="mt-2 size-3.5 shrink-0 text-mut" />
              <div className="min-w-0 flex-1">
                <textarea
                  autoFocus
                  aria-label={`Status comment for ${id}`}
                  rows={1}
                  value={commentDraft}
                  onChange={(e) => setCommentDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Escape") { e.preventDefault(); closeCommentEditor(); }
                  }}
                  placeholder="Add a comment…"
                  className={`${inputCls} min-h-9 resize-y !px-3 !py-2 text-xs [field-sizing:content]`}
                />
                <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2">
                  <span className="font-mono text-[0.58rem] text-mut">Also appears in the equipment log</span>
                  <div className="flex items-center gap-1">
                    <Btn type="button" variant="ghost" onClick={closeCommentEditor} className="!px-3 !py-1.5 text-xs">
                      Cancel
                    </Btn>
                    <Btn type="submit" variant="hi" className="!px-3 !py-1.5 text-xs">
                      Save comment
                    </Btn>
                  </div>
                </div>
              </div>
            </div>
          </form>
        ) : (
          <button
            type="button"
            onClick={() => last && editComment(id, u.ev.length - 1)}
            aria-label={`${last?.comment ? "Edit" : "Add"} status comment for ${id}`}
            title={last?.comment || "Add an optional status comment"}
            className={`flex w-full items-center gap-2 px-3 pb-2 text-left text-xs transition-colors hover:text-hi ${last?.comment ? "text-ink/75" : "text-mut"}`}
          >
            <MessageSquare aria-hidden className="size-3.5 shrink-0" />
            {last?.comment && <span className="truncate">{last.comment}</span>}
          </button>
        )}
        <fieldset
          className="flex flex-nowrap items-center gap-1 overflow-hidden border-t border-line/70 px-2 py-1.5"
          onPointerDown={(e) => e.stopPropagation()}
        >
          <legend className="sr-only">Filter TUM status descriptions for {id}</legend>
          <div className="grid min-w-0 flex-1 grid-cols-4 gap-1">
            {TUM_ORDER.map((group) => {
              const info = TUM_GROUPS[group];
              const active = filterFor(id) === group;
              return (
                <label
                  key={group}
                  title={`Show ${info.label.toLowerCase()} TUM codes for ${id}`}
                  className={`flex min-w-0 cursor-pointer items-center justify-center gap-1 rounded-full border px-1 py-1 font-mono text-[0.55rem] leading-none transition-colors ${
                    active ? "bg-tint font-bold text-ink" : "border-line text-mut hover:bg-tint"
                  }`}
                  style={active ? { borderColor: info.color } : { borderColor: "var(--line)" }}
                >
                  <input
                    type="radio"
                    name={`tum-filter-${key}-${id}`}
                    value={group}
                    checked={active}
                    onChange={() => setTumFilters((filters) => ({ ...filters, [`${key}|${id}`]: group }))}
                    aria-label={`${info.label} TUM codes for ${id}`}
                    className="peer sr-only"
                  />
                  <i
                    aria-hidden
                    className="size-2 shrink-0 rounded-full peer-focus-visible:ring-2 peer-focus-visible:ring-hi peer-focus-visible:ring-offset-2"
                    style={{ background: info.color }}
                  />
                  <span className="truncate">{info.label}</span>
                </label>
              );
            })}
          </div>
        </fieldset>
      </div>
    );
  };

  /* ---------------- render ---------------- */

  return (
    <div>
      <PageHead
        kicker={`${longDate(date)} · ${shift} · window ${clock(windowStart)}–${clock(windowEnd)}`}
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
              aria-label="Dispatch date"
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
                const current = nowShift(s.dayStart);
                setDate(current.date);
                setShift(current.shift);
              }}
            >
              Now
            </Btn>
            {rec?.state === "live" && (
              <Btn variant="danger" onClick={endShift}>
                <Square className="size-3.5" /> End shift
              </Btn>
            )}
          </>
        }
      />

      {!rec ? (
        <Panel title="Board" right={
          <Btn variant="hi" onClick={startShift}>
            <Play className="size-3.5" /> Start shift
          </Btn>
        }>
          <Empty
            title="No shift open for this date"
            hint={`Start the ${shift} shift of ${dl(date)} to drag machines onto the board, assign haul trucks to excavators and record status codes live.`}
          />
        </Panel>
      ) : (
        <>
          <DispatchOverview summary={overview}>
            {rec.state === "closed" && (
              <Btn variant="hi" onClick={startShift}>
                <Play className="size-3.5" /> Reopen shift
              </Btn>
            )}
          </DispatchOverview>
          <div className="grid gap-4 lg:grid-cols-[clamp(16.5rem,20%,19rem)_minmax(0,1fr)]">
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
                  TYPES
                    .map((t) => ({ t, list: tray.filter((m) => m.type === t) }))
                    .filter((g) => g.list.length)
                    .map((g) => (
                      <div key={g.t}>
                        <div className="mb-1.5 flex items-center justify-between">
                          <span className="font-mono text-[0.6rem] uppercase tracking-wider text-mut">
                            {PLURAL[g.t]}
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
                                onDragEnd={() => { setDragId(null); setOverDig(false); }}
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
            <div className="flex min-w-0 flex-col gap-4">
              <div className="flex flex-1 flex-col">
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
                    <span className="font-mono text-[0.58rem] text-mut">Ctrl/⌘-click cards or tick boxes to toggle trucks.</span>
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
                <div
                  data-testid="dig-drop-zone"
                  onDragOver={(e) => {
                    e.preventDefault();
                    setOverDig(true);
                  }}
                  onDragLeave={(e) => {
                    if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOverDig(false);
                  }}
                  onDrop={(e) => {
                    e.preventDefault();
                    setOverDig(false);
                    setDragId(null);
                    const id = e.dataTransfer.getData("text/plain");
                    if (id && !rec.units[id]) addUnit(id);
                  }}
                  className={`flex min-h-[280px] flex-1 flex-col gap-3 rounded-lg border border-dashed p-3 transition-colors ${
                    overDig ? "border-hi bg-hi/5" : "border-line2"
                  }`}
                >
                  {digUnits.length > 0 && (
                    <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,21.5rem),1fr))] gap-3">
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
                            e.stopPropagation();
                            setOverDig(false);
                            setOverExc(excId);
                          }}
                          onDragLeave={() => setOverExc((v) => (v === excId ? null : v))}
                          onDrop={(e) => {
                            e.preventDefault();
                            e.stopPropagation();
                            setOverDig(false);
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
                  )}
                  <div className="flex flex-1 flex-col items-center justify-center px-4 py-6 text-center">
                    <p className={`font-mono text-[0.65rem] uppercase tracking-wider ${overDig ? "text-hi" : "text-mut"}`}>
                      {overDig ? "Release to add to the shift" : digUnits.length ? "Drop machines here to add them to the shift" : "No excavator on the shift"}
                    </p>
                    <p className="mt-2 text-sm text-mut">
                      {digUnits.length
                        ? "Drop a haul truck on an excavator above to assign it."
                        : "Drag an excavator anywhere in this area to start assigning haul trucks to it."}
                    </p>
                  </div>
                </div>
              </div>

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
                  title="Other operational units"
                  right={<Chip>{onBoard.length}</Chip>}
                >
                  <p className="mb-3 text-sm text-mut">
                    Dozers, graders, drills, auxiliary equipment and trucks not assigned to an excavator.
                  </p>
                  {onBoard.length ? (
                    <div className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,21rem),1fr))] gap-2.5">
                      {onBoard.map((id) => renderCard(id))}
                    </div>
                  ) : (
                    <p className={`py-5 text-center font-mono text-[0.65rem] uppercase tracking-wider ${overExc ? "text-hi" : "text-mut"}`}>
                      Drop machines here to add them to the shift
                    </p>
                  )}
                </Panel>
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
              openDetails(menu.id);
              setMenu(null);
            }}
            className="flex w-full items-center gap-2 px-3 py-2 text-left font-mono text-[0.7rem] uppercase tracking-wider text-ink transition-colors hover:bg-tint"
          >
            <User className="size-3.5" /> Operator &amp; location
          </button>
          <button
            onClick={() => {
              openCodePicker(menu.id);
              setMenu(null);
            }}
            className="flex w-full items-center gap-2 px-3 py-2 text-left font-mono text-[0.7rem] uppercase tracking-wider text-ink transition-colors hover:bg-tint"
          >
            <i className="size-2 shrink-0 rounded-full" style={{ background: TUM_GROUPS[filterFor(menu.id)].color }} />
            Change status code
            <span className="ml-auto text-[0.57rem] text-mut">{TUM_GROUPS[filterFor(menu.id)].label}</span>
          </button>
          {knownMachines.get(menu.id)?.type === "Haul truck" && (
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
        onClose={() => { setCodeFor(null); setCodeQ(""); }}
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
        <div className="border-b border-line bg-card px-3 py-2.5">
          <p className="font-mono text-[0.67rem] text-ink">
            Showing <span className="font-bold" style={{ color: TUM_GROUPS[activeTumGroup].color }}>{TUM_GROUPS[activeTumGroup].label}</span> TUM codes for this machine.
          </p>
          <p className="mt-1 text-xs text-mut">Select a description to record the status. Add an optional comment directly on the machine card.</p>
        </div>
        <div className="p-3">
          {TUM_GROUPS[activeTumGroup].categories.map((cat) => {
            const list = matchingCodes.filter((entry) => entry.cat === cat);
            if (!list.length) return null;
            return (
              <section key={cat} className="mb-4 last:mb-0">
                <div className="mb-2 flex items-center gap-2">
                  <CodeDot cat={cat} />
                  <span className="font-mono text-[0.6rem] uppercase tracking-wider text-mut">
                    {CATS[cat].n} · {CATS[cat].tc}
                  </span>
                  <span className="h-px flex-1 bg-line" />
                </div>
                <div className="grid gap-1.5 sm:grid-cols-2">
                  {list.map((entry) => (
                    <button
                      key={entry.code}
                      type="button"
                      onClick={() => codeUnit && setCode(codeUnit.id, entry.code, Date.now())}
                      aria-label={`Set ${entry.code} ${entry.d} for ${codeUnit?.id ?? "machine"}`}
                      className="flex items-center gap-2 border border-line bg-tint px-2.5 py-2 text-left transition-colors hover:border-hi"
                    >
                      <b className="font-mono text-xs tabular-nums">{entry.code}</b>
                      <span className="truncate font-mono text-[0.68rem] uppercase text-mut">
                        {entry.d}
                      </span>
                    </button>
                  ))}
                </div>
              </section>
            );
          })}
          {codeUnit?.m && !matchingCodes.length && (
            <p role="status" className="py-6 text-center font-mono text-[0.65rem] uppercase tracking-wider text-mut">
              No {TUM_GROUPS[activeTumGroup].label.toLowerCase()} codes match for this machine type{codeQ.trim() ? " and search" : ""}.
            </p>
          )}
        </div>
      </Modal>

      {/* ---------------- operator / location ---------------- */}
      {detailMachine && detailUnit && (
        <DetailModal
          key={`${key}/${detailMachine.id}`}
          machine={detailMachine}
          unit={detailUnit}
          dumpCounts={Object.fromEntries(overview.dumps.map(({ name, trucks }) => [name, trucks.length]))}
          workAreas={[...new Set([
            ...(rec ? Object.values(rec.units).map((unit) => cur(unit.loc)).filter(Boolean) : []),
            ...WORK_AREAS,
          ])].sort()}
          onClose={() => setDetailFor(null)}
          onSave={(operator, place, source) => setDetail(detailMachine.id, operator, place, source)}
          onManage={() => {
            dispatchNav.date = date;
            dispatchNav.shift = shift;
            go("operators");
          }}
        />
      )}
    </div>
  );
}

function DetailModal({
  machine,
  unit,
  dumpCounts,
  workAreas,
  onClose,
  onSave,
  onManage,
}: {
  machine: Machine;
  unit: Unit;
  dumpCounts: Record<string, number>;
  workAreas: string[];
  onClose: () => void;
  onSave: (operator: OperatorChange, place: string, source: string) => void;
  onManage: () => void;
}) {
  const choice = useOperatorChoice(machine);
  const isTruck = machine.type === "Haul truck";
  const isDigUnit = machine.type === "Excavator";
  const options = isTruck
    ? [...new Set([...Object.keys(dumpCounts), ...DUMP_LOCATIONS])]
    : WORK_AREAS;
  const current = cur(unit.op);
  const [place, setPlace] = useState(() => cur(isTruck ? unit.dump : unit.loc));
  const [source, setSource] = useState(() => cur(unit.source ?? []));
  const listId = `place-options-${machine.id}`;
  const sourceListId = `source-options-${machine.id}`;

  return (
    <Modal open onClose={onClose} title={`${machine.id} — operator & location`}>
      <form
        className="space-y-4 p-4"
        onSubmit={(e) => {
          e.preventDefault();
          if (!choice.invalid) onSave(choice.operator, place, source);
        }}
      >
        <OperatorField choice={choice} current={current} onManage={onManage} />
        <Field
          label={isTruck ? "Dump location" : "Work location"}
          hint={
            isTruck
              ? "Type a dump name — it will appear in Dump assignments at the top of the board. Leave blank to clear."
              : "Where this machine works."
          }
        >
          {isTruck ? (
            <>
              <TextInput
                aria-label="Dump location"
                autoFocus={!choice.eligible.length && !current}
                list={listId}
                value={place}
                onChange={(e) => setPlace(e.target.value)}
                placeholder="e.g. Crusher 1, Waste Dump East…"
              />
              <datalist id={listId}>
                {options.map((name) => (
                  <option
                    key={name}
                    value={name}
                    label={dumpCounts[name] ? `${dumpCounts[name]} ${dumpCounts[name] === 1 ? "truck" : "trucks"}` : undefined}
                  />
                ))}
              </datalist>
            </>
          ) : (
            <>
              <TextInput
                aria-label="Work location"
                autoFocus={!choice.eligible.length && !current}
                list={listId}
                value={place}
                onChange={(e) => setPlace(e.target.value)}
                placeholder="e.g. Pit South, ROM Floor…"
              />
              <datalist id={listId}>
                {workAreas.map((name) => (
                  <option key={name} value={name} />
                ))}
              </datalist>
            </>
          )}
        </Field>
        {isDigUnit && (
          <Field
            label="Source location"
            hint="Specific working area for this dig unit (leave blank to clear)."
          >
            <TextInput
              aria-label="Source location"
              list={sourceListId}
              value={source}
              onChange={(e) => setSource(e.target.value)}
              placeholder="e.g. Bench 12, Push 4…"
            />
            <datalist id={sourceListId}>
              {[...new Set([
                ...(unit.source ?? []).map((stamp) => stamp.n).filter(Boolean),
                ...workAreas,
              ])].map((name) => (
                <option key={name} value={name} />
              ))}
            </datalist>
          </Field>
        )}
        <div className="flex justify-end gap-2 border-t border-line pt-3">
          <Btn type="button" variant="ghost" onClick={onClose}>Cancel</Btn>
          <Btn type="submit" variant="hi" disabled={choice.invalid}>Save</Btn>
        </div>
      </form>
    </Modal>
  );
}
