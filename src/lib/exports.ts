"use client";

/**
 * Styled XLSX & PDF export for shift summaries.
 * Uses xlsx-js-style for coloured/bordered Excel cells,
 * and renders a styled HTML document in a new window for PDF printing.
 */
import XLSX from "xlsx-js-style";
import {
  shiftModel,
  type State,
  type ShiftRec,
  type ShiftUnit,
} from "./store";
import {
  CATS,
  CODE,
  fmt,
  hh,
  pct1,
  longDate,
  type CatKey,
} from "../data/ffp";

/* ============================================================
   XLSX export helpers
   ============================================================ */

type ShiftExportState = Pick<State, "machines" | "archivedMachines" | "dayStart">;

type CellStyle = {
  font?: { bold?: boolean; color?: { rgb: string }; sz?: number; name?: string };
  fill?: { fgColor?: { rgb: string } };
  border?: Record<string, { style: string; color: { rgb: string } }>;
  alignment?: { horizontal?: string; vertical?: string; wrapText?: boolean };
  numFmt?: string;
};

const BORDER_THIN = { style: "thin", color: { rgb: "CCCCCC" } };
const BORDERS: CellStyle["border"] = {
  top: BORDER_THIN,
  bottom: BORDER_THIN,
  left: BORDER_THIN,
  right: BORDER_THIN,
};

const HDR_STYLE: CellStyle = {
  font: { bold: true, color: { rgb: "FFFFFF" }, sz: 10, name: "Arial" },
  fill: { fgColor: { rgb: "17181B" } },
  border: BORDERS,
  alignment: { horizontal: "center", vertical: "center" },
};

const CELL: CellStyle = {
  font: { sz: 10, name: "Arial" },
  border: BORDERS,
  alignment: { vertical: "center" },
};

const CELL_NUM: CellStyle = {
  ...CELL,
  alignment: { horizontal: "right", vertical: "center" },
};

const CELL_BOLD: CellStyle = {
  ...CELL,
  font: { bold: true, sz: 10, name: "Arial" },
};

const FOOTER_STYLE: CellStyle = {
  font: { bold: true, sz: 10, name: "Arial", color: { rgb: "FFFFFF" } },
  fill: { fgColor: { rgb: "333333" } },
  border: BORDERS,
  alignment: { horizontal: "right", vertical: "center" },
};

const FOOTER_L: CellStyle = { ...FOOTER_STYLE, alignment: { horizontal: "left", vertical: "center" } };

function sc(val: string | number, style: CellStyle) {
  return { v: val, t: typeof val === "number" ? ("n" as const) : ("s" as const), s: style };
}

function perUnitDelays(u: ShiftUnit) {
  const uTot = Object.values(u.M.code).reduce((a, v) => a + v, 0) || 1;
  return Object.entries(u.M.code)
    .filter(([k]) => CODE[+k] && CODE[+k].cat !== "OT")
    .map(([k, v]) => ({ code: +k, d: CODE[+k].d, cat: CODE[+k].cat as CatKey, ms: v, pct: v / uTot }))
    .sort((a, b) => b.ms - a.ms)
    .slice(0, 8);
}

function catColor(cat: CatKey) {
  return CATS[cat].c.replace("#", "");
}

export function exportShiftXLSX(state: ShiftExportState, rec: ShiftRec, now: number) {
  const m = shiftModel(state, rec, now);
  const tot = m.top.reduce((a, t) => a + t.ms, 0) || 1;

  const wb = XLSX.utils.book_new();

  /* ---- Sheet 1: Summary ---- */
  const rows: ReturnType<typeof sc>[][] = [];

  // Title
  rows.push([
    sc(`Shift Summary — ${rec.shift === "day" ? "Day" : "Night"} shift, ${longDate(rec.date)}`, {
      font: { bold: true, sz: 14, name: "Arial", color: { rgb: "17181B" } },
    }),
  ]);
  rows.push([]);

  // KPI row
  rows.push([
    sc("Units on shift", HDR_STYLE),
    sc("Availability", HDR_STYLE),
    sc("Utilisation", HDR_STYLE),
    sc("Production", HDR_STYLE),
    sc("Est. fuel (L)", HDR_STYLE),
  ]);
  rows.push([
    sc(Object.keys(rec.units).length, { ...CELL_NUM, font: { bold: true, sz: 16, name: "Arial" } }),
    sc(pct1(m.K.avail), { ...CELL_NUM, font: { bold: true, sz: 16, name: "Arial", color: { rgb: "16A34A" } } }),
    sc(pct1(m.K.util), { ...CELL_NUM, font: { bold: true, sz: 16, name: "Arial", color: { rgb: "F59E0B" } } }),
    sc(pct1(m.K.prod), { ...CELL_NUM, font: { bold: true, sz: 16, name: "Arial", color: { rgb: "92D050" } } }),
    sc(fmt(m.fuel), { ...CELL_NUM, font: { bold: true, sz: 16, name: "Arial", color: { rgb: "FF5A1F" } } }),
  ]);
  rows.push([]);

  // Unit table
  const th = [
    "Unit",
    "Type",
    "Operator(s)",
    "Excavator(s)",
    "Location / dump",
    "Ready h",
    "Delay h",
    "Standby h",
    "Down h",
    "Avail.",
    "Util.",
    "Est. fuel",
  ];
  rows.push(th.map((h) => sc(h, HDR_STYLE)));

  m.units.forEach((u) => {
    rows.push([
      sc(u.id, CELL_BOLD),
      sc(u.m.type, CELL),
      sc(u.allOps.join(" → ") || "—", CELL),
      sc(u.allExcs.join(" → ") || "—", CELL),
      sc(u.allPlaces.join(" → ") || "—", CELL),
      sc(Number(hh(u.M.ot)), CELL_NUM),
      sc(Number(hh(u.M.od)), CELL_NUM),
      sc(Number(hh(u.M.os)), CELL_NUM),
      sc(Number(hh(u.M.dn)), CELL_NUM),
      sc(pct1(u.M.avail), CELL_NUM),
      sc(pct1(u.M.util), CELL_NUM),
      sc(Math.round(u.fuel), CELL_NUM),
    ]);
  });

  rows.push([
    sc("Fleet total", FOOTER_L),
    sc("", FOOTER_STYLE),
    sc("", FOOTER_STYLE),
    sc("", FOOTER_STYLE),
    sc("", FOOTER_STYLE),
    sc(Number(hh(m.K.ot)), FOOTER_STYLE),
    sc(Number(hh(m.K.od)), FOOTER_STYLE),
    sc(Number(hh(m.K.os)), FOOTER_STYLE),
    sc(Number(hh(m.K.dn)), FOOTER_STYLE),
    sc(pct1(m.K.avail), FOOTER_STYLE),
    sc(pct1(m.K.util), FOOTER_STYLE),
    sc(Math.round(m.fuel), FOOTER_STYLE),
  ]);

  rows.push([]);
  rows.push([sc("Top delays and losses (Fleet total)", { font: { bold: true, sz: 11, name: "Arial" } })]);
  rows.push([
    sc("Code", HDR_STYLE),
    sc("Description", HDR_STYLE),
    sc("Category", HDR_STYLE),
    sc("Hours", HDR_STYLE),
    sc("Share", HDR_STYLE),
  ]);
  m.top.forEach((t) => {
    rows.push([
      sc(t.code, CELL_BOLD),
      sc(t.d, CELL),
      sc(`${CATS[t.cat].n} · ${CATS[t.cat].tc}`, {
        ...CELL,
        font: { sz: 10, name: "Arial", color: { rgb: catColor(t.cat) } },
        fill: { fgColor: { rgb: catColor(t.cat) + "22" } },
      }),
      sc(hh(t.ms), CELL_NUM),
      sc(pct1(t.ms / tot), CELL_NUM),
    ]);
  });

  const ws = XLSX.utils.aoa_to_sheet(rows);
  ws["!cols"] = [
    { wch: 14 },
    { wch: 14 },
    { wch: 24 },
    { wch: 20 },
    { wch: 24 },
    { wch: 10 },
    { wch: 10 },
    { wch: 12 },
    { wch: 10 },
    { wch: 10 },
    { wch: 10 },
    { wch: 12 },
  ];
  ws["!merges"] = [{ s: { r: 0, c: 0 }, e: { r: 0, c: 11 } }];
  XLSX.utils.book_append_sheet(wb, ws, "Summary");

  /* ---- Sheet 2: Per Equipment Delays ---- */
  const rows2: ReturnType<typeof sc>[][] = [];
  rows2.push([sc("Top delays and losses (Per equipment)", { font: { bold: true, sz: 12, name: "Arial" } })]);
  rows2.push([]);

  m.units.forEach((u) => {
    const uTop = perUnitDelays(u);
    if (!uTop.length) return;
    rows2.push([
      sc(`${u.id} — ${u.m.make} ${u.m.model} (${u.m.type})`, {
        font: { bold: true, sz: 11, name: "Arial", color: { rgb: "FF5A1F" } },
      }),
    ]);
    rows2.push([
      sc("Code", HDR_STYLE),
      sc("Description", HDR_STYLE),
      sc("Category", HDR_STYLE),
      sc("Hours", HDR_STYLE),
      sc("Share", HDR_STYLE),
    ]);
    uTop.forEach((t) => {
      rows2.push([
        sc(t.code, CELL_BOLD),
        sc(t.d, CELL),
        sc(`${CATS[t.cat].n} · ${CATS[t.cat].tc}`, {
          ...CELL,
          font: { sz: 10, name: "Arial", color: { rgb: catColor(t.cat) } },
        }),
        sc(hh(t.ms), CELL_NUM),
        sc(pct1(t.pct), CELL_NUM),
      ]);
    });
    rows2.push([]);
  });

  const ws2 = XLSX.utils.aoa_to_sheet(rows2);
  ws2["!cols"] = [{ wch: 10 }, { wch: 30 }, { wch: 20 }, { wch: 10 }, { wch: 10 }];
  XLSX.utils.book_append_sheet(wb, ws2, "Per Equipment");

  XLSX.writeFile(wb, `shift-summary-${rec.date}-${rec.shift}.xlsx`);
}

/* ============================================================
   PDF export (opens styled HTML in new window → browser print)
   ============================================================ */

function barHtml(pct: number, color: string) {
  return `<div style="height:14px;background:#1E1F23;border-radius:7px;overflow:hidden"><div style="height:100%;width:${Math.max(1, pct)}%;background:${color};border-radius:7px"></div></div>`;
}

function escapeReportText(value: string) {
  return value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
}

export function exportShiftPDF(state: ShiftExportState, rec: ShiftRec, now: number) {
  const m = shiftModel(state, rec, now);
  const tot = m.top.reduce((a, t) => a + t.ms, 0) || 1;

  const css = `
    *{margin:0;padding:0;box-sizing:border-box}
    body{font-family:'Segoe UI','Arial',sans-serif;background:#111214;color:#ECE8E1;padding:32px;font-size:13px}
    h1{font-size:22px;font-weight:800;margin-bottom:4px;color:#ECE8E1}
    .sub{font-size:12px;color:#9B9D9F;margin-bottom:28px}
    .kpis{display:grid;grid-template-columns:repeat(5,1fr);gap:12px;margin-bottom:28px}
    .kpi{border:1px solid #2A2B30;border-radius:10px;padding:16px;background:#17181B}
    .kpi .label{font-size:10px;text-transform:uppercase;letter-spacing:0.08em;color:#9B9D9F;font-weight:700;margin-bottom:8px}
    .kpi .val{font-size:26px;font-weight:800;line-height:1}
    table{width:100%;border-collapse:collapse;margin-bottom:24px;font-size:12px}
    thead th{background:#17181B;color:#9B9D9F;padding:10px 12px;text-align:left;font-size:10px;text-transform:uppercase;letter-spacing:0.08em;font-weight:700;border-bottom:2px solid #2A2B30}
    thead th.n{text-align:right}
    tbody td{padding:9px 12px;border-bottom:1px solid #1E1F23;color:#ECE8E1}
    tbody td.n{text-align:right;font-variant-numeric:tabular-nums}
    tbody td b{font-weight:700}
    tfoot td{padding:9px 12px;font-weight:700;background:#17181B;color:#ECE8E1;border-top:2px solid #2A2B30}
    tfoot td.n{text-align:right;font-variant-numeric:tabular-nums}
    h2{font-size:14px;font-weight:700;margin:24px 0 12px;color:#ECE8E1;text-transform:uppercase;letter-spacing:0.06em;border-bottom:1px solid #2A2B30;padding-bottom:8px}
    .delay-row{display:grid;grid-template-columns:200px 1fr 100px;gap:12px;align-items:center;padding:5px 0;font-size:12px}
    .delay-code{display:flex;align-items:center;gap:8px}
    .dot{width:10px;height:10px;border-radius:50%;flex-shrink:0}
    .delay-val{text-align:right;color:#9B9D9F;font-variant-numeric:tabular-nums}
    .unit-hdr{font-size:13px;font-weight:700;margin:16px 0 8px;color:#FF5A1F}
    .note{font-size:10px;color:#6B6D71;margin-top:20px;line-height:1.6;border-top:1px solid #2A2B30;padding-top:12px}
    .brand{display:flex;justify-content:space-between;align-items:center;margin-top:28px;padding-top:12px;border-top:1px solid #2A2B30}
    .brand .name{font-weight:800;font-size:14px}
    .brand .ts{font-size:10px;color:#6B6D71}
    @media print{body{padding:16px}@page{size:A4 landscape;margin:12mm}}
  `;

  let html = `<!doctype html><html><head><meta charset="utf-8"><title>Shift Summary — ${escapeReportText(rec.date)} ${escapeReportText(rec.shift)}</title><style>${css}</style></head><body>`;
  html += `<h1>Shift Summary</h1>`;
  html += `<div class="sub">${longDate(rec.date)} · ${rec.shift === "day" ? "Day" : "Night"} shift</div>`;

  // KPIs
  html += `<div class="kpis">`;
  const kpis = [
    { l: "Units on shift", v: String(Object.keys(rec.units).length), c: "#ECE8E1" },
    { l: "Availability", v: pct1(m.K.avail), c: "#34d399" },
    { l: "Utilisation", v: pct1(m.K.util), c: "#fbbf24" },
    { l: "Production", v: pct1(m.K.prod), c: "#92d050" },
    { l: "Est. fuel", v: fmt(m.fuel) + " L", c: "#FF5A1F" },
  ];
  kpis.forEach((k) => {
    html += `<div class="kpi"><div class="label">${k.l}</div><div class="val" style="color:${k.c}">${k.v}</div></div>`;
  });
  html += `</div>`;

  // Unit table
  html += `<table><thead><tr>`;
  [
    "Unit",
    "Type",
    "Operator(s)",
    "Excavator(s)",
    "Location / dump",
    "Ready h",
    "Delay h",
    "Standby h",
    "Down h",
    "Avail.",
    "Util.",
    "Est. fuel",
  ].forEach((h, i) => {
    html += `<th${i >= 5 ? ' class="n"' : ""}>${h}</th>`;
  });
  html += `</tr></thead><tbody>`;
  m.units.forEach((u) => {
    html += `<tr>`;
    html += `<td><b>${escapeReportText(u.id)}</b></td>`;
    html += `<td>${escapeReportText(u.m.type)}</td>`;
    html += `<td>${escapeReportText(u.allOps.join(" → ") || "—")}</td>`;
    html += `<td>${escapeReportText(u.allExcs.join(" → ") || "—")}</td>`;
    html += `<td>${escapeReportText(u.allPlaces.join(" → ") || "—")}</td>`;
    html += `<td class="n">${hh(u.M.ot)}</td>`;
    html += `<td class="n">${hh(u.M.od)}</td>`;
    html += `<td class="n">${hh(u.M.os)}</td>`;
    html += `<td class="n"${u.M.dn > 0 ? ' style="color:#fb7185"' : ""}>${hh(u.M.dn)}</td>`;
    html += `<td class="n">${pct1(u.M.avail)}</td>`;
    html += `<td class="n">${pct1(u.M.util)}</td>`;
    html += `<td class="n">${fmt(u.fuel)}</td>`;
    html += `</tr>`;
  });
  html += `</tbody><tfoot><tr>`;
  html += `<td colspan="5">Fleet total</td>`;
  html += `<td class="n">${hh(m.K.ot)}</td><td class="n">${hh(m.K.od)}</td><td class="n">${hh(m.K.os)}</td><td class="n">${hh(m.K.dn)}</td>`;
  html += `<td class="n">${pct1(m.K.avail)}</td><td class="n">${pct1(m.K.util)}</td><td class="n">${fmt(m.fuel)}</td>`;
  html += `</tr></tfoot></table>`;

  // Top delays — fleet total
  html += `<h2>Top Delays and Losses — Fleet Total</h2>`;
  if (m.top.length) {
    m.top.forEach((t) => {
      const pct = m.top[0].ms > 0 ? (t.ms / m.top[0].ms) * 100 : 0;
      html += `<div class="delay-row">`;
      html += `<div class="delay-code"><span class="dot" style="background:${CATS[t.cat].c}"></span><b>${t.code}</b> ${t.d}</div>`;
      html += barHtml(pct, CATS[t.cat].c);
      html += `<div class="delay-val">${hh(t.ms)} h · ${pct1(t.ms / tot)}</div>`;
      html += `</div>`;
    });
  } else {
    html += `<p style="color:#6B6D71;font-style:italic">No delays recorded.</p>`;
  }

  // Top delays — per equipment
  html += `<h2>Top Delays and Losses — Per Equipment</h2>`;
  m.units.forEach((u) => {
    const uTop = perUnitDelays(u);
    if (!uTop.length) return;
    html += `<div class="unit-hdr">${escapeReportText(u.id)} — ${escapeReportText(u.m.make)} ${escapeReportText(u.m.model)} (${escapeReportText(u.m.type)})</div>`;
    uTop.forEach((t) => {
      const pctW = uTop[0].ms > 0 ? (t.ms / uTop[0].ms) * 100 : 0;
      html += `<div class="delay-row">`;
      html += `<div class="delay-code"><span class="dot" style="background:${CATS[t.cat].c}"></span><b>${t.code}</b> ${t.d}</div>`;
      html += barHtml(pctW, CATS[t.cat].c);
      html += `<div class="delay-val">${hh(t.ms)} h · ${pct1(t.pct)}</div>`;
      html += `</div>`;
    });
  });

  html += `<div class="note">Availability is time not down (BLO, BL, PL). Utilisation is operating time (OT + OD) divided by operating plus standby time (OS), per the standard time usage model. Estimated fuel counts operating time at each model's burn rate.</div>`;
  html += `<div class="brand"><div class="name">Fleet Management System</div><div class="ts">Generated ${new Date().toLocaleString()}</div></div>`;
  html += `</body></html>`;

  const w = window.open("", "_blank");
  if (w) {
    w.document.write(html);
    w.document.close();
    setTimeout(() => w.print(), 600);
  }
}
