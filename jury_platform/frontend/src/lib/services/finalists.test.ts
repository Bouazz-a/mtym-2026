import type { Standing } from "./standings";
import { finalistCut } from "./finalists";

const standing = (teamId: string, final: number | null): Standing => ({
  teamId,
  notes: { defender: null, opponent: null, reporter: null, report: null, oral: null, final },
  ranks: { final: null, oral: null, report: null },
  gap: null,
});
// t0 best (99), then 98, 97…
const graded = (n: number) => Array.from({ length: n }, (_, i) => standing(`t${i}`, 99 - i));

describe("finalistCut", () => {
  it("takes the first 36 on the final grade", () => {
    const cut = finalistCut([...graded(40)].reverse());
    expect(cut.teamIds).toEqual(graded(36).map((s) => s.teamId));
    expect(cut.cutGrade).toBe(64);
    expect(cut.tied).toEqual([]);
  });

  it("names the teams tied across the cut, and still proposes the first 36", () => {
    const list = graded(40);
    list[35] = standing("t35", 64);
    list[36] = standing("t36", 64);
    list[34] = standing("t34", 64);
    const cut = finalistCut(list);
    expect(cut.tied.map((s) => s.teamId)).toEqual(["t34", "t35", "t36"]);
    expect(cut.teamIds).toHaveLength(36);
    expect(cut.teamIds.slice(-2)).toEqual(["t34", "t35"]);
  });

  it("sees a tie that only floating point hides, as Résultats does", () => {
    const list = graded(40);
    list[35] = standing("t35", 64 + 1e-12);
    list[36] = standing("t36", 64);
    expect(finalistCut(list).tied.map((s) => s.teamId)).toEqual(["t35", "t36"]);
  });

  it("never takes a team without a final grade", () => {
    const cut = finalistCut([...graded(30), standing("none", null)]);
    expect(cut.teamIds).toHaveLength(30);
    expect(cut.teamIds).not.toContain("none");
  });
});
