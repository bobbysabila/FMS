"use client";

import { fmt, longDate } from "../data/ffp";
import {
  MOVEMENT_LABELS,
  type EquipmentTimeSummary,
  type MovementBreakdown,
  type ProductionReportModel,
} from "./production-report";
import type { ProductionMovement } from "./store";

const BORDER = { style: "thin", color: { rgb: "CBD5E1" } };
const BORDERS = { top: BORDER, bottom: BORDER, left: BORDER, right: BORDER };
const TITLE_STYLE = {
  font: { bold: true, sz: 18, name: "Arial", color: { rgb: "17202B" } },
  alignment: { vertical: "center" },
};
const SUBTITLE_STYLE = {
  font: { sz: 10, name: "Arial", color: { rgb: "475569" } },
  alignment: { vertical: "center", wrapText: true },
};
const SECTION_STYLE = {
  font: { bold: true, sz: 11, name: "Arial", color: { rgb: "FFFFFF" } },
  fill: { fgColor: { rgb: "24364B" } },
  border: BORDERS,
  alignment: { vertical: "center" },
};
const HEADER_STYLE = {
  font: { bold: true, sz: 9, name: "Arial", color: { rgb: "FFFFFF" } },
  fill: { fgColor: { rgb: "334155" } },
  border: BORDERS,
  alignment: { horizontal: "center", vertical: "center", wrapText: true },
};
const CELL_STYLE = {
  font: { sz: 9, name: "Arial", color: { rgb: "17202B" } },
  border: BORDERS,
  alignment: { vertical: "center", wrapText: true },
};
const NUM_STYLE = {
  ...CELL_STYLE,
  alignment: { horizontal: "right", vertical: "center" },
  numFmt: "#,##0.00;[Red]-#,##0.00;–",
};
const INT_STYLE = {
  ...CELL_STYLE,
  alignment: { horizontal: "right", vertical: "center" },
  numFmt: "#,##0;[Red]-#,##0;–",
};
const TOTAL_STYLE = {
  font: { bold: true, sz: 9, name: "Arial", color: { rgb: "17202B" } },
  fill: { fgColor: { rgb: "E2E8F0" } },
  border: BORDERS,
  alignment: { vertical: "center", wrapText: true },
};
const TOTAL_NUM_STYLE = {
  ...TOTAL_STYLE,
  alignment: { horizontal: "right", vertical: "center" },
  numFmt: "#,##0.00;[Red]-#,##0.00;–",
};
const TOTAL_INT_STYLE = {
  ...TOTAL_NUM_STYLE,
  numFmt: "#,##0;[Red]-#,##0;–",
};
const MOVEMENTS: ProductionMovement[] = ["expit", "rehandle", "inpit"];
const TIME_HEADINGS = ["Ready", "Delays", "Standby", "PL", "BL", "BLO", "Total", "Avail.", "UoA"];

function cell(value: string | number, style: object = CELL_STYLE) {
  return { v: value, t: typeof value === "number" ? "n" as const : "s" as const, s: style };
}

function textValue(value: string | number | null | undefined) {
  return String(value ?? "").replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;").replaceAll("'", "&#39;");
}

function shiftLabel(shift: "day" | "night") {
  return shift === "day" ? "Day" : "Night";
}

function percent(value: number | null) {
  return value == null ? "—" : `${Math.round(value * 100)}%`;
}

function numberText(value: number, decimals = 2) {
  return fmt(value, decimals);
}

function timeValues(time: EquipmentTimeSummary) {
  return [
    numberText(time.ready),
    numberText(time.delays),
    numberText(time.standby),
    numberText(time.planned),
    numberText(time.breakdown),
    numberText(time.other),
    numberText(time.total),
    percent(time.availability),
    percent(time.uoa),
  ];
}

function aggregateTime(summaries: EquipmentTimeSummary[]): EquipmentTimeSummary {
  const total = summaries.reduce((out, time) => ({
    ready: out.ready + time.ready,
    delays: out.delays + time.delays,
    standby: out.standby + time.standby,
    planned: out.planned + time.planned,
    breakdown: out.breakdown + time.breakdown,
    other: out.other + time.other,
    total: out.total + time.total,
  }), { ready: 0, delays: 0, standby: 0, planned: 0, breakdown: 0, other: 0, total: 0 });
  const available = total.ready + total.delays + total.standby;
  return {
    ...total,
    operating: total.ready,
    availability: total.total > 0 ? available / total.total : null,
    uoa: total.total > 0 ? (available > 0 ? total.ready / available : 0) : null,
  };
}

function aggregateMovements(rows: { movement: MovementBreakdown }[]): MovementBreakdown {
  const result: MovementBreakdown = {
    expit: { loads: 0, tonnes: 0 },
    rehandle: { loads: 0, tonnes: 0 },
    inpit: { loads: 0, tonnes: 0 },
  };
  for (const row of rows) {
    for (const movement of MOVEMENTS) {
      result[movement].loads += row.movement[movement].loads;
      result[movement].tonnes += row.movement[movement].tonnes;
    }
  }
  return result;
}

function timeCells(time: EquipmentTimeSummary, total = false) {
  const numberStyle = total ? TOTAL_NUM_STYLE : NUM_STYLE;
  const textStyle = total ? TOTAL_STYLE : CELL_STYLE;
  return [
    cell(time.ready, numberStyle),
    cell(time.delays, numberStyle),
    cell(time.standby, numberStyle),
    cell(time.planned, numberStyle),
    cell(time.breakdown, numberStyle),
    cell(time.other, numberStyle),
    cell(time.total, numberStyle),
    cell(percent(time.availability), textStyle),
    cell(percent(time.uoa), textStyle),
  ];
}

function headerCells(labels: string[]) {
  return labels.map((label) => cell(label, HEADER_STYLE));
}

export async function exportProductionXLSX(model: ProductionReportModel) {
  const loaded = await import("xlsx-js-style");
  const XLSX = loaded.default;
  const workbook = XLSX.utils.book_new();
  const rows: object[][] = [];
  const merges: { s: { r: number; c: number }; e: { r: number; c: number } }[] = [];
  const mergeAcross = (row: number, start: number, end: number) => merges.push({ s: { r: row, c: start }, e: { r: row, c: end } });
  const mergeDown = (row: number, column: number) => merges.push({ s: { r: row, c: column }, e: { r: row + 1, c: column } });
  const addSection = (title: string) => {
    const row = rows.length;
    rows.push([cell(title.toUpperCase(), SECTION_STYLE)]);
    mergeAcross(row, 0, 22);
  };

  rows.push([cell("PRODUCTION SUMMARY REPORT", TITLE_STYLE)]);
  mergeAcross(0, 0, 22);
  rows.push([cell(`Report date: ${longDate(model.date)} · Day and Night shifts`, SUBTITLE_STYLE)]);
  mergeAcross(1, 0, 22);
  rows.push([cell(`Equipment selected: ${model.selectedMachineIds.join(", ") || "None"}`, SUBTITLE_STYLE)]);
  mergeAcross(2, 0, 22);
  rows.push([]);

  addSection("Excavators");
  rows.push(headerCells([
    "Equipment", "Asset description", "Shift", "Source", "Location", "Tonnes", "Tonnes / operating hour", ...TIME_HEADINGS,
  ]));
  for (const row of model.excavators) {
    rows.push([
      cell(row.machine.id), cell(`${row.machine.make} ${row.machine.model}`), cell(shiftLabel(row.shift)),
      cell(row.sources.join(" / ") || "Not recorded"), cell(row.location || "Not recorded"),
      cell(row.tonnes, NUM_STYLE), cell(row.tonnesPerOperatingHour ?? "—", row.tonnesPerOperatingHour == null ? CELL_STYLE : NUM_STYLE),
      ...timeCells(row.time),
    ]);
  }
  if (model.excavators.length) {
    const totalTime = aggregateTime(model.excavators.map((row) => row.time));
    const totalTonnes = model.excavators.reduce((sum, row) => sum + row.tonnes, 0);
    const totalHours = model.excavators.reduce((sum, row) => sum + row.operatingHours, 0);
    rows.push([
      cell("TOTAL", TOTAL_STYLE), cell("", TOTAL_STYLE), cell("", TOTAL_STYLE), cell("", TOTAL_STYLE), cell("", TOTAL_STYLE),
      cell(totalTonnes, TOTAL_NUM_STYLE), cell(totalHours > 0 ? totalTonnes / totalHours : "—", totalHours > 0 ? TOTAL_NUM_STYLE : TOTAL_STYLE),
      ...timeCells(totalTime, true),
    ]);
  } else {
    rows.push([cell("No selected or referenced excavators.", CELL_STYLE)]);
    mergeAcross(rows.length - 1, 0, 15);
  }
  rows.push([]);

  addSection("Hauling Fleet / Production");
  const haulingGroupRow = rows.length;
  rows.push([
    cell("Equipment", HEADER_STYLE), cell("Asset description", HEADER_STYLE), cell("Shift", HEADER_STYLE), cell("Excavator", HEADER_STYLE),
    cell("Ex-pit", HEADER_STYLE), cell("", HEADER_STYLE), cell("Rehandle", HEADER_STYLE), cell("", HEADER_STYLE),
    cell("In-pit", HEADER_STYLE), cell("", HEADER_STYLE), cell("Total", HEADER_STYLE), cell("", HEADER_STYLE),
    cell("Source", HEADER_STYLE), cell("Destination", HEADER_STYLE), cell("Time category", HEADER_STYLE),
  ]);
  const haulingSubRow = rows.length;
  rows.push([
    cell("", HEADER_STYLE), cell("", HEADER_STYLE), cell("", HEADER_STYLE), cell("", HEADER_STYLE),
    ...headerCells(["Load count", "Tonnes", "Load count", "Tonnes", "Load count", "Tonnes", "Load count", "Tonnes", "", "", ...TIME_HEADINGS]),
  ]);
  for (const column of [0, 1, 2, 3, 12, 13]) mergeDown(haulingGroupRow, column);
  for (const [start, end] of [[4, 5], [6, 7], [8, 9], [10, 11], [14, 22]]) mergeAcross(haulingGroupRow, start, end);
  for (const row of model.haulingFleet) {
    rows.push([
      cell(row.machine.id), cell(`${row.machine.make} ${row.machine.model}`), cell(shiftLabel(row.shift)),
      cell(row.loadingUnitIds.join(" / ") || "—"),
      ...MOVEMENTS.flatMap((movement) => [cell(row.movement[movement].loads, INT_STYLE), cell(row.movement[movement].tonnes, NUM_STYLE)]),
      cell(row.totalLoads, INT_STYLE), cell(row.totalTonnes, NUM_STYLE),
      cell(row.sources.join(" / ") || "Not recorded"), cell(row.destinations.join(" / ") || "Not recorded"),
      ...timeCells(row.time),
    ]);
  }
  if (model.haulingFleet.length) {
    const movements = aggregateMovements(model.haulingFleet);
    const time = aggregateTime(model.haulingFleet.map((row) => row.time));
    rows.push([
      cell("TOTAL", TOTAL_STYLE), cell("", TOTAL_STYLE), cell("", TOTAL_STYLE), cell("", TOTAL_STYLE),
      ...MOVEMENTS.flatMap((movement) => [cell(movements[movement].loads, TOTAL_INT_STYLE), cell(movements[movement].tonnes, TOTAL_NUM_STYLE)]),
      cell(model.haulingFleet.reduce((sum, row) => sum + row.totalLoads, 0), TOTAL_INT_STYLE),
      cell(model.haulingFleet.reduce((sum, row) => sum + row.totalTonnes, 0), TOTAL_NUM_STYLE),
      cell("", TOTAL_STYLE), cell("", TOTAL_STYLE), ...timeCells(time, true),
    ]);
  } else {
    rows.push([cell("No haul trucks are selected.", CELL_STYLE)]);
    mergeAcross(rows.length - 1, 0, 22);
  }
  rows.push([]);

  addSection("Auxiliary");
  const auxiliaryGroupRow = rows.length;
  rows.push([
    cell("Equipment", HEADER_STYLE), cell("Asset description", HEADER_STYLE), cell("Shift", HEADER_STYLE),
    cell("Location", HEADER_STYLE), cell("Task", HEADER_STYLE), cell("Time category", HEADER_STYLE),
  ]);
  const auxiliarySubRow = rows.length;
  rows.push([cell("", HEADER_STYLE), cell("", HEADER_STYLE), cell("", HEADER_STYLE), cell("", HEADER_STYLE), cell("", HEADER_STYLE), ...headerCells(TIME_HEADINGS)]);
  for (const column of [0, 1, 2, 3, 4]) mergeDown(auxiliaryGroupRow, column);
  mergeAcross(auxiliaryGroupRow, 5, 13);
  for (const row of model.auxiliary) {
    rows.push([
      cell(row.machine.id), cell(`${row.machine.make} ${row.machine.model}`), cell(shiftLabel(row.shift)),
      cell(row.location || ""), cell(row.task || ""), ...timeCells(row.time),
    ]);
  }
  if (model.auxiliary.length) {
    rows.push([
      cell("TOTAL", TOTAL_STYLE), cell("", TOTAL_STYLE), cell("", TOTAL_STYLE), cell("", TOTAL_STYLE), cell("", TOTAL_STYLE),
      ...timeCells(aggregateTime(model.auxiliary.map((row) => row.time)), true),
    ]);
  } else {
    rows.push([cell("No selected auxiliary equipment.", CELL_STYLE)]);
    mergeAcross(rows.length - 1, 0, 13);
  }
  rows.push([]);

  addSection("Main Variance");
  const varianceHeaderRow = rows.length;
  rows.push(headerCells(["Shift", "Main variance / notes", "Activity"]));
  const varianceRows = [
    ["Day", model.details.dayVariance ?? "", model.details.dayActivities ?? ""],
    ["Night", model.details.nightVariance ?? "", model.details.nightActivities ?? ""],
  ];
  for (const values of varianceRows) {
    rows.push([cell(values[0]), cell(values[1]), cell(values[2])]);
  }
  for (let row = varianceHeaderRow; row < varianceHeaderRow + 3; row++) mergeAcross(row, 2, 5);
  rows.push([]);
  rows.push(headerCells(["Shift", "Equipment", "Loading unit", "Source", "Destination", "Movement", "Load count", "Tonnes"]));
  for (const row of model.mainVarianceProduction) {
    rows.push([
      cell(shiftLabel(row.shift)), cell(row.equipmentId), cell(row.loadingUnitId || "—"),
      cell(row.sourceLocation || "Not recorded"), cell(row.dumpLocation || "Not recorded"),
      cell(MOVEMENT_LABELS[row.movement]), cell(row.loads, INT_STYLE), cell(row.tonnes, NUM_STYLE),
    ]);
  }
  if (model.mainVarianceProduction.length) {
    rows.push([
      cell("TOTAL", TOTAL_STYLE), cell("", TOTAL_STYLE), cell("", TOTAL_STYLE), cell("", TOTAL_STYLE), cell("", TOTAL_STYLE), cell("", TOTAL_STYLE),
      cell(model.totalLoads, TOTAL_INT_STYLE), cell(model.totalTonnes, TOTAL_NUM_STYLE),
    ]);
  } else {
    rows.push([cell("No production entries recorded for the selected equipment.", CELL_STYLE)]);
    mergeAcross(rows.length - 1, 0, 7);
  }
  rows.push([]);
  rows.push([cell("Capital Mining Representative", HEADER_STYLE), cell(model.details.capitalRepresentative ?? "", CELL_STYLE)]);
  rows.push([cell("OTML Representative", HEADER_STYLE), cell(model.details.otmlRepresentative ?? "", CELL_STYLE)]);
  mergeAcross(rows.length - 2, 1, 4);
  mergeAcross(rows.length - 1, 1, 4);
  rows.push([cell(`Generated ${new Date().toLocaleString()}`, SUBTITLE_STYLE)]);
  mergeAcross(rows.length - 1, 0, 22);

  const sheet = XLSX.utils.aoa_to_sheet(rows);
  sheet["!merges"] = merges;
  sheet["!cols"] = [
    { wch: 15 }, { wch: 22 }, { wch: 9 }, { wch: 15 }, { wch: 18 }, { wch: 16 }, { wch: 19 },
    { wch: 12 }, { wch: 13 }, { wch: 12 }, { wch: 13 }, { wch: 12 }, { wch: 14 }, { wch: 18 },
    { wch: 9 }, { wch: 9 }, { wch: 10 }, { wch: 7 }, { wch: 7 }, { wch: 8 }, { wch: 9 }, { wch: 9 }, { wch: 8 },
  ];
  sheet["!rows"] = rows.map((_, index) => ({ hpt: index === 0 ? 28 : 19 }));
  sheet["!pageSetup"] = { orientation: "landscape", paperSize: 8, fitToWidth: 1, fitToHeight: 0 };
  sheet["!margins"] = { left: 0.25, right: 0.25, top: 0.35, bottom: 0.35, header: 0.15, footer: 0.15 };
  if (model.haulingFleet.length) {
    sheet["!autofilter"] = { ref: `A${haulingSubRow + 2}:W${haulingSubRow + model.haulingFleet.length + 1}` };
  }
  XLSX.utils.book_append_sheet(workbook, sheet, "Production Summary");

  const detailRows = [
    [cell("PRODUCTION ENTRY DETAIL", TITLE_STYLE)],
    [cell(`Report date: ${longDate(model.date)}`, SUBTITLE_STYLE)],
    [],
    headerCells(["Equipment", "Asset description", "Shift", "Load time", "Loading unit", "Source", "Destination", "Movement", "Load count", "Tonnes"]),
  ];
  for (const line of model.productionLines) {
    detailRows.push([
      cell(line.machine.id), cell(`${line.machine.make} ${line.machine.model}`), cell(shiftLabel(line.shift)),
      cell(line.loadTime), cell(line.loadingUnit?.id ?? line.entry.loadingUnitId ?? ""),
      cell(line.sourceLocation || "Not recorded"), cell(line.entry.dumpLocation ?? ""),
      cell(MOVEMENT_LABELS[line.entry.movement ?? "expit"]), cell(line.entry.loads ?? 0, INT_STYLE), cell(line.entry.tonnes ?? 0, NUM_STYLE),
    ]);
  }
  if (model.productionLines.length) {
    detailRows.push([
      cell("TOTAL", TOTAL_STYLE), cell("", TOTAL_STYLE), cell("", TOTAL_STYLE), cell("", TOTAL_STYLE), cell("", TOTAL_STYLE),
      cell("", TOTAL_STYLE), cell("", TOTAL_STYLE), cell("", TOTAL_STYLE), cell(model.totalLoads, TOTAL_INT_STYLE), cell(model.totalTonnes, TOTAL_NUM_STYLE),
    ]);
  }
  const detailSheet = XLSX.utils.aoa_to_sheet(detailRows);
  detailSheet["!merges"] = [
    { s: { r: 0, c: 0 }, e: { r: 0, c: 9 } },
    { s: { r: 1, c: 0 }, e: { r: 1, c: 9 } },
  ];
  detailSheet["!cols"] = [{ wch: 15 }, { wch: 23 }, { wch: 9 }, { wch: 12 }, { wch: 15 }, { wch: 26 }, { wch: 24 }, { wch: 13 }, { wch: 12 }, { wch: 13 }];
  if (model.productionLines.length) detailSheet["!autofilter"] = { ref: `A4:J${detailRows.length - 1}` };
  detailSheet["!pageSetup"] = { orientation: "landscape", paperSize: 8, fitToWidth: 1, fitToHeight: 0 };
  XLSX.utils.book_append_sheet(workbook, detailSheet, "Production Entries");

  XLSX.writeFile(workbook, `production-summary-${model.date}.xlsx`);
}

function htmlTable(headers: string[], rows: string[][], emptyMessage: string, className = "") {
  const head = headers.map((header) => `<th>${textValue(header)}</th>`).join("");
  const body = rows.length
    ? rows.map((row) => `<tr${row[0] === "TOTAL" ? ' class="total"' : ""}>${row.map((value) => `<td>${textValue(value)}</td>`).join("")}</tr>`).join("")
    : `<tr><td colspan="${headers.length}" class="empty">${textValue(emptyMessage)}</td></tr>`;
  return `<table class="${className}"><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table>`;
}

function printableHtml(model: ProductionReportModel) {
  const generated = new Date().toLocaleString();
  const excavatorRows = model.excavators.map((row) => [
    row.machine.id,
    `${row.machine.make} ${row.machine.model}`,
    shiftLabel(row.shift),
    row.sources.join(" / ") || "Not recorded",
    row.location || "Not recorded",
    fmt(row.tonnes, 2),
    row.tonnesPerOperatingHour == null ? "—" : fmt(row.tonnesPerOperatingHour, 2),
    ...timeValues(row.time),
  ]);
  const excavatorTotalTime = aggregateTime(model.excavators.map((row) => row.time));
  if (model.excavators.length) {
    const totalTonnes = model.excavators.reduce((sum, row) => sum + row.tonnes, 0);
    const totalHours = model.excavators.reduce((sum, row) => sum + row.operatingHours, 0);
    excavatorRows.push([
      "TOTAL", "", "", "", "", fmt(totalTonnes, 2), totalHours > 0 ? fmt(totalTonnes / totalHours, 2) : "—", ...timeValues(excavatorTotalTime),
    ]);
  }

  const haulingRows = model.haulingFleet.map((row) => [
    row.machine.id,
    `${row.machine.make} ${row.machine.model}`,
    shiftLabel(row.shift),
    row.loadingUnitIds.join(" / ") || "—",
    ...MOVEMENTS.flatMap((movement) => [fmt(row.movement[movement].loads), fmt(row.movement[movement].tonnes, 2)]),
    fmt(row.totalLoads),
    fmt(row.totalTonnes, 2),
    row.sources.join(" / ") || "Not recorded",
    row.destinations.join(" / ") || "Not recorded",
    ...timeValues(row.time),
  ]);
  if (model.haulingFleet.length) {
    const movements = aggregateMovements(model.haulingFleet);
    const time = aggregateTime(model.haulingFleet.map((row) => row.time));
    haulingRows.push([
      "TOTAL", "", "", "",
      ...MOVEMENTS.flatMap((movement) => [fmt(movements[movement].loads), fmt(movements[movement].tonnes, 2)]),
      fmt(model.haulingFleet.reduce((sum, row) => sum + row.totalLoads, 0)),
      fmt(model.haulingFleet.reduce((sum, row) => sum + row.totalTonnes, 0), 2),
      "", "", ...timeValues(time),
    ]);
  }

  const auxiliaryRows = model.auxiliary.map((row) => [
    row.machine.id,
    `${row.machine.make} ${row.machine.model}`,
    shiftLabel(row.shift),
    row.location || "",
    row.task || "",
    ...timeValues(row.time),
  ]);
  if (model.auxiliary.length) auxiliaryRows.push([
    "TOTAL", "", "", "", "", ...timeValues(aggregateTime(model.auxiliary.map((row) => row.time))),
  ]);

  const varianceProductionRows = model.mainVarianceProduction.map((row) => [
    shiftLabel(row.shift),
    row.equipmentId,
    row.loadingUnitId || "—",
    row.sourceLocation || "Not recorded",
    row.dumpLocation || "—",
    MOVEMENT_LABELS[row.movement],
    fmt(row.loads),
    fmt(row.tonnes, 2),
  ]);
  if (varianceProductionRows.length) {
    varianceProductionRows.push(["TOTAL", "", "", "", "", "", fmt(model.totalLoads), fmt(model.totalTonnes, 2)]);
  }

  const excavatorHeaders = ["Equipment", "Asset description", "Shift", "Source", "Location", "Tonnes", "Tonnes / operating hour", "Ready", "Delays", "Standby", "PL", "BL", "BLO", "Total", "Avail.", "UoA"];
  const auxiliaryHeaders = ["Equipment", "Asset description", "Shift", "Location", "Task", "Ready", "Delays", "Standby", "PL", "BL", "BLO", "Total", "Avail.", "UoA"];
  const css = `
    *{box-sizing:border-box}body{margin:0;padding:8mm;color:#17202b;background:#fff;font:7px/1.25 Arial,Helvetica,sans-serif}
    .brand{display:flex;align-items:flex-end;justify-content:space-between;border-bottom:2px solid #e96328;padding:0 0 5px;margin-bottom:6px}
    .eyebrow{color:#536577;text-transform:uppercase;letter-spacing:.16em;font-size:6px;font-weight:700;margin-bottom:2px}
    h1{font-size:15px;letter-spacing:.01em;margin:0;color:#122033}.date{font-size:7px;color:#536577;margin-top:3px}.logo{font-size:7px;font-weight:800;letter-spacing:.12em;color:#24364b;text-align:right}
    h2{font-size:8px;text-transform:uppercase;letter-spacing:.08em;margin:6px 0 3px;padding:2px 4px;color:#fff;background:#24364b;break-after:avoid}
    .kpis{display:grid;grid-template-columns:repeat(4,1fr);gap:5px;margin:5px 0}.kpi{border:1px solid #cbd5e1;padding:4px 6px;background:#f8fafc}.kpi label{display:block;font-size:5px;font-weight:700;text-transform:uppercase;letter-spacing:.1em;color:#64748b}.kpi b{font-size:10px;display:block;margin-top:1px}
    .meta{color:#536577;font-size:6px;margin:3px 0}.note{border-left:2px solid #e96328;padding:3px 5px;margin:4px 0;background:#f8fafc;color:#435366;font-size:6px}
    table{border-collapse:collapse;width:100%;table-layout:auto;margin:0 0 5px;font-size:5.8px}thead{display:table-header-group}th{background:#d9dee5;color:#17202b;text-align:center;font-size:5.2px;text-transform:uppercase;letter-spacing:.03em;padding:2px 3px;border:1px solid #aeb9c6}td{border:1px solid #cbd5e1;padding:2px 3px;vertical-align:top}tbody tr:nth-child(even){background:#f5f7f9}td.num{text-align:right;font-variant-numeric:tabular-nums;white-space:nowrap}.total td{font-weight:700;background:#e2e8f0}.haul{font-size:5px}.haul th,.haul td{padding:1.5px 2px}.empty{text-align:center;color:#64748b;font-style:italic;padding:5px}
    .columns{display:grid;grid-template-columns:1fr 1fr;gap:8px}.notes{min-height:25px;white-space:pre-wrap;border:1px solid #cbd5e1;padding:3px 5px;margin:2px 0 4px}.signatures{display:grid;grid-template-columns:1fr 1fr;gap:20px;margin-top:6px}.signature{border-bottom:1px solid #64748b;min-height:18px;padding:0 2px 2px;font-size:6px;color:#475569}.footer{border-top:1px solid #cbd5e1;margin-top:5px;padding-top:3px;display:flex;justify-content:space-between;color:#64748b;font-size:5.5px}
    @page{size:A3 landscape;margin:7mm}@media print{body{padding:0}tr{break-inside:avoid}table{break-inside:auto}.notes{break-inside:avoid}}
  `;
  const selected = model.selectedMachineIds.join(", ") || "None";
  const details = model.details;
  const timeHead = TIME_HEADINGS.map((heading) => `<th>${textValue(heading)}</th>`).join("");
  const groupedHauling = `<table class="haul"><thead><tr>
    <th rowspan="2">Equipment</th><th rowspan="2">Asset description</th><th rowspan="2">Shift</th><th rowspan="2">Excavator</th>
    <th colspan="2">Ex-pit</th><th colspan="2">Rehandle</th><th colspan="2">In-pit</th><th colspan="2">Total</th><th rowspan="2">Source</th><th rowspan="2">Destination</th><th colspan="9">Time category</th>
    </tr><tr><th>Load count</th><th>Tonnes</th><th>Load count</th><th>Tonnes</th><th>Load count</th><th>Tonnes</th><th>Load count</th><th>Tonnes</th>${timeHead}</tr></thead><tbody>${haulingRows.length ? haulingRows.map((row, index) => `<tr${index === haulingRows.length - 1 && row[0] === "TOTAL" ? ' class="total"' : ""}>${row.map((value, column) => `<td${column >= 14 ? ' class="num"' : ""}>${textValue(value)}</td>`).join("")}</tr>`).join("") : `<tr><td colspan="23" class="empty">No haul trucks are selected.</td></tr>`}</tbody></table>`;
  const groupedExcavators = htmlTable(excavatorHeaders, excavatorRows, "No selected or referenced excavators.");
  const groupedAuxiliary = htmlTable(auxiliaryHeaders, auxiliaryRows, "No selected auxiliary equipment.");
  const varianceRows = [
    ["Day", details.dayVariance || "—", details.dayActivities || "—"],
    ["Night", details.nightVariance || "—", details.nightActivities || "—"],
  ];

  return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Production Summary Report - ${textValue(model.date)}</title><style>${css}</style></head><body>
    <header class="brand"><div><div class="eyebrow">Fleet Management System · Operations</div><h1>Production Summary Report</h1><div class="date">${textValue(longDate(model.date))} · Day and Night shifts</div></div><div class="logo">PRODUCTION<br>DAILY SUMMARY</div></header>
    <div class="kpis"><div class="kpi"><label>Total tonnes</label><b>${textValue(fmt(model.totalTonnes, 2))} t</b></div><div class="kpi"><label>Load count</label><b>${textValue(fmt(model.totalLoads))}</b></div><div class="kpi"><label>Tonnes / loading-unit hour</label><b>${textValue(model.tonnesPerOperatingHour == null ? "—" : fmt(model.tonnesPerOperatingHour, 2))}</b></div><div class="kpi"><label>Equipment selected</label><b>${textValue(String(model.selectedMachineIds.length))}</b></div></div>
    <div class="meta"><b>Report date:</b> ${textValue(longDate(model.date))} &nbsp; · &nbsp; <b>Equipment:</b> ${textValue(selected)}</div>
    <div class="note">Each physical movement is recorded once. Haul-truck tonnes are attributed to the linked loading unit for excavator productivity. Availability = (Ready + Delays + Standby) / total time; UoA = Ready / available time.</div>
    <h2>Excavators</h2>${groupedExcavators}
    <h2>Hauling Fleet / Production</h2>${groupedHauling}
    <h2>Auxiliary</h2>${groupedAuxiliary}
    <h2>Main Variance</h2><div class="columns"><div><b>Day shift</b><div class="notes"><b>Main variance:</b> ${textValue(varianceRows[0][1])}<br><b>Activity:</b> ${textValue(varianceRows[0][2])}</div></div><div><b>Night shift</b><div class="notes"><b>Main variance:</b> ${textValue(varianceRows[1][1])}<br><b>Activity:</b> ${textValue(varianceRows[1][2])}</div></div></div>
    ${htmlTable(["Shift", "Equipment", "Loading unit", "Source", "Destination", "Movement", "Load count", "Tonnes"], varianceProductionRows, "No production entries recorded for the selected equipment.")}
    <div class="signatures"><div class="signature">Capital Mining Representative${details.capitalRepresentative ? ` · ${textValue(details.capitalRepresentative)}` : ""}</div><div class="signature">OTML Representative${details.otmlRepresentative ? ` · ${textValue(details.otmlRepresentative)}` : ""}</div></div>
    <footer class="footer"><span>FMS · Production Summary Report · ${textValue(model.date)}</span><span>Generated ${textValue(generated)}</span></footer>
  </body></html>`;
}

export function exportProductionPDF(model: ProductionReportModel) {
  const printWindow = window.open("", "_blank");
  if (!printWindow) return false;
  printWindow.document.open();
  printWindow.document.write(printableHtml(model));
  printWindow.document.close();
  printWindow.setTimeout(() => {
    printWindow.focus();
    printWindow.print();
  }, 450);
  return true;
}
