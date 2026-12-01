// Finale draw (services/finaleDraw.ts). Pure computation, like poolDraw.ts.
//
// Two rounds in pools of 3, each drawn at random, with a single constraint:
// no team defends the same problem twice (DD). The committee dropped the
// other ones (opposing or reporting a problem already met, meeting a team
// again) for fairness: some teams would have to break them anyway, so chance
// alone decides, the same for every team.
//
// In both rounds the problems are spread over the slots as at the qualifiers
// (spreadProblems), which depends on no team.

import { computePoolBuckets, rotation, shuffle, spreadProblems, type DrawnPool } from "./poolDraw";

export interface FinaleDraw {
  round1: DrawnPool[]; // pools A1, A2…
  round2: DrawnPool[]; // pools B1, B2…
}

// A place in round 1: the problem defended there, in which pool (1 to 12),
// at which time (slot 1 to 3)
export interface Seat {
  pool: number;
  slot: number;
  problemNumber: number;
}

export function drawFinale(teamIds: string[], problemPool: number[]): FinaleDraw {
  const round1 = round1From(dealSeats(teamIds.length, problemPool).map((seat, i) => ({ ...seat, teamId: teamIds[i] })));
  return { round1, round2: drawRound2(round1, problemPool) };
}

// Every place of round 1, in a random order: the cards of the public draw
// (services/finaleCeremony.ts), or who gets what when it is drawn at once
export function dealSeats(teams: number, problemPool: number[]): Seat[] {
  const problems = spreadProblems(computePoolBuckets(teams, 3), problemPool, new Map());
  return shuffle(problems.flatMap((row, pool) => row.map((problemNumber, slot) => ({ pool: pool + 1, slot: slot + 1, problemNumber }))));
}

export function round1From(seats: (Seat & { teamId: string })[]): DrawnPool[] {
  const pools = [...new Set(seats.map((s) => s.pool))].sort((a, b) => a - b);
  return pools.map((pool) => {
    const row = seats.filter((s) => s.pool === pool).sort((a, b) => a.slot - b.slot);
    return rotation(`A${pool}`, row.map((s) => ({ id: s.teamId })), row.map((s) => s.problemNumber));
  });
}

export function drawRound2(round1: DrawnPool[], problemPool: number[]): DrawnPool[] {
  const defended = new Map(round1.flatMap((pool) => pool.passages.map((p) => [p.defenderTeamId, p.problemNumber] as const)));
  const problems = spreadProblems(computePoolBuckets(defended.size, 3), problemPool, new Map());
  const seated = seatAtRandom([...defended.keys()], problems.flat(), defended);
  return problems.map((row, i) => rotation(`B${i + 1}`, seated.splice(0, row.length).map((id) => ({ id })), row));
}

// 36 teams take about 30,000 tries, most of them a few seats long: some
// milliseconds. Only an impossible draw gets anywhere near this.
const MAX_TRIES = 5_000_000;

// The teams in a random order, the k-th one defending seatProblems[k], with
// nobody on the problem it already defended. A try that breaks this is thrown
// away whole and started again: that is what makes every allowed order
// exactly as likely as the others (repairing a try would favor some).
export function seatAtRandom(teamIds: string[], seatProblems: number[], defended: ReadonlyMap<string, number>): string[] {
  const order = shuffle(teamIds);
  const before = order.map((id) => defended.get(id));
  // Seats one team at a time (Fisher-Yates), up to the first forbidden one
  const tryOnce = () => {
    for (let seat = 0; seat < order.length; seat++) {
      const from = seat + Math.floor(Math.random() * (order.length - seat));
      [order[seat], order[from]] = [order[from], order[seat]];
      [before[seat], before[from]] = [before[from], before[seat]];
      if (before[seat] === seatProblems[seat]) return false;
    }
    return true;
  };
  for (let tries = 0; tries < MAX_TRIES; tries++) if (tryOnce()) return order;
  throw new Error("Impossible de composer le tour 2 sans qu'une équipe défende deux fois le même problème.");
}
