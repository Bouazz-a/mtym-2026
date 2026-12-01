// The finale's only constraint: no team defends the same problem twice. The
// draw never does it (backend algorithms/finaleDraw.ts), a passage edited by
// hand can: the teams it happens to and their passages, from the pools as
// they are now.
interface Passage { id: string; problemNumber: number; defenderTeamId: string }

export function defendedTwice(pools: { round: number; passages: Passage[] }[]): { teamIds: string[]; passageIds: Set<string> } {
  const inRound = (round: number) => pools.filter((p) => p.round === round).flatMap((p) => p.passages);
  const pairs = inRound(1).flatMap((a) =>
    inRound(2).filter((b) => b.defenderTeamId === a.defenderTeamId && b.problemNumber === a.problemNumber).map((b) => [a, b]));
  return { teamIds: pairs.map(([a]) => a.defenderTeamId), passageIds: new Set(pairs.flat().map((p) => p.id)) };
}
