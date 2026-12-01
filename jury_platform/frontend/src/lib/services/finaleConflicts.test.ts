import { defendedTwice } from "./finaleConflicts";

const passage = (id: string, problemNumber: number, defenderTeamId: string, opponentTeamId: string, reporterTeamId: string) =>
  ({ id, problemNumber, defenderTeamId, opponentTeamId, reporterTeamId });
const pools = (second: ReturnType<typeof passage>) => [
  { round: 1, passages: [passage("a1", 1, "D", "O", "R")] },
  { round: 2, passages: [second] },
];

describe("defendedTwice", () => {
  it("names the team that defends a problem in both rounds, and its two passages", () => {
    const { teamIds, passageIds } = defendedTwice(pools(passage("b1", 1, "D", "x", "y")));
    expect(teamIds).toEqual(["D"]);
    expect([...passageIds]).toEqual(["a1", "b1"]);
  });

  it.each([
    ["another problem defended", passage("b1", 2, "D", "x", "y")],
    ["a problem opposed, then defended", passage("b1", 1, "O", "x", "y")],
    ["a problem reported, then defended", passage("b1", 1, "R", "x", "y")],
    ["a problem defended, then opposed", passage("b1", 1, "x", "D", "y")],
    ["a problem opposed twice", passage("b1", 1, "x", "O", "y")],
  ])("allows %s", (_, second) => {
    expect(defendedTwice(pools(second)).teamIds).toEqual([]);
  });

  it("says nothing before the draw", () => {
    expect(defendedTwice([])).toEqual({ teamIds: [], passageIds: new Set() });
  });
});
