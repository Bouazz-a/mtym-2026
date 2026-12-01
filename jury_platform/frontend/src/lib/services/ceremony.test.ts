import type { Ceremony } from "@/types";
import { calledTeam, closedCards, isDone, leftByProblem, randomCard, waitingTeams } from "./ceremony";

const closed = (number: number) => ({ number, teamId: null, problemNumber: null, pool: null, slot: null });
const open = (number: number, teamId: string, problemNumber: number) => ({ number, teamId, problemNumber, pool: "A1", slot: 1 });
const ceremony = (cards: Ceremony["cards"]): Ceremony => ({ startedAt: "", startedBy: "", callOrder: ["a", "b", "c", "d"], cards });
const started = ceremony([closed(1), open(2, "b", 3), closed(3), closed(4)]);
const ended = ceremony([open(1, "a", 1), open(2, "b", 3), open(3, "c", 2), open(4, "d", 4)]);

describe("the public draw", () => {
  it("calls the teams in the order drawn, those served aside", () => {
    expect(waitingTeams(started)).toEqual(["a", "c", "d"]);
    expect(calledTeam(started, null)).toBe("a");
  });

  it("calls the team the admin asks for, until it is served", () => {
    expect(calledTeam(started, "d")).toBe("d");
    expect(calledTeam(started, "b")).toBe("a"); // has its card: back to the order
  });

  it("ends when no card is left", () => {
    expect([isDone(started), isDone(ended)]).toEqual([false, true]);
    expect(calledTeam(ended, null)).toBeNull();
  });

  it("counts the cards left for each problem, all equally dealt", () => {
    expect(leftByProblem(started)).toEqual([[1, 1], [2, 1], [3, 0], [4, 1]]);
    expect(leftByProblem(ended).every(([, left]) => left === 0)).toBe(true);
  });

  it("picks a closed card at random, never an open one", () => {
    expect(closedCards(started)).toEqual([1, 3, 4]);
    expect([0, 0.34, 0.99].map((r) => randomCard(started, () => r))).toEqual([1, 3, 4]);
    expect(randomCard(ended, () => 0)).toBeNull();
  });
});
