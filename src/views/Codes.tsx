"use client";

import { useMemo, useState } from "react";
import { CATS, CAT_ORDER, CODES, PLURAL, TYPES, type CatKey } from "../data/ffp";
import { Chip, CodeDot, PageHead, Panel, SelectInput } from "../components/ui";
import { Search } from "lucide-react";

const TL_MAP: Record<string, string> = {
  "Haul truck": "T",
  Excavator: "D",
  Dozer: "Z",
  Grader: "G",
  Drill: "R",
  Aux: "A",
  Other: "A",
};

export default function Codes() {
  const [q, setQ] = useState("");
  const [cat, setCat] = useState("");
  const [type, setType] = useState("");

  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return CODES.filter(
      (c) =>
        (!cat || c.cat === cat) &&
        (!type || c.ty === "*" || c.ty.includes(TL_MAP[type] || "A")) &&
        (!needle || (c.code + " " + c.d).toLowerCase().includes(needle))
    );
  }, [q, cat, type]);

  const grouped = CAT_ORDER.map((c) => ({ cat: c, list: filtered.filter((f) => f.cat === c) })).filter(
    (g) => g.list.length
  );

  return (
    <div>
      <PageHead
        kicker="(Time usage model — OK Tedi Operations Metrics Book)"
        title="Code book"
        right={
          <Chip tone="hi">
            {filtered.length} / {CODES.length} codes
          </Chip>
        }
      />

      <Panel className="mb-4" bodyClass="p-3">
        <div className="grid gap-3 md:grid-cols-[1fr_200px_220px]">
          <div className="flex items-center gap-2 border border-line bg-tint px-3">
            <Search className="size-4 shrink-0 text-mut" />
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Search code or description…"
              className="w-full bg-transparent py-2 font-mono text-sm text-ink outline-none placeholder:text-mut"
            />
          </div>
          <SelectInput value={cat} onChange={(e) => setCat(e.target.value)} aria-label="Filter by category">
            <option value="">All categories</option>
            {CAT_ORDER.map((c) => (
              <option key={c} value={c}>
                {CATS[c].n} · {CATS[c].tc}
              </option>
            ))}
          </SelectInput>
          <SelectInput value={type} onChange={(e) => setType(e.target.value)} aria-label="Filter by machine type">
            <option value="">All machine types</option>
            {TYPES.map((t) => (
              <option key={t} value={t}>
                {PLURAL[t]}
              </option>
            ))}
          </SelectInput>
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          {CAT_ORDER.map((c) => (
            <button
              key={c}
              onClick={() => setCat(cat === c ? "" : c)}
              className={`inline-flex items-center gap-1.5 border px-2.5 py-1 font-mono text-[0.62rem] uppercase tracking-wider transition-colors ${
                cat === c ? "border-hi bg-hi/15 text-ink" : "border-line text-mut hover:border-mut"
              }`}
            >
              <CodeDot cat={c} />
              {CATS[c].n} · {CATS[c].tc}
            </button>
          ))}
        </div>
      </Panel>

      {!grouped.length && (
        <Panel>
          <p className="py-8 text-center font-mono text-xs uppercase tracking-wider text-mut">
            No codes match those filters.
          </p>
        </Panel>
      )}

      <div className="grid gap-4 lg:grid-cols-2">
        {grouped.map((g) => (
          <Panel
            key={g.cat}
            title={`${CATS[g.cat].n} · ${CATS[g.cat].tc}`}
            right={<Chip>{g.list.length}</Chip>}
            bodyClass="p-0"
          >
            <div className="max-h-[520px] overflow-y-auto">
              <table className="tbl">
                <thead>
                  <tr>
                    <th>Code</th>
                    <th>Description</th>
                    <th>Applies to</th>
                  </tr>
                </thead>
                <tbody>
                  {g.list.map((c) => (
                    <tr key={c.code + c.d}>
                      <td>
                        <span className="flex items-center gap-2">
                          <CodeDot cat={c.cat as CatKey} />
                          <b className="font-mono tabular-nums">{c.code}</b>
                        </span>
                      </td>
                      <td className="uppercase">{c.d}</td>
                      <td>
                        <span className="font-mono text-[0.62rem] uppercase tracking-wider text-mut">
                          {c.ty === "*"
                            ? "all types"
                            : TYPES.filter((t) => c.ty.includes(TL_MAP[t])).join(", ") || "—"}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Panel>
        ))}
      </div>
    </div>
  );
}
