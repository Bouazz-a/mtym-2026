import type { Center, Criterion, FinalWeights, OralEvaluation, PassageDetails, PoolDetails, ReportEvaluation, Team } from "@/types";
import { CENTERS, FINALE_CENTER, QUALIFS_PROBLEMS } from "@/utils/labels";
import { oralCriteria, reportCriteria, weightedNote } from "./gradingService";

// Per-passage results: each graded team's note from every juror of the
// duo, and their average (Notes page, xlsx export). Per team: its four
// notes and its final grade (Résultats page, xlsx export).

export const GRADED_ROLES = ["defender", "opponent", "reporter"] as const;
type GradedRole = (typeof GRADED_ROLES)[number];

interface JurorNote {
  juryId: string;
  total: number;
  globalRemark: string | null;
}

export interface NoteSet {
  teamId: string;
  max: number; // the grid's maximum: Σ positive coefficients (orals), 20 (written reports)
  notes: JurorNote[];
  average: number | null; // null until someone graded
}

export interface PassageResult {
  pool: PoolDetails;
  passage: PassageDetails;
  oral: Record<GradedRole, NoteSet>;
  report: NoteSet; // the defender's report, for the defended problem (out of 20)
  expected: number; // evaluations the duo owes: each of its jurors × (3 orals + 1 report)
  done: number;
}

function noteSet(
  teamId: string,
  grid: Criterion[],
  evaluations: { juryId: string; grades: { criterionId: string; score: number }[]; globalRemark: string | null }[],
): NoteSet {
  const notes = evaluations.map((e) => ({
    juryId: e.juryId,
    total: weightedNote(e.grades, grid).total,
    globalRemark: e.globalRemark,
  }));
  const max = weightedNote([], grid).maxTotal;
  const average = notes.length ? notes.reduce((s, n) => s + n.total, 0) / notes.length : null;
  return { teamId, max, notes, average };
}

export function passageResults(
  pools: PoolDetails[],
  criteria: Criterion[],
  oral: OralEvaluation[],
  report: ReportEvaluation[],
): PassageResult[] {
  return pools.flatMap((pool) =>
    pool.passages.map((passage) => {
      const oralSets = Object.fromEntries(
        GRADED_ROLES.map((role) => {
          const teamId = passage[`${role}TeamId`];
          const evals = oral.filter((e) => e.passageId === passage.id && e.teamId === teamId);
          return [role, noteSet(teamId, oralCriteria(criteria, role), evals)];
        }),
      ) as Record<GradedRole, NoteSet>;
      const reportSet = outOf20(noteSet(
        passage.defenderTeamId,
        reportCriteria(criteria, passage.problemNumber),
        report.filter((e) => e.teamId === passage.defenderTeamId && e.problemNumber === passage.problemNumber),
      ));
      const done = GRADED_ROLES.reduce((s, r) => s + oralSets[r].notes.length, 0) + reportSet.notes.length;
      const jurors = passage.duo?.members.length ?? 2;
      return { pool, passage, oral: oralSets, report: reportSet, expected: jurors * 4, done };
    }),
  );
}

// ─── Per team: the four notes and the final grade ─────────────────────

export const FINAL_PARTS = ["defender", "opponent", "reporter", "report"] as const;
export type FinalPart = (typeof FINAL_PARTS)[number];

// How the four notes are named on the Critères, Notes and Résultats pages
export const FINAL_PART_LABELS: Record<FinalPart, string> = {
  defender: "Défense",
  opponent: "Opposition",
  reporter: "Rapporteur",
  report: "Rapport écrit",
};

export interface TeamResult {
  teamId: string;
  pool: PoolDetails;
  notes: Record<FinalPart, NoteSet | null>; // null: no passage in that role
  final: number | null; // % — null until every weighted note is in
}

// Until the admin changes them (Critères page)
export const DEFAULT_WEIGHTS: FinalWeights = {
  phase: "qualifs",
  defender: 9,
  opponent: 3,
  reporter: 2,
  report: 5,
  problemWeights: { 1: 25, 2: 25, 3: 25, 4: 25 },
  reportDefendedOnly: false,
};

// A note as a percentage of its grid's maximum
export function percent(set: NoteSet | null): number | null {
  return set && set.average !== null && set.max > 0 ? (set.average / set.max) * 100 : null;
}

// Σ weight × note% / Σ weights. A part weighted 0 doesn't count, even when
// it's missing; any other missing note leaves the grade pending (null).
export function finalGrade(notes: Record<FinalPart, NoteSet | null>, weights: Record<FinalPart, number>): number | null {
  const parts = FINAL_PARTS.filter((k) => weights[k] > 0).map((k) => ({ weight: weights[k], value: percent(notes[k]) }));
  const total = parts.reduce((s, p) => s + p.weight, 0);
  if (total === 0 || parts.some((p) => p.value === null)) return null;
  return parts.reduce((s, p) => s + p.weight * p.value!, 0) / total;
}

// A written report's note is out of 20, whatever its grid's coefficients add
// up to: the same note set, rescaled.
export function outOf20(set: NoteSet): NoteSet {
  if (set.max <= 0) return set;
  const k = 20 / set.max;
  return {
    ...set,
    max: 20,
    notes: set.notes.map((n) => ({ ...n, total: n.total * k })),
    average: set.average === null ? null : set.average * k,
  };
}

// A team's written-report note, out of 20: the weighted average (weights
// per problem, set on the Critères page) of all its reports — the one of the
// problem it defends (graded by its passage's duo) and the others (each
// corrected by the juror it was handed to). A report's note is the average
// of its jurors'.
//   · it counts as soon as one report is graded, and moves as the others
//     come in (`graded`/`submitted` tell how far along it is);
//   · a problem the team submitted no report for counts 0/20 (`missing`);
//   · a problem whose grid is still empty can't be graded and is left out;
//   · once the list of admissibles is fixed (`outside`), a team outside it
//     has its reports counted 0/20, the defended one aside (`zeroed`):
//     only the admissibles' reports are corrected;
//   · with « rapport défendu seulement » (Critères page, `defendedOnly`: the
//     problem each team defends), the other reports weigh nothing
//     (`ignored`): the note is the defended report's, theirs are kept.
// A team that submitted nothing gets 0 at once.
export interface WrittenNote extends NoteSet {
  graded: number; // submitted reports with a note
  submitted: number; // reports the team submitted (on problems with a grid), zeroed ones aside
  missing: number[]; // problems without a report, counted 0/20
  zeroed: number[]; // reports of a team outside the admissibles, counted 0/20
  ignored: number[]; // problems weighing nothing: not the defended one, with « rapport défendu seulement »
}

// The fixed list of admissibles, as the written notes need it
export interface OutsideList {
  admissible: Set<string>;
  defended: Map<string, number>; // team -> the problem it defends
}

export function writtenReportNotes(
  teams: Team[],
  criteria: Criterion[],
  report: ReportEvaluation[],
  problemWeights: Record<string, number>,
  outside?: OutsideList,
  defendedOnly?: Map<string, number>,
): Map<string, WrittenNote> {
  return new Map(
    teams.map((team) => {
      let sum = 0;
      let weight = 0;
      let graded = 0;
      let submitted = 0;
      const missing: number[] = [];
      const zeroed: number[] = [];
      const ignored: number[] = [];
      const notes: JurorNote[] = [];
      const left = outside && !outside.admissible.has(team.id);
      for (const problem of QUALIFS_PROBLEMS) {
        const w = problemWeights[String(problem)] ?? 0;
        const grid = reportCriteria(criteria, problem);
        if (w <= 0 || weightedNote([], grid).maxTotal <= 0) continue;
        if (defendedOnly && defendedOnly.get(team.id) !== problem) {
          ignored.push(problem);
          continue;
        }
        if (!team.reports.some((r) => r.problemNumber === problem)) {
          missing.push(problem);
          weight += w; // 0/20
          continue;
        }
        if (left && outside.defended.get(team.id) !== problem) {
          zeroed.push(problem);
          weight += w; // 0/20
          continue;
        }
        submitted++;
        const set = outOf20(noteSet(team.id, grid, report.filter((e) => e.teamId === team.id && e.problemNumber === problem)));
        if (set.average === null) continue; // not graded yet
        graded++;
        sum += w * set.average;
        weight += w;
        notes.push(...set.notes);
      }
      const counts = weight > 0 && (graded > 0 || submitted === 0);
      return [team.id, { teamId: team.id, max: 20, notes, average: counts ? sum / weight : null, graded, submitted, missing, zeroed, ignored }];
    }),
  );
}

// Each drawn team's notes as defender, opponent and reporter (from the
// passages where it holds each role) and for its written reports (all of
// them, from writtenReportNotes), with its final grade.
export function teamResults(
  results: PassageResult[],
  weights: Record<FinalPart, number>,
  written: Map<string, NoteSet>,
): TeamResult[] {
  const byTeam = new Map<string, TeamResult>();
  const entry = (teamId: string, pool: PoolDetails) => {
    let team = byTeam.get(teamId);
    if (!team) {
      team = { teamId, pool, notes: { defender: null, opponent: null, reporter: null, report: null }, final: null };
      byTeam.set(teamId, team);
    }
    return team;
  };
  for (const r of results) {
    for (const role of GRADED_ROLES) entry(r.oral[role].teamId, r.pool).notes[role] = r.oral[role];
  }
  for (const team of byTeam.values()) {
    team.notes.report = written.get(team.teamId) ?? null;
    team.final = finalGrade(team.notes, weights);
  }
  return [...byTeam.values()];
}

// At the finale each team plays each role in both rounds, and defends two
// reports: each part is the mean of its passages graded so far, then the
// same formula as the qualifiers (with the finale's coefficients). Its
// reports are the two it defends, graded by its passages' duos.
export function finaleTeamResults(results: PassageResult[], weights: Record<FinalPart, number>): TeamResult[] {
  const sets = new Map<string, { pool: PoolDetails; parts: Record<FinalPart, NoteSet[]> }>();
  const add = (set: NoteSet, part: FinalPart, pool: PoolDetails) => {
    if (!sets.has(set.teamId)) sets.set(set.teamId, { pool, parts: { defender: [], opponent: [], reporter: [], report: [] } });
    sets.get(set.teamId)!.parts[part].push(set);
  };
  for (const r of results) {
    for (const role of GRADED_ROLES) add(r.oral[role], role, r.pool);
    add(r.report, "report", r.pool);
  }
  return [...sets].map(([teamId, { pool, parts }]) => {
    const notes = Object.fromEntries(FINAL_PARTS.map((part) => [part, meanOf(teamId, parts[part])])) as Record<FinalPart, NoteSet | null>;
    return { teamId, pool, notes, final: finalGrade(notes, weights) };
  });
}

// Several passages' notes in one role as one: every juror's note, and the
// mean of the passages graded so far (null while none is)
function meanOf(teamId: string, sets: NoteSet[]): NoteSet | null {
  if (!sets.length) return null;
  const graded = sets.filter((s) => s.average !== null);
  const average = graded.length ? graded.reduce((s, x) => s + x.average!, 0) / graded.length : null;
  return { teamId, max: sets[0].max, notes: sets.flatMap((s) => s.notes), average };
}

// ─── Notes and Résultats pages: one center, then one table per day ────

// The centers that have pools, in the usual order
export function centersWithPools(pools: PoolDetails[]) {
  return [...CENTERS, FINALE_CENTER].filter((c) => pools.some((p) => p.centerDay?.center === c.value));
}

// A center's rows grouped by day, in date order
export function daysOfCenter<Row extends { pool: PoolDetails }>(rows: Row[], center: Center | null): [string, Row[]][] {
  const byDay = new Map<string, Row[]>();
  for (const row of rows) {
    const day = row.pool.centerDay;
    if (!day || day.center !== center) continue;
    byDay.set(day.date, [...(byDay.get(day.date) ?? []), row]);
  }
  return [...byDay.entries()].sort(([a], [b]) => a.localeCompare(b));
}
