import type { Prisma } from "@prisma/client";
import { db } from "../db";
import type { AuthenticatedUser } from "../types";
import { teamsOf } from "./passages";
import { gradedPassageIds, passagesJudgedBy } from "./duos";

// Whether a list of grades is the user's own only: always for a jury
// account; for an admin who also judges, when its juror pages ask (?mine=1)
// — its admin pages read every juror's.
export function ownGradesOnly(user: AuthenticatedUser, mine: unknown): boolean {
  return user.role === "jury" || mine === "1";
}

// Passages in which the team plays any role.
function passagesOfTeam(teamId: string): Prisma.PassageWhereInput {
  return {
    OR: [
      { defenderTeamId: teamId },
      { opponentTeamId: teamId },
      { reporterTeamId: teamId },
      { extraTeamId: teamId },
    ],
  };
}

// A team is locked once it appears in a drawn pool: moving it to another
// day (or deleting it on re-import) would silently break that draw.
export async function isTeamInPool(teamId: string): Promise<boolean> {
  return (await db.passage.count({ where: passagesOfTeam(teamId) })) > 0;
}

// The juror sits in the duo judging this passage.
export async function isPassageJuror(accountId: string, passageId: string): Promise<boolean> {
  return (await db.passage.count({ where: { id: passageId, ...passagesJudgedBy(accountId) } })) > 0;
}

// Teams a juror may see: every team of the passages their duo judges, and
// the teams of the reports they were handed.
export async function juryTeamIds(accountId: string): Promise<string[]> {
  const [passages, assigned] = await Promise.all([
    db.passage.findMany({
      where: passagesJudgedBy(accountId),
      select: { defenderTeamId: true, opponentTeamId: true, reporterTeamId: true, extraTeamId: true },
    }),
    db.reportAssignment.findMany({ where: { accountId }, select: { report: { select: { teamId: true } } } }),
  ]);
  return [...new Set([...passages.flatMap(teamsOf), ...assigned.map((a) => a.report.teamId)])];
}

// A juror grades (and so may read) a team's report when it's the problem
// that team defends in a passage the juror's duo judges, or when the report
// was handed to them (Affectation des rapports).
export async function juryCanAccessReport(
  accountId: string,
  teamId: string,
  problemNumber: number,
): Promise<boolean> {
  const [judged, assigned] = await Promise.all([
    db.passage.count({ where: { defenderTeamId: teamId, problemNumber, ...passagesJudgedBy(accountId) } }),
    db.reportAssignment.count({ where: { accountId, report: { teamId, problemNumber } } }),
  ]);
  return judged + assigned > 0;
}

// A juror may open a team's file of a problem when their duo judges the
// passage where the team plays that role on it, in that phase: the
// presentation (defender) at the qualifiers or the finale, the synthesis
// (opponent) at the finale. A finale passage never opens a qualifier file.
export async function juryCanAccessPresentation(
  accountId: string,
  teamId: string,
  problemNumber: number,
): Promise<boolean> {
  return juryJudgesRole(accountId, { defenderTeamId: teamId }, problemNumber, false);
}

export async function juryCanAccessFinaleFile(
  accountId: string,
  file: { teamId: string; problemNumber: number },
  role: "defender" | "opponent",
): Promise<boolean> {
  const team = role === "defender" ? { defenderTeamId: file.teamId } : { opponentTeamId: file.teamId };
  return juryJudgesRole(accountId, team, file.problemNumber, true);
}

// A finale presentation (defender) or synthesis (opponent): the main site
// stores its day (1 or 2) where a problem would be, so the passage is found
// by its round, the problem being the one the draw gives that day
export async function juryCanAccessFinaleDayFile(
  accountId: string,
  file: { teamId: string; problemNumber: number },
  role: "defender" | "opponent",
): Promise<boolean> {
  const team = role === "defender" ? { defenderTeamId: file.teamId } : { opponentTeamId: file.teamId };
  const day = { pool: { round: file.problemNumber, centerDay: { center: "finale" as const } } };
  return (await db.passage.count({ where: { ...team, ...day, ...passagesJudgedBy(accountId) } })) > 0;
}

async function juryJudgesRole(accountId: string, team: Prisma.PassageWhereInput, problemNumber: number, finale: boolean) {
  const atFinale: Prisma.PassageWhereInput = { pool: { centerDay: { center: "finale" } } };
  const phase = finale ? atFinale : { NOT: atFinale }; // a qualifier pool may have no day
  return (await db.passage.count({ where: { ...team, problemNumber, ...passagesJudgedBy(accountId), ...phase } })) > 0;
}

// Once a passage of the day is graded (an oral, or the defender's report by
// its duo), its pools are frozen: redrawing or swapping teams would detach
// those grades from the lineup they were given for. Reports handed out to
// jurors don't freeze it: validating the day again sorts them out
// (services/reportValidation.ts).
export async function isDayGraded(centerDayId: string): Promise<boolean> {
  const passages = await db.passage.findMany({ where: { pool: { centerDayId } }, select: { id: true } });
  return (await gradedPassageIds(passages.map((p) => p.id))).size > 0;
}
