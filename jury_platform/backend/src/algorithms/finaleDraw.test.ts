import { describe, expect, it } from "vitest";
import { dealSeats, drawFinale, round1From, seatAtRandom } from "./finaleDraw";
import type { DrawnPool } from "./poolDraw";

const ids = Array.from({ length: 36 }, (_, i) => `team-${i}`);
const PROBLEMS = [1, 2, 3, 4];
const ROLES = ["defenderTeamId", "opponentTeamId", "reporterTeamId"] as const;
const passagesOf = (round: DrawnPool[]) => round.flatMap((pool) => pool.passages);
const defendedIn = (round: DrawnPool[]) => new Map(passagesOf(round).map((p) => [p.defenderTeamId, p.problemNumber]));

describe("drawFinale, 36 teams in pools of 3 over 4 problems", () => {
  const draws = Array.from({ length: 300 }, () => drawFinale(ids, PROBLEMS));

  it("never lets a team defend the same problem twice", () => {
    for (const { round1, round2 } of draws) {
      const first = defendedIn(round1);
      for (const [team, problem] of defendedIn(round2)) expect(problem).not.toBe(first.get(team));
    }
  });

  it("gives every team each role once a round, on three different problems", () => {
    for (const draw of draws) {
      for (const [round, letter] of [[draw.round1, "A"], [draw.round2, "B"]] as const) {
        expect(round.map((pool) => pool.label)).toEqual(Array.from({ length: 12 }, (_, i) => `${letter}${i + 1}`));
        for (const role of ROLES) expect(new Set(passagesOf(round).map((p) => p[role]))).toEqual(new Set(ids));
        for (const pool of round) {
          expect(new Set(pool.passages.map((p) => p.problemNumber)).size).toBe(3);
          expect(new Set(pool.passages.flatMap((p) => ROLES.map((role) => p[role]))).size).toBe(3);
          for (const p of pool.passages) expect(new Set(ROLES.map((role) => p[role])).size).toBe(3);
        }
      }
    }
  });

  it("plays each problem as often in every slot, in both rounds", () => {
    for (const { round1, round2 } of draws) {
      for (const round of [round1, round2]) {
        for (const slot of [1, 2, 3]) {
          for (const problem of PROBLEMS) {
            expect(passagesOf(round).filter((p) => p.slot === slot && p.problemNumber === problem)).toHaveLength(3);
          }
        }
      }
    }
  });

  // Nothing but DD is avoided: the other repeats, and two teams meeting
  // again, come up as chance has it
  it("leaves every other repeat to chance", () => {
    const seen = new Set<string>();
    for (const { round1, round2 } of draws) {
      const before = new Map(passagesOf(round1).flatMap((p) => ROLES.map((role) => [`${p[role]}:${p.problemNumber}`, role[0]] as const)));
      for (const p of passagesOf(round2)) for (const role of ROLES) seen.add(`${role[0]}${before.get(`${p[role]}:${p.problemNumber}`) ?? "-"}`);
      const pool1 = new Map(round1.flatMap((pool) => pool.passages.map((p) => [p.defenderTeamId, pool.label] as const)));
      if (round2.some((pool) => new Set(pool.passages.map((p) => pool1.get(p.defenderTeamId))).size < 3)) seen.add("meet again");
    }
    for (const repeat of ["do", "dr", "od", "oo", "or", "rd", "ro", "rr", "meet again"]) expect(seen).toContain(repeat);
    expect(seen).not.toContain("dd");
  });

  it("gives the three other problems the same chance, whatever was defended in round 1", () => {
    const counts = new Map<string, number>();
    for (const { round1, round2 } of draws) {
      const second = defendedIn(round2);
      for (const [team, problem] of defendedIn(round1)) {
        const key = `${problem}>${second.get(team)}`;
        counts.set(key, (counts.get(key) ?? 0) + 1);
      }
    }
    expect(counts.size).toBe(12);
    // 300 x 36 / 12 = 900 each
    for (const n of counts.values()) expect(Math.abs(n - 900)).toBeLessThan(150);
  });
});

describe("dealSeats, the cards of the public draw", () => {
  const deals = Array.from({ length: 2000 }, () => dealSeats(36, PROBLEMS));

  it("deals every place of the 12 pools once, each problem three times a slot", () => {
    for (const cards of deals.slice(0, 200)) {
      expect(new Set(cards.map((c) => `${c.pool}:${c.slot}`)).size).toBe(36);
      for (const slot of [1, 2, 3]) for (const problem of PROBLEMS) {
        expect(cards.filter((c) => c.slot === slot && c.problemNumber === problem)).toHaveLength(3);
      }
      for (let pool = 1; pool <= 12; pool++) expect(new Set(cards.filter((c) => c.pool === pool).map((c) => c.problemNumber)).size).toBe(3);
    }
  });

  // A card's number says nothing: not its problem, its pool nor its time
  it("hides any problem, any pool and any slot behind any number", () => {
    for (const n of [0, 17, 35]) {
      for (const problem of PROBLEMS) expect(Math.abs(deals.filter((d) => d[n].problemNumber === problem).length - 500)).toBeLessThan(120);
      for (const slot of [1, 2, 3]) expect(Math.abs(deals.filter((d) => d[n].slot === slot).length - 667)).toBeLessThan(130);
      expect(new Set(deals.map((d) => d[n].pool)).size).toBe(12);
    }
  });

  it("becomes round 1: each team defends what its card says, where it says", () => {
    const cards = deals[0].map((card, i) => ({ ...card, teamId: ids[i] }));
    const round1 = round1From(cards);
    expect(round1.map((pool) => pool.label)).toEqual(Array.from({ length: 12 }, (_, i) => `A${i + 1}`));
    for (const card of cards) {
      const passage = round1[card.pool - 1].passages.find((p) => p.slot === card.slot)!;
      expect([passage.defenderTeamId, passage.problemNumber]).toEqual([card.teamId, card.problemNumber]);
    }
  });
});

describe("seatAtRandom", () => {
  it("makes every allowed seating as likely as the others", () => {
    // Four teams, four seats, none on its own problem: the 9 derangements
    const counts = new Map<string, number>();
    const defended = new Map(["a", "b", "c", "d"].map((id, i) => [id, i + 1]));
    for (let k = 0; k < 18000; k++) {
      const seating = seatAtRandom([...defended.keys()], [1, 2, 3, 4], defended).join("");
      counts.set(seating, (counts.get(seating) ?? 0) + 1);
    }
    expect(counts.size).toBe(9);
    for (const n of counts.values()) expect(Math.abs(n - 2000)).toBeLessThan(270); // 6 standard deviations
  });

  it("keeps the list it is given as it is", () => {
    const teams = ["a", "b"];
    expect(seatAtRandom(teams, [1, 2], new Map([["a", 1], ["b", 2]]))).toEqual(["b", "a"]);
    expect(teams).toEqual(["a", "b"]);
  });

  it("gives up rather than run forever when no seating is allowed", () => {
    expect(() => seatAtRandom(["a"], [1], new Map([["a", 1]]))).toThrow("Impossible");
  });
});
