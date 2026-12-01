import { describe, expect, it } from "vitest";
import { gradedAmong } from "./duos";

const passage = (id: string, defenderTeamId: string, problemNumber: number, finale = false) => ({ id, defenderTeamId, problemNumber, finale });

describe("gradedAmong", () => {
  it("counts a passage with an oral note", () => {
    expect(gradedAmong([passage("p1", "A", 2)], ["p1"], new Set())).toEqual(new Set(["p1"]));
  });

  it("counts a qualifier passage whose defended report the duo graded", () => {
    expect(gradedAmong([passage("p1", "A", 2)], [], new Set(["A:2"]))).toEqual(new Set(["p1"]));
  });

  it("does not count a finale passage for a report graded at the qualifiers", () => {
    expect(gradedAmong([passage("f1", "A", 2, true)], [], new Set(["A:2"]))).toEqual(new Set());
  });
});
