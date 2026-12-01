import type { Ceremony } from "@/types";
import { QUALIFS_PROBLEMS } from "@/utils/labels";

// The public draw of the finale (page Tirage public): what the page works
// out from the cards. The server decides everything else.

// Each problem's colour on the stage, always next to its number
export const PROBLEM_COLOR: Record<number, string> = {
  1: "var(--saffron)",
  2: "var(--sage)",
  3: "var(--rose)",
  4: "#5b8def", // not white: the problem stands in the snow
};

export const closedCards = ({ cards }: Ceremony): number[] => cards.filter((c) => c.teamId === null).map((c) => c.number);

export const isDone = (ceremony: Ceremony): boolean => closedCards(ceremony).length === 0;

export function waitingTeams({ callOrder, cards }: Ceremony): string[] {
  const served = new Set(cards.map((c) => c.teamId));
  return callOrder.filter((id) => !served.has(id));
}

// The team whose turn it is: the one the admin asked for while it waits,
// else the first of the order
export function calledTeam(ceremony: Ceremony, asked: string | null): string | null {
  const waiting = waitingTeams(ceremony);
  return asked && waiting.includes(asked) ? asked : waiting[0] ?? null;
}

// [problem, closed cards that hide it]: everyone can count them, there are
// as many cards for each
export function leftByProblem({ cards }: Ceremony): [number, number][] {
  const each = cards.length / QUALIFS_PROBLEMS.length;
  return QUALIFS_PROBLEMS.map((p) => [p, each - cards.filter((c) => c.problemNumber === p).length]);
}

export function randomCard(ceremony: Ceremony, random: () => number = Math.random): number | null {
  const closed = closedCards(ceremony);
  return closed[Math.floor(random() * closed.length)] ?? null;
}
