import type { Borders, Cell as XCell, Fill, Font, Workbook, Worksheet } from "exceljs";
import { getAccounts } from "@/lib/repositories/accountRepository";
import { getCenterDays } from "@/lib/repositories/centerDayRepository";
import { getCriteria } from "@/lib/repositories/criteriaRepository";
import { getDuos } from "@/lib/repositories/duoRepository";
import { getFinaleReportEvaluations, getOralEvaluations } from "@/lib/repositories/evaluationRepository";
import { getFinalWeights } from "@/lib/repositories/finalWeightsRepository";
import { getPools } from "@/lib/repositories/poolRepository";
import { getTeams } from "@/lib/repositories/teamRepository";
import { finaleSheets, poolGrids, type PoolGrid, type Sheet } from "./finaleWorkbook";
import { inPhase } from "./phase";

// The finale's workbook (finaleWorkbook.ts), loaded and written with the
// platform's colors: a grid per day, each passage in its problem's color,
// then the tables. ExcelJS writes the colors (SheetJS's free build can't);
// both are loaded on demand, they are heavy.

const FOREST = "FF122019";
const PAPER = "FFFAF7EE";
const ROW_ALT = "FFF2F3F2";
const LINE = "FFD9D4C3";
const INK_SOFT = "FF4A5550";
const SAFFRON_DARK = "FF9A6408";
// The problems' colors on the public draw (lib/services/ceremony.ts)
const PROBLEM: Record<number, string> = { 1: "FFF6A806", 2: "FF629F73", 3: "FFF7AAE7", 4: "FF5B8DEF" };

const fill = (argb: string): Fill => ({ type: "pattern", pattern: "solid", fgColor: { argb } });
const font = (extra: Partial<Font> = {}): Partial<Font> => ({ name: "Calibri", size: 11, color: { argb: FOREST }, ...extra });
const gap = { style: "thick" as const, color: { argb: "FFFFFFFF" } };
const gaps: Partial<Borders> = { top: gap, left: gap, bottom: gap, right: gap };

export async function exportFinaleXlsx(): Promise<void> {
  const [pools, days, duos, teams, criteria, oral, report, weights, accounts] = await Promise.all([
    getPools(), getCenterDays(), getDuos(), getTeams(), getCriteria("finale"), getOralEvaluations(), getFinaleReportEvaluations(), getFinalWeights("finale"), getAccounts(),
  ]);
  const finaleDays = new Set(days.filter((d) => d.center === "finale").map((d) => d.id));
  const names = new Map(accounts.map((a) => [a.id, `${a.firstName} ${a.lastName}`]));
  const data = {
    pools: inPhase(pools, "finale"),
    duos: duos.filter((d) => finaleDays.has(d.centerDayId)),
    teams,
    criteria,
    oral,
    report,
    weights,
    jurorName: (id: string) => names.get(id) ?? "?",
  };

  const { default: ExcelJS } = await import("exceljs");
  const wb = new ExcelJS.Workbook();
  wb.creator = "MTYM 2026";
  for (const grid of poolGrids(data)) addGrid(wb, grid);
  for (const sheet of finaleSheets(data)) addTable(wb, sheet);

  const blob = new Blob([await wb.xlsx.writeBuffer()], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
  const link = Object.assign(document.createElement("a"), { href: URL.createObjectURL(blob), download: `mtym-2026-finale-${new Date().toISOString().slice(0, 10)}.xlsx` });
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

// ─── A day: a column per pool, a row per passage ─────────────────────

function addGrid(wb: Workbook, grid: PoolGrid) {
  const ws = wb.addWorksheet(grid.name, {
    views: [{ state: "frozen", xSplit: 1, ySplit: 4, showGridLines: false }],
    pageSetup: { orientation: "landscape", fitToPage: true, fitToWidth: 1, fitToHeight: 0 },
  });
  const last = grid.pools.length + 1;
  ws.columns = [{ width: 16 }, ...grid.pools.map(() => ({ width: 17 }))];

  ws.mergeCells(1, 1, 1, Math.max(2, last));
  Object.assign(ws.getCell(1, 1), { value: grid.title, font: font({ size: 16, bold: true }) });
  ws.getRow(1).height = 28;

  // The problems' colors, once, above the grid
  [1, 2, 3, 4].forEach((p, i) => {
    Object.assign(ws.getCell(2, i + 2), {
      value: `Problème ${p}`, fill: fill(PROBLEM[p]), font: font({ bold: true }), alignment: { horizontal: "center" }, border: gaps,
    });
  });

  const header = ws.getRow(4);
  header.height = 24;
  ["Passage", ...grid.pools.map((p) => `Poule ${p.label}`)].forEach((text, i) => {
    Object.assign(header.getCell(i + 1), {
      value: text, fill: fill(FOREST), font: font({ bold: true, color: { argb: PAPER } }), alignment: { horizontal: "center", vertical: "middle" }, border: gaps,
    });
  });

  grid.slots.forEach((slot, s) => {
    const row = ws.getRow(5 + s);
    row.height = 96;
    Object.assign(row.getCell(1), {
      value: { richText: [{ text: slot.label, font: font({ bold: true }) }, { text: slot.time ? `\n${slot.time}` : "", font: font({ color: { argb: INK_SOFT } }) }] },
      fill: fill(ROW_ALT), alignment: { vertical: "middle", horizontal: "center", wrapText: true }, border: gaps,
    });
    grid.pools.forEach((pool, c) => {
      const cell = row.getCell(c + 2);
      const p = pool.passages[s];
      if (!p) return void Object.assign(cell, { fill: fill(ROW_ALT), border: gaps });
      const lines = [`Défense ${p.defender}`, `Opposition ${p.opponent}`, `Rapport ${p.reporter}`, p.jury, p.room].filter(Boolean);
      Object.assign(cell, {
        value: { richText: [{ text: `Problème ${p.problem}`, font: font({ bold: true, size: 12 }) }, { text: `\n${lines.join("\n")}`, font: font() }] },
        fill: fill(PROBLEM[p.problem] ?? ROW_ALT),
        alignment: { vertical: "top", horizontal: "left", wrapText: true, indent: 1 },
        border: gaps,
      });
    });
  });
}

// ─── A table: colored header, alternate rows, problems in their color ─

function addTable(wb: Workbook, sheet: Sheet) {
  const ws: Worksheet = wb.addWorksheet(sheet.name, {
    views: [{ state: "frozen", ySplit: 1 }],
    pageSetup: { orientation: "landscape", fitToPage: true, fitToWidth: 1, fitToHeight: 0 },
  });
  const [header, ...rows] = sheet.rows;
  ws.addRows(sheet.rows);
  const columns = header.map(String);
  const problemCol = columns.flatMap((h, i) => (h.startsWith("Problème") ? [i + 1] : []));
  const percentCol = columns.flatMap((h, i) => (h.endsWith("(%)") ? [i + 1] : []));
  const wide = columns.flatMap((h, i) => (h.startsWith("Remarque") || h === "Jurés" || h === "Passages" ? [i + 1] : []));

  ws.columns.forEach((col, i) => {
    const longest = Math.max(...sheet.rows.map((r) => String(r[i] ?? "").length));
    col.width = Math.min(wide.includes(i + 1) ? 50 : 32, Math.max(8, longest + 2));
  });

  const top = ws.getRow(1);
  top.height = 30;
  top.eachCell((cell) => Object.assign(cell, {
    fill: fill(FOREST), font: font({ bold: true, color: { argb: PAPER } }), alignment: { vertical: "middle", wrapText: true },
  }));

  rows.forEach((_, r) => {
    const row = ws.getRow(r + 2);
    row.eachCell({ includeEmpty: true }, (cell: XCell, c) => {
      if (c > columns.length) return;
      cell.fill = fill(r % 2 ? ROW_ALT : "FFFFFFFF");
      cell.font = font();
      cell.border = { bottom: { style: "thin", color: { argb: LINE } } };
      cell.alignment = { vertical: "top", wrapText: wide.includes(c) };
      if (percentCol.includes(c)) cell.numFmt = "0.0";
      if (problemCol.includes(c) && typeof cell.value === "number" && PROBLEM[cell.value]) {
        cell.fill = fill(PROBLEM[cell.value]);
        cell.font = font({ bold: true });
        cell.alignment = { horizontal: "center", vertical: "top" };
      }
    });
  });

  // The ranking: the final grade stands out, the podium too
  if (sheet.name === "Classement") {
    const final = columns.indexOf("Note finale (%)") + 1;
    rows.forEach((row, r) => {
      const cells = ws.getRow(r + 2);
      if (final) cells.getCell(final).font = font({ bold: true, color: { argb: SAFFRON_DARK } });
      if (typeof row[0] === "number" && row[0] <= 3) cells.eachCell((cell) => (cell.font = { ...cell.font, bold: true }));
    });
  }
  ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: columns.length } };
}
