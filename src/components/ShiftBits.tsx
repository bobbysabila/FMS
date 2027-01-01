"use client";

import { useState } from "react";
import {
  shiftModel,
  useStoreSelector,
  type ShiftRec,
  type State,
} from "../lib/store";
import { CATS, CAT_ORDER, CODE, clock, dur, fmt, hh, pct1, type CatKey } from "../data/ffp";
import { Btn, Chip, CodeDot, Kpi, MachineIcon, Panel, Segmented } from "./ui";
import { Download, FileText, Send } from "lucide-react";

const selectShiftState = (state: State) => ({
  machines: state.machines,
  archivedMachines: state.archivedMachines,
  dayStart: state.dayStart,
});

function useShiftState() {
  return useStoreSelector(selectShiftState);
}

export function Timeline({ rec, now }: { rec: ShiftRec; now: number }) {
  const s = useShiftState();
  const model = shiftModel(s, rec, now);
  const { ws, we, end } = model;
  const span = Math.max(1, we - ws);
  const p = (t: number) => ((t - ws) / span) * 100;

  const ticks: number[] = [];
  for (let t = ws; t <= we; t += 2 * 3600000) ticks.push(t);

  const cats = new Set<string>();
  model.units.forEach((u) =>
    rec.units[u.id].ev.forEach((e) => {
      const c = CODE[e.c];
      if (c) cats.add(c.cat);
    })
  );

  return (
    <div>
      <div className="overflow-x-auto">
        <div className="min-w-[720px]">
          {/* axis */}
          <div className="relative ml-32 mb-1 h-5">
            {ticks.map((t, i) => (
              <span
                key={t}
                className={`absolute top-0 font-mono text-[0.58rem] text-mut ${
                  i === 0 ? "translate-x-0" : i === ticks.length - 1 ? "-translate-x-full" : "-translate-x-1/2"
                }`}
                style={{ left: `${p(t)}%` }}
              >
                {clock(t)}
              </span>
            ))}
          </div>

          <div className="space-y-1">
            {model.units.map((u) => {
              const ev = rec.units[u.id].ev;
              const segs: { left: number; width: number; c: number; cat: CatKey; comment?: string }[] = [];
              ev.forEach((e, i) => {
                const t0 = Math.max(e.t, ws);
                const t1 = Math.min(i + 1 < ev.length ? ev[i + 1].t : end, end);
                if (t1 <= t0) return;
                const code = CODE[e.c];
                if (!code) return;
                segs.push({
                  left: p(t0),
                  width: ((t1 - t0) / span) * 100,
                  c: e.c,
                  cat: code.cat,
                  comment: e.comment,
                });
              });
              return (
                <div key={u.id} className="flex items-center gap-2">
                  <div className="flex w-32 shrink-0 items-center gap-1.5 overflow-hidden">
                    <MachineIcon type={u.m.type} className="size-4 shrink-0 text-mut" />
                    <b className="truncate font-mono text-[0.68rem]">{u.id}</b>
                  </div>
                  <div className="relative h-6 flex-1 overflow-hidden border border-line bg-tint">
                    {segs.map((sg, i) => (
                      <div
                        key={i}
                        title={`${sg.c} ${CODE[sg.c].d} · ${dur((sg.width / 100) * span)}${sg.comment ? `\n${sg.comment}` : ""}`}
                        className="absolute inset-y-0 border-r border-bg/50"
                        style={{
                          left: `${sg.left}%`,
                          width: `${sg.width}%`,
                          background: CATS[sg.cat].c,
                          opacity: 0.92,
                        }}
                      >
                        {sg.width > 5 && (
                          <span className="block truncate px-1.5 font-mono text-[0.58rem] font-bold leading-6 text-[#10151c]">
                            {sg.c}
                          </span>
                        )}
                      </div>
                    ))}
                    {rec.state === "live" && now >= ws && now <= we && (
                      <div
                        className="absolute inset-y-0 w-0.5 bg-sb"
                        style={{ left: `${p(now)}%` }}
                      />
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-line pt-3 font-mono text-[0.6rem] uppercase tracking-wider text-mut">
        {CAT_ORDER.filter((c) => cats.has(c)).map((c) => (
          <span key={c} className="inline-flex items-center gap-1.5">
            <i className="size-2.5" style={{ background: CATS[c].c }} />
            {CATS[c].n} · {CATS[c].tc}
          </span>
        ))}
        <span className="inline-flex items-center gap-1.5">
          <i className="w-4 bg-sb" style={{ height: 2 }} /> now
        </span>
      </div>
    </div>
  );
}

export function SummaryPanel({
  rec,
  now,
  onSend,
}: {
  rec: ShiftRec;
  now: number;
  onSend?: () => void;
}) {
  const s = useShiftState();
  const m = shiftModel(s, rec, now);
  const on = Object.keys(rec.units).length;
  const tot = m.top.reduce((a, t) => a + t.ms, 0) || 1;
  const [delayView, setDelayView] = useState<"total" | "per-unit">("total");

  const doXlsx = async () => {
    const { exportShiftXLSX } = await import("../lib/exports");
    exportShiftXLSX(s, rec, now);
  };
  const doPdf = async () => {
    const { exportShiftPDF } = await import("../lib/exports");
    exportShiftPDF(s, rec, now);
  };

  return (
    <Panel
      title="Shift summary"
      right={
        <Chip tone={rec.state === "live" ? "dl" : "neutral"}>
          {rec.shift} · {rec.date}
        </Chip>
      }
    >
      <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-5">
        <Kpi label="Units on shift" value={String(on)} sub="ever on this shift" />
        <Kpi label="Availability" value={pct1(m.K.avail)} sub="time not down" accent="var(--up)" />
        <Kpi label="Utilisation" value={pct1(m.K.util)} sub="operating ÷ available" accent="var(--dl)" />
        <Kpi label="Production" value={pct1(m.K.prod)} sub={`${hh(m.K.ot)} h in Ready`} accent="#92d050" />
        <Kpi label="Est. fuel" value={fmt(m.fuel) + " L"} sub="operating hours × rate" accent="var(--hi)" />
      </div>

      <div className="mb-5 overflow-x-auto">
        <table className="tbl min-w-[820px]">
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
              <th className="n">Avail.</th>
              <th className="n">Util.</th>
              <th className="n">Est. fuel</th>
            </tr>
          </thead>
          <tbody>
            {m.units.map((u) => (
              <tr key={u.id}>
                <td>
                  <span className="flex items-center gap-2">
                    <MachineIcon type={u.m.type} className="size-4 text-mut" />
                    <b className="font-mono text-xs">{u.id}</b>
                  </span>
                </td>
                <td className="text-mut">{u.m.type}</td>
                <td>{u.allOps.length ? u.allOps.join(" → ") : <span className="text-mut">—</span>}</td>
                <td className="font-mono text-xs">{u.allExcs.length ? u.allExcs.join(" → ") : "—"}</td>
                <td className="text-mut">{u.allPlaces.length ? u.allPlaces.join(" → ") : "—"}</td>
                <td className="n tabular-nums">{hh(u.M.ot)}</td>
                <td className="n tabular-nums">{hh(u.M.od)}</td>
                <td className="n tabular-nums">{hh(u.M.os)}</td>
                <td className="n tabular-nums" style={{ color: u.M.dn > 0 ? "var(--dn)" : undefined }}>
                  {hh(u.M.dn)}
                </td>
                <td className="n tabular-nums">{pct1(u.M.avail)}</td>
                <td className="n tabular-nums">{pct1(u.M.util)}</td>
                <td className="n tabular-nums">{fmt(u.fuel)}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <td colSpan={5}>Fleet total</td>
              <td className="n tabular-nums">{hh(m.K.ot)}</td>
              <td className="n tabular-nums">{hh(m.K.od)}</td>
              <td className="n tabular-nums">{hh(m.K.os)}</td>
              <td className="n tabular-nums">{hh(m.K.dn)}</td>
              <td className="n tabular-nums">{pct1(m.K.avail)}</td>
              <td className="n tabular-nums">{pct1(m.K.util)}</td>
              <td className="n tabular-nums">{fmt(m.fuel)}</td>
            </tr>
          </tfoot>
        </table>
      </div>

      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-mono text-[0.65rem] uppercase tracking-[0.18em] text-mut">
          Top delays and losses
        </h3>
        <Segmented<"total" | "per-unit">
          size="sm"
          value={delayView}
          onChange={setDelayView}
          options={[
            { value: "total", label: "Fleet total" },
            { value: "per-unit", label: "Per equipment" },
          ]}
        />
      </div>
      {delayView === "total" ? (
        m.top.length ? (
          <ul className="space-y-2.5">
            {m.top.map((t) => (
              <li key={t.code} className="grid grid-cols-[minmax(140px,1fr)_2fr_auto] items-center gap-3">
                <span className="flex items-center gap-2 truncate font-mono text-[0.7rem]">
                  <CodeDot cat={t.cat as CatKey} />
                  <b>{t.code}</b> <span className="truncate text-mut">{t.d}</span>
                </span>
                <span className="h-3 rounded-full bg-tint overflow-hidden">
                  <span
                    className="block h-3 rounded-full transition-[width] duration-700"
                    style={{
                      width: `${(t.ms / m.top[0].ms) * 100}%`,
                      background: CATS[t.cat].c,
                    }}
                  />
                </span>
                <span className="font-mono text-[0.65rem] tabular-nums text-mut">
                  {hh(t.ms)} h · {pct1(t.ms / tot)}
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="font-mono text-xs text-mut">No delays recorded.</p>
        )
      ) : (
        <div className="space-y-5">
          {m.units.map((u) => {
            const uTot = Object.values(u.M.code).reduce((a, v) => a + v, 0) || 1;
            const uTop = Object.entries(u.M.code)
              .filter(([k]) => CODE[+k] && CODE[+k].cat !== "OT")
              .map(([k, v]) => ({ code: +k, d: CODE[+k].d, cat: CODE[+k].cat, ms: v }))
              .sort((a, b) => b.ms - a.ms)
              .slice(0, 5);
            if (!uTop.length) return null;
            return (
              <div key={u.id}>
                <div className="mb-2 flex items-center gap-2">
                  <MachineIcon type={u.m.type} className="size-4 text-mut" />
                  <b className="font-mono text-xs">{u.id}</b>
                  <span className="font-mono text-[0.6rem] text-mut">{u.m.make} {u.m.model}</span>
                </div>
                <ul className="space-y-1.5 pl-6">
                  {uTop.map((t) => (
                    <li key={t.code} className="grid grid-cols-[minmax(120px,1fr)_2fr_auto] items-center gap-3">
                      <span className="flex items-center gap-2 truncate font-mono text-[0.65rem]">
                        <CodeDot cat={t.cat as CatKey} />
                        <b>{t.code}</b> <span className="truncate text-mut">{t.d}</span>
                      </span>
                      <span className="h-2.5 rounded-full bg-tint overflow-hidden">
                        <span
                          className="block h-2.5 rounded-full"
                          style={{
                            width: `${(t.ms / uTop[0].ms) * 100}%`,
                            background: CATS[t.cat].c,
                          }}
                        />
                      </span>
                      <span className="font-mono text-[0.6rem] tabular-nums text-mut">
                        {hh(t.ms)} h · {pct1(t.ms / uTot)}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            );
          })}
        </div>
      )}

      <p className="mt-4 border-t border-line pt-3 font-mono text-[0.6rem] leading-relaxed text-mut">
        Availability is time not down (BLO, BL, PL). Utilisation is operating time (OT + OD)
        divided by operating plus standby time (OS), per the standard time usage model.
        Estimated fuel counts operating time at each model&apos;s burn rate.
      </p>

      <div className="mt-4 flex flex-wrap gap-2">
        <Btn onClick={doXlsx}>
          <Download className="size-3.5" /> Export Excel
        </Btn>
        <Btn onClick={doPdf}>
          <FileText className="size-3.5" /> Export PDF
        </Btn>
        {onSend && (
          <Btn variant="hi" onClick={onSend}>
            <Send className="size-3.5" /> Send hours to Actuals
          </Btn>
        )}
      </div>
    </Panel>
  );
}
