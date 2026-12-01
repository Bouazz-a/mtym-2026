import { describe, expect, it } from "vitest";
import { FINALE_SCHEDULE, planFinaleDraw } from "./finaleDraw";
import { BadRequestError } from "../utils/errors";

const teams = Array.from({ length: 36 }, (_, i) => `team-${i}`);
const days = [{ id: "fri", date: "2026-12-25" }, { id: "sat", date: "2026-12-26" }];

describe("planFinaleDraw", () => {
  const plan = planFinaleDraw(teams, days);

  it("draws twelve pools of three in each round", () => {
    for (const round of [plan.round1, plan.round2]) {
      expect(round.pools).toHaveLength(12);
      for (const pool of round.pools) expect(pool.passages).toHaveLength(3);
    }
  });

  it("puts every team in exactly one pool per round", () => {
    for (const round of [plan.round1, plan.round2]) {
      const defenders = round.pools.flatMap((pool) => pool.passages.map((p) => p.defenderTeamId));
      expect(new Set(defenders).size).toBe(36);
    }
  });

  it("plays round 1 on the earlier day, whatever the order given", () => {
    const swapped = planFinaleDraw(teams, [days[1], days[0]]);
    expect(swapped.round1.dayId).toBe("fri");
    expect(swapped.round2.dayId).toBe("sat");
  });

  it("never lets a team defend the same problem in both rounds", () => {
    const defended = new Map(plan.round1.pools.flatMap((pool) => pool.passages.map((p) => [p.defenderTeamId, p.problemNumber] as const)));
    for (const p of plan.round2.pools.flatMap((pool) => pool.passages)) {
      expect(p.problemNumber).not.toBe(defended.get(p.defenderTeamId));
    }
  });

  it("needs the two days of the finale", () => {
    expect(() => planFinaleDraw(teams, [days[0]])).toThrow(BadRequestError);
    expect(() => planFinaleDraw(teams, [days[0]])).toThrow("Déclarez les deux journées de la finale avant le tirage");
  });

  it("schedules three passages of an hour, twenty minutes apart for deliberation", () => {
    expect(FINALE_SCHEDULE).toEqual([
      { start: "09:00", minutes: 60 },
      { start: "10:20", minutes: 60 },
      { start: "11:40", minutes: 60 },
    ]);
  });
});
