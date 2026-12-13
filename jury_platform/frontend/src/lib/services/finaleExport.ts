import * as XLSX from "xlsx";
import type { Standing } from "./standings";

// The finale's ranking as a workbook, for the awards: one row per finalist,
// best first, the notes in % of their grid (the rounds averaged)

export interface FinaleExportRow {
  standing: Standing;
  quadrigram: string;
  name: string;
}

const pct = (v: number | null) => (v === null ? "" : Math.round(v * 100) / 100);

export function exportFinaleRanking(rows: FinaleExportRow[]): void {
  const sheet = [
    ["Rang", "Équipe", "Nom", "Défense (%)", "Opposition (%)", "Rapporteur (%)", "Rapport écrit (%)", "Note finale (%)"],
    ...rows.map(({ standing: s, quadrigram, name }) => [
      s.ranks.final ?? "", quadrigram, name,
      pct(s.notes.defender), pct(s.notes.opponent), pct(s.notes.reporter), pct(s.notes.report), pct(s.notes.final),
    ]),
  ];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(sheet), "Classement finale");
  XLSX.writeFile(wb, `mtym-2026-finale-classement-${new Date().toISOString().slice(0, 10)}.xlsx`);
}
