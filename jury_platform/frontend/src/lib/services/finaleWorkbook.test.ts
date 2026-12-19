import type { Criterion, FinalWeights, JuryDuo, OralEvaluation, PoolDetails, ReportEvaluation, Team } from "@/types";
import { finaleSheets, poolGrids, type FinaleData } from "./finaleWorkbook";

const team = (id: string): Team => ({ id, quadrigram: id, name: `Équipe ${id}` }) as Team;
const day = (id: string, date: string) => ({ id, date, center: "finale", schedule: [{ start: "09:00", minutes: 60 }, { start: "10:20", minutes: 60 }, { start: "11:40", minutes: 60 }] });
const duo: JuryDuo = { id: "d1", centerDayId: "day1", number: 1, problemNumber: 2, members: [{ id: "j1", firstName: "Ines", lastName: "Alami", email: "" }, { id: "j2", firstName: "Omar", lastName: "Bennani", email: "" }] };
// A pool of each round: in passage n, team n defends
const pool = (id: string, label: string, round: number, d: ReturnType<typeof day>, quads: string[], withDuo: boolean): PoolDetails => ({
  id, label, round, centerDayId: d.id, centerDay: d,
  passages: quads.map((q, i) => ({
    id: `${id}-p${i + 1}`, label: `${label}P${i + 1}`, slot: i + 1, room: i === 0 ? "Salle 2" : null, problemNumber: i + 1,
    defenderTeamId: q, opponentTeamId: quads[(i + 1) % 3], reporterTeamId: quads[(i + 2) % 3], extraTeamId: null,
    duo: withDuo && i === 0 ? duo : null,
  })),
}) as unknown as PoolDetails;

const criteria: Criterion[] = [
  { id: "cd", label: "Exposé", coefficient: 2, type: "oral", role: "defender", order: 1 },
  { id: "co", label: "Questions", coefficient: 1, type: "oral", role: "opponent", order: 1 },
  { id: "cr", label: "Synthèse du débat", coefficient: 1, type: "oral", role: "reporter", order: 1 },
  { id: "c1", label: "Rigueur & clarté", coefficient: 4, type: "report", problemNumber: 1, order: 1 },
] as Criterion[];
const oral: OralEvaluation[] = [
  { id: "o1", juryId: "j1", passageId: "A1-p1", teamId: "ALFA", role: "defender", globalRemark: "Très clair.", grades: [{ criterionId: "cd", score: 0.75 }] },
  { id: "o2", juryId: "j1", passageId: "qualifier-passage", teamId: "ALFA", role: "defender", globalRemark: null, grades: [{ criterionId: "cd", score: 1 }] },
] as OralEvaluation[];
const report: ReportEvaluation[] = [{ id: "r1", juryId: "j2", teamId: "ALFA", problemNumber: 1, globalRemark: null, grades: [{ criterionId: "c1", score: 0.5, remark: "Preuve incomplète" }] }] as ReportEvaluation[];

const data: FinaleData = {
  pools: [pool("B1", "B1", 2, day("day2", "2026-12-26"), ["GAMA", "ALFA", "BETA"], false), pool("A1", "A1", 1, day("day1", "2026-12-25"), ["ALFA", "BETA", "GAMA"], true)],
  duos: [duo],
  teams: ["ALFA", "BETA", "GAMA"].map(team),
  criteria,
  oral,
  report,
  weights: { phase: "finale", defender: 9, opponent: 3, reporter: 2, report: 5, problemWeights: {}, reportDefendedOnly: false } as FinalWeights,
  jurorName: (id) => ({ j1: "Ines Alami", j2: "Omar Bennani" })[id] ?? "?",
};
const sheets = finaleSheets(data);
const grids = poolGrids(data);
const sheet = (name: string) => sheets.find((s) => s.name === name)!.rows;

describe("the finale's workbook", () => {
  it("has one sheet per subject, with names Excel accepts", () => {
    expect(sheets.map((s) => s.name)).toEqual(["Jurys", "Notes par passage", "Classement", "Détail des oraux", "Détail des rapports"]);
    for (const s of [...sheets, ...grids]) {
      expect(s.name.length).toBeLessThanOrEqual(31);
      expect(s.name).not.toMatch(/[[\]:*?/\\]/);
    }
  });

  it("lays each day out as a grid: a column per pool, a row per passage, round 1 first", () => {
    expect(grids.map((g) => g.title)).toEqual(["Finale, tour 1, vendredi 25 décembre", "Finale, tour 2, samedi 26 décembre"]);
    const [first] = grids;
    expect(first.name).toMatch(/^Tour 1 /);
    expect(first.slots).toEqual([
      { label: "Passage 1", time: "09:00 à 10:00" },
      { label: "Passage 2", time: "10:20 à 11:20" },
      { label: "Passage 3", time: "11:40 à 12:40" },
    ]);
    expect(first.pools.map((p) => p.label)).toEqual(["A1"]);
    expect(first.pools[0].passages[0]).toEqual({ problem: 1, defender: "ALFA", opponent: "BETA", reporter: "GAMA", room: "Salle 2", jury: "Jury 1" });
    expect(first.pools[0].passages[1]).toMatchObject({ problem: 2, defender: "BETA", jury: "" });
  });

  it("names each jury's jurors and passages", () => {
    expect(sheet("Jurys")[1]).toEqual([1, expect.any(String), "Jury 1", "Ines Alami, Omar Bennani", 2, "A1P1"]);
  });

  it("gives each passage's grades in % and how many are entered", () => {
    const row = sheet("Notes par passage").find((r) => r[2] === "A1P1")!;
    expect(row[6]).toBe(75);
    expect(row[11]).toBe(50);
    expect(row[12]).toBe("2 sur 8");
  });

  it("keeps only the finale's oral notes in the detail", () => {
    const rows = sheet("Détail des oraux").slice(1);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toEqual([1, "A1P1", "Ines Alami", "ALFA", "Défenseur", "Exposé", 0.75, 2, 1.5, "", "Très clair."]);
    expect(sheet("Détail des rapports")[1]).toEqual(["ALFA", 1, "Omar Bennani", "Rigueur & clarté", 0.5, 4, 2, "Preuve incomplète", ""]);
  });

  it("writes plain text: no middle dot, long dash, ampersand or underscore of its own", () => {
    // Criterion labels are the admin's words (here one has an ampersand): they are copied as they are
    const gridText = grids.flatMap((g) => [g.name, g.title, ...g.slots.flatMap((s) => [s.label, s.time]), ...g.pools.flatMap((p) => [p.label, ...p.passages.flatMap((c) => (c ? Object.values(c) : []))])]);
    const own = [...gridText, ...sheets.flatMap((s) => [s.name, ...s.rows.flat()])].filter((c): c is string => typeof c === "string" && c !== "Rigueur & clarté");
    for (const text of own) expect(text).not.toMatch(/[·•—–&_…]/);
  });
});
