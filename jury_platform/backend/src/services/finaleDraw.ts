import type { Prisma } from "@prisma/client";
import { drawFinale, type FinaleDraw } from "../algorithms/finaleDraw";
import { QUALIFS_PROBLEMS, type DrawnPool } from "../algorithms/poolDraw";
import { BadRequestError } from "../utils/errors";
import { createPools } from "./pools";

// The finale draw: round 1 on the first day, round 2 on the second, in pools
// of three, at random but for one rule: no team defends the same problem
// twice (algorithms/finaleDraw.ts). In public, card by card
// (finaleCeremony.ts), or both rounds at once (planFinaleDraw).

// A passage of an hour, then twenty minutes of deliberation
export const FINALE_SCHEDULE = [
  { start: "09:00", minutes: 60 },
  { start: "10:20", minutes: 60 },
  { start: "11:40", minutes: 60 },
];

interface RoundPlan {
  dayId: string;
  pools: DrawnPool[];
}

const inOrder = (days: { id: string; date: string }[]) => {
  if (days.length !== 2) throw new BadRequestError("Déclarez les deux journées de la finale avant le tirage");
  return [...days].sort((a, b) => a.date.localeCompare(b.date)).map((d) => d.id);
};

// The finale's two days, round 1's first
export async function roundDays(tx: Prisma.TransactionClient): Promise<string[]> {
  return inOrder(await tx.centerDay.findMany({ where: { center: "finale" }, select: { id: true, date: true } }));
}

export async function saveFinaleRounds(tx: Prisma.TransactionClient, [first, second]: string[], { round1, round2 }: FinaleDraw) {
  await createPools(tx, first, round1, 1);
  await createPools(tx, second, round2, 2);
}

export function planFinaleDraw(
  teamIds: string[],
  days: { id: string; date: string }[],
): { round1: RoundPlan; round2: RoundPlan } {
  const [first, second] = inOrder(days);
  const { round1, round2 } = drawFinale(teamIds, QUALIFS_PROBLEMS);
  return { round1: { dayId: first, pools: round1 }, round2: { dayId: second, pools: round2 } };
}
