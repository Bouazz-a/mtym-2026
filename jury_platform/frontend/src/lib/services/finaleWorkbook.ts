import type { Criterion, FinalWeights, Grade, JuryDuo, OralEvaluation, PoolDetails, ReportEvaluation, Team } from "@/types";
import { formatDay } from "@/utils/labels";
import { slotTime } from "@/utils/schedule";
import { finaleTeamResults, percent, passageResults, type NoteSet } from "./results";
import { standings } from "./standings";

// The finale's workbook: each day's pools as a grid, then its juries, its
// grades and its ranking as tables with plain French headers. Pure: it only
// builds the content; finaleExport.ts writes and colors the file.

export type Cell = string | number;
export interface Sheet {
  name: string; // 31 characters at most, none of []:*?/\
  rows: Cell[][]; // the header first
}

// One day of the finale: a column per pool, a row per passage
export interface PoolGrid {
  name: string; // the sheet's: "Tour 1 ven. 25 déc."
  title: string;
  slots: { label: string; time: string }[];
  pools: { label: string; passages: (GridCell | null)[] }[]; // one per slot
}

export interface GridCell {
  problem: number;
  defender: string;
  opponent: string;
  reporter: string;
  room: string;
  jury: string;
}

export interface FinaleData {
  pools: PoolDetails[]; // the finale's
  duos: JuryDuo[]; // the finale days'
  teams: Team[];
  criteria: Criterion[]; // the finale's grids
  oral: OralEvaluation[];
  report: ReportEvaluation[]; // the finale's report grades
  weights: FinalWeights; // the finale's coefficients
  jurorName: (id: string) => string;
}

const ROLE = { defender: "Défenseur", opponent: "Opposant", reporter: "Rapporteur", extra: "Observateur" } as const;
const round2 = (n: number) => Math.round(n * 100) / 100;
const pct = (set: NoteSet | null): Cell => {
  const p = percent(set);
  return p === null ? "" : round2(p);
};

export function finaleSheets(data: FinaleData): Sheet[] {
  const { teams, criteria, oral, report, weights } = data;
  const quad = (id: string | null | undefined) => (id ? teams.find((t) => t.id === id)?.quadrigram ?? "?" : "");
  const pools = [...data.pools].sort((a, b) => a.round - b.round || a.label.localeCompare(b.label, "fr", { numeric: true }));
  const passages = pools.flatMap((pool) => [...pool.passages].sort((a, b) => a.slot - b.slot).map((passage) => ({ pool, passage })));
  const juryName = (duo: JuryDuo | null) => (duo ? `Jury ${duo.number}` : "");
  const day = (pool: PoolDetails) => (pool.centerDay ? formatDay(pool.centerDay.date) : "");

  const dayOf = new Map(pools.flatMap((pool) => (pool.centerDay ? [[pool.centerDay.id, pool]] : [])));
  const duos = [...data.duos].sort((a, b) => (dayOf.get(a.centerDayId)?.round ?? 0) - (dayOf.get(b.centerDayId)?.round ?? 0) || a.number - b.number);
  const jurySheet: Sheet = {
    name: "Jurys",
    rows: [
      ["Tour", "Jour", "Jury", "Jurés", "Problème du jury", "Passages"],
      ...duos.map((duo) => {
        const pool = dayOf.get(duo.centerDayId);
        return [
          pool?.round ?? "", pool ? day(pool) : "", juryName(duo),
          duo.members.map((m) => `${m.firstName} ${m.lastName}`).join(", "),
          duo.problemNumber ?? "",
          passages.filter(({ passage }) => passage.duo?.id === duo.id).map(({ passage }) => passage.label).join(", "),
        ];
      }),
    ],
  };

  const results = passageResults(pools, criteria, oral, report);
  const gradeSheet: Sheet = {
    name: "Notes par passage",
    rows: [
      ["Tour", "Poule", "Passage", "Problème", "Jury", "Défenseur", "Défense (%)", "Opposant", "Opposition (%)", "Rapporteur", "Rapporteur (%)", "Rapport écrit (%)", "Notes saisies"],
      ...results.map(({ pool, passage: p, oral: o, report: r, done, expected }) => [
        pool.round, pool.label, p.label, p.problemNumber, juryName(p.duo),
        quad(p.defenderTeamId), pct(o.defender), quad(p.opponentTeamId), pct(o.opponent), quad(p.reporterTeamId), pct(o.reporter),
        pct(r), `${done} sur ${expected}`,
      ]),
    ],
  };

  const ranked = standings(finaleTeamResults(results, weights), weights)
    .sort((a, b) => (a.ranks.final ?? Infinity) - (b.ranks.final ?? Infinity) || quad(a.teamId).localeCompare(quad(b.teamId)));
  const value = (v: number | null): Cell => (v === null ? "" : round2(v));
  const rankingSheet: Sheet = {
    name: "Classement",
    rows: [
      ["Rang", "Équipe", "Nom", "Défense (%)", "Opposition (%)", "Rapporteur (%)", "Rapport écrit (%)", "Note finale (%)"],
      ...ranked.map((s) => [
        s.ranks.final ?? "", quad(s.teamId), teams.find((t) => t.id === s.teamId)?.name ?? "",
        value(s.notes.defender), value(s.notes.opponent), value(s.notes.reporter), value(s.notes.report), value(s.notes.final),
      ]),
    ],
  };

  const criterion = new Map(criteria.map((c) => [c.id, c]));
  const gradeCells = (g: Grade, globalRemark: string | null): Cell[] => {
    const c = criterion.get(g.criterionId);
    return [c?.label ?? "", g.score, c?.coefficient ?? "", c ? round2(g.score * c.coefficient) : "", g.remark ?? "", globalRemark ?? ""];
  };
  const passageById = new Map(passages.map((x) => [x.passage.id, x]));
  const oralSheet: Sheet = {
    name: "Détail des oraux",
    rows: [
      ["Tour", "Passage", "Juré", "Équipe", "Rôle", "Critère", "Taux", "Coefficient", "Points", "Remarque", "Remarque générale"],
      ...oral.flatMap((e) => {
        const at = passageById.get(e.passageId);
        if (!at) return []; // a qualifier note
        return e.grades.map((g) => [at.pool.round, at.passage.label, data.jurorName(e.juryId), quad(e.teamId), ROLE[e.role], ...gradeCells(g, e.globalRemark)]);
      }),
    ],
  };
  const reportSheet: Sheet = {
    name: "Détail des rapports",
    rows: [
      ["Équipe", "Problème", "Juré", "Critère", "Taux", "Coefficient", "Points", "Remarque", "Remarque générale"],
      ...report.flatMap((e) => e.grades.map((g) => [quad(e.teamId), e.problemNumber, data.jurorName(e.juryId), ...gradeCells(g, e.globalRemark)])),
    ],
  };

  return [jurySheet, gradeSheet, rankingSheet, oralSheet, reportSheet];
}

export function poolGrids(data: FinaleData): PoolGrid[] {
  const quad = (id: string) => data.teams.find((t) => t.id === id)?.quadrigram ?? "?";
  const rounds = [...new Set(data.pools.map((p) => p.round))].sort((a, b) => a - b);
  return rounds.map((round) => {
    const pools = data.pools.filter((p) => p.round === round).sort((a, b) => a.label.localeCompare(b.label, "fr", { numeric: true }));
    const day = pools[0]?.centerDay ?? null;
    const slots = Math.max(0, ...pools.flatMap((p) => p.passages.map((x) => x.slot)));
    const date = day ? formatDay(day.date) : "";
    return {
      name: `Tour ${round} ${date}`.replace(/[[\]:*?/\\]/g, " ").trim().slice(0, 31),
      title: `Finale, tour ${round}${day ? `, ${longDay(day.date)}` : ""}`,
      slots: Array.from({ length: slots }, (_, i) => {
        const t = slotTime(day, i + 1);
        return { label: `Passage ${i + 1}`, time: t ? `${t.start} à ${t.end}` : "" };
      }),
      pools: pools.map((pool) => ({
        label: pool.label,
        passages: Array.from({ length: slots }, (_, i) => {
          const p = pool.passages.find((x) => x.slot === i + 1);
          return p ? {
            problem: p.problemNumber,
            defender: quad(p.defenderTeamId),
            opponent: quad(p.opponentTeamId),
            reporter: quad(p.reporterTeamId),
            room: p.room ?? "",
            jury: p.duo ? `Jury ${p.duo.number}` : "",
          } : null;
        }),
      })),
    };
  });
}

// "vendredi 25 décembre"
const longDay = (date: string) =>
  new Date(`${date}T12:00:00`).toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long" });
