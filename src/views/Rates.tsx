"use client";

import { useMemo, useState } from "react";
import { downloadXLSX, useStore, type MStatus, type Priority } from "../lib/store";
import { TYPES } from "../data/ffp";
import {
  Chip,
  MachineIcon,
  PageHead,
  Panel,
  Segmented,
  SelectInput,
  StatusBadge,
} from "../components/ui";
import { Download, Search } from "lucide-react";

type SortBy = "id" | "make" | "model" | "type" | "rate" | "status";

export default function Rates() {
  const { s, set, say } = useStore();
  const [q, setQ] = useState("");
  const [type, setType] = useState("");
  const [make, setMake] = useState("");
  const [status, setStatus] = useState("");
  const [by, setBy] = useState<SortBy>("id");
  const [dir, setDir] = useState<1 | -1>(1);

  const makes = useMemo(
    () => Array.from(new Set(s.machines.map((m) => m.make))).sort(),
    [s.machines]
  );

  const rows = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return s.machines
      .filter(
        (m) =>
          (!needle || (m.id + " " + m.make + " " + m.model).toLowerCase().includes(needle)) &&
          (!type || m.type === type) &&
          (!make || m.make === make) &&
          (!status || m.status === status)
      )
      .sort((a, b) => {
        const va = a[by];
        const vb = b[by];
        if (typeof va === "number" && typeof vb === "number") return (va - vb) * dir;
        return String(va).localeCompare(String(vb)) * dir;
      });
  }, [s.machines, q, type, make, status, by, dir]);

  const counts = {
    up: s.machines.filter((m) => m.status === "up").length,
    standby: s.machines.filter((m) => m.status === "standby").length,
    down: s.machines.filter((m) => m.status === "down").length,
  };

  const patch = (id: string, fn: (m: (typeof s.machines)[number]) => void) =>
    set((d) => {
      const m = d.machines.find((x) => x.id === id);
      if (m) fn(m);
    });

  const setStatusOf = (id: string, st: MStatus) => {
    patch(id, (m) => (m.status = st));
    say(`${id} → ${st.toUpperCase()}`);
  };

  const exportXls = () =>
    downloadXLSX("fleet-burn-rates.xlsx", [
      {
        name: "Burn Rates",
        rows: [
          ["Fleet no.", "Make", "Model", "Type", "L/hr", "Status", "Priority"],
          ...rows.map((m) => [m.id, m.make, m.model, m.type, m.rate, m.status, m.priority]),
        ],
      },
    ]);

  const th = (key: SortBy, label: string, numeric = false) => (
    <th
      className={`${numeric ? "n " : ""}cursor-pointer select-none transition-colors hover:text-ink`}
      onClick={() => {
        if (by === key) setDir((d) => (d === 1 ? -1 : 1));
        else {
          setBy(key);
          setDir(1);
        }
      }}
    >
      {label}
      {by === key ? (dir === 1 ? " ▲" : " ▼") : ""}
    </th>
  );

  return (
    <div>
      <PageHead
        kicker="(Fleet list & burn rates)"
        title="Burn rates"
        right={
          <>
            <Chip tone="up">{counts.up} up</Chip>
            <Chip tone="sb">{counts.standby} standby</Chip>
            <Chip tone="dn">{counts.down} down</Chip>
            <button
              onClick={exportXls}
              className="inline-flex items-center gap-2 border border-line2 bg-card px-3.5 py-2 font-mono text-[0.7rem] uppercase tracking-[0.12em] text-ink transition-colors hover:border-mut hover:bg-tint"
            >
              <Download className="size-3.5" /> CSV
            </button>
          </>
        }
      />

      <Panel className="mb-4" bodyClass="p-3">
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
          <div className="flex items-center gap-2 border border-line bg-tint px-3">
            <Search className="size-4 shrink-0 text-mut" />
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Search fleet no., make or model…"
              className="w-full bg-transparent py-2 font-mono text-sm text-ink outline-none placeholder:text-mut"
            />
          </div>
          <SelectInput value={type} onChange={(e) => setType(e.target.value)} aria-label="Filter by type">
            <option value="">All types</option>
            {TYPES.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </SelectInput>
          <SelectInput value={make} onChange={(e) => setMake(e.target.value)} aria-label="Filter by make">
            <option value="">All makes</option>
            {makes.map((m) => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
          </SelectInput>
          <SelectInput
            value={status}
            onChange={(e) => setStatus(e.target.value)}
            aria-label="Filter by status"
          >
            <option value="">All statuses</option>
            <option value="up">Up</option>
            <option value="standby">Standby</option>
            <option value="down">Down</option>
          </SelectInput>
        </div>
      </Panel>

      <Panel title={`${rows.length} machines`} bodyClass="p-0">
        <div className="overflow-x-auto">
          <table className="tbl min-w-[880px]">
            <thead>
              <tr>
                {th("id", "Fleet no.")}
                {th("make", "Make")}
                {th("model", "Model")}
                {th("type", "Type")}
                {th("rate", "L/hr", true)}
                <th>Priority</th>
                {th("status", "Status")}
              </tr>
            </thead>
            <tbody>
              {rows.map((m) => (
                <tr key={m.id}>
                  <td>
                    <span className="flex items-center gap-2">
                      <MachineIcon type={m.type} className="size-4 text-mut" />
                      <b className="font-mono">{m.id}</b>
                    </span>
                  </td>
                  <td>{m.make}</td>
                  <td className="text-mut">{m.model}</td>
                  <td className="text-mut">{m.type}</td>
                  <td className="n">
                    <input
                      type="number"
                      min={0}
                      step={1}
                      value={m.rate}
                      aria-label={`Burn rate for ${m.id}`}
                      onChange={(e) =>
                        patch(m.id, (x) => (x.rate = Math.max(0, Number(e.target.value) || 0)))
                      }
                      className="w-20 border border-line bg-tint px-2 py-1 text-right font-mono text-xs tabular-nums text-ink outline-none focus:border-hi"
                    />
                  </td>
                  <td>
                    <select
                      value={m.priority}
                      aria-label={`Priority for ${m.id}`}
                      onChange={(e) => patch(m.id, (x) => (x.priority = e.target.value as Priority))}
                      className="border border-line bg-tint px-2 py-1 font-mono text-[0.68rem] uppercase text-ink outline-none focus:border-hi"
                    >
                      <option>High</option>
                      <option>Normal</option>
                      <option>Low</option>
                    </select>
                  </td>
                  <td>
                    <Segmented<MStatus>
                      size="sm"
                      value={m.status}
                      onChange={(v) => setStatusOf(m.id, v)}
                      options={[
                        { value: "up", label: "Up" },
                        { value: "standby", label: "Sby" },
                        { value: "down", label: "Down" },
                      ]}
                    />
                  </td>
                </tr>
              ))}
              {!rows.length && (
                <tr>
                  <td colSpan={7}>
                    <p className="py-8 text-center font-mono text-xs uppercase tracking-wider text-mut">
                      No machines match those filters.
                    </p>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        <div className="flex flex-wrap items-center gap-4 border-t border-line px-4 py-3 font-mono text-[0.62rem] uppercase tracking-wider text-mut">
          <span>Statuses drive planning &amp; dispatch:</span>
          <StatusBadge status="up" />
          <span>· works</span>
          <StatusBadge status="standby" />
          <span>· available, not required</span>
          <StatusBadge status="down" />
          <span>· excluded from plans and the tray</span>
        </div>
      </Panel>
    </div>
  );
}
