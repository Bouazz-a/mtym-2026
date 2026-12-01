import type { Standing } from "./standings";
import { finalistFigures, finalistRows } from "./finaleDashboard";

const standing = (teamId: string, final: number | null, rank: number | null): Standing => ({
  teamId,
  notes: { defender: null, opponent: null, reporter: null, report: null, oral: null, final },
  ranks: { final: rank, oral: null, report: null },
  gap: null,
});
const list = [standing("a", 90, 1), standing("b", 85, 2), standing("c", 80, 3), standing("d", 75, 4), standing("e", 70, 5)];

describe("finalistRows", () => {
  it("keeps each finalist's rank among every qualifier team, gaps included", () => {
    expect(finalistRows(list, ["e", "a", "b"]).map((r) => [r.teamId, r.rank])).toEqual([["a", 1], ["b", 2], ["e", 5]]);
  });

  it("lists a finalist missing from the ranking last, with no rank", () => {
    expect(finalistRows(list, ["ghost", "b"]).map((r) => [r.teamId, r.rank])).toEqual([["b", 2], ["ghost", null]]);
  });
});

describe("finalistFigures", () => {
  it("counts the finalists per center and gives the last grade kept", () => {
    const center = { a: "rabat", b: "rabat", e: "oujda" } as const;
    const figures = finalistFigures(finalistRows(list, ["a", "b", "e"]), (id) => center[id as keyof typeof center]);
    expect(figures.count).toBe(3);
    expect(figures.byCenter).toEqual([["rabat", 2], ["oujda", 1]]);
    expect(figures.byCenter.reduce((s, [, n]) => s + n, 0)).toBe(3);
    expect(figures.cutGrade).toBe(70);
  });
});
