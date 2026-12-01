import type { Center } from "@/types";
import type { Standing } from "./standings";

// The finale's dashboard: the finalists with their qualifier results.

export interface FinalistRow {
  teamId: string;
  rank: number | null; // among every qualifier team, on the final grade
  standing: Standing | null;
}

// Best first; a finalist missing from the ranking comes last, unranked
export function finalistRows(list: Standing[], finalistIds: string[]): FinalistRow[] {
  const byTeam = new Map(list.map((s) => [s.teamId, s]));
  return finalistIds
    .map((teamId) => ({ teamId, standing: byTeam.get(teamId) ?? null, rank: byTeam.get(teamId)?.ranks.final ?? null }))
    .sort((a, b) => (a.rank ?? Infinity) - (b.rank ?? Infinity));
}

// How many, from which centers (most first), and the last final grade kept
export function finalistFigures(rows: FinalistRow[], centerOf: (teamId: string) => Center | undefined) {
  const counts = new Map<Center, number>();
  for (const row of rows) {
    const center = centerOf(row.teamId);
    if (center) counts.set(center, (counts.get(center) ?? 0) + 1);
  }
  const grades = rows.map((r) => r.standing?.notes.final).filter((g): g is number => g != null);
  return {
    count: rows.length,
    byCenter: [...counts].sort((a, b) => b[1] - a[1]),
    cutGrade: grades.length ? Math.min(...grades) : null,
  };
}
