import type { Standing } from "./standings";
import { ranking } from "./stats";

// The finalists: the first 36 of the qualifier ranking on the final grade.
// Teams with no final grade are never in it. When the grade of the 36th is
// shared across the cut, `tied` names those teams so the admin picks.
export const FINALISTS = 36;

export function finalistCut(list: Standing[], size = FINALISTS): { teamIds: string[]; cutGrade: number | null; tied: Standing[] } {
  // Best first; equal grades keep the order they came in
  const ranked = list.filter((s) => s.notes.final !== null).sort((a, b) => b.notes.final! - a.notes.final!);
  const taken = ranked.slice(0, size);
  const cutGrade = taken.length ? taken[taken.length - 1].notes.final : null;
  const places = ranking(ranked.map((s) => s.notes.final!)); // ties as on Résultats
  const tiedAcross = ranked.length > size && places[size] === places[size - 1];
  return {
    teamIds: taken.map((s) => s.teamId),
    cutGrade,
    tied: tiedAcross ? ranked.filter((_, i) => places[i] === places[size - 1]) : [],
  };
}
