import { FRONT, FRONT_EASE, SETTLE, SQUALL, SWAP, TOTAL, WHEEL_EASE, cubicBezier } from "./timing";

describe("the timing, in seconds", () => {
  it("swaps the letters when the cloud is right in front of them", () => {
    expect(cubicBezier(FRONT_EASE, (SWAP - FRONT[0]) / (FRONT[1] - FRONT[0]))).toBeCloseTo(0.5, 2);
  });

  it("crosses the letters during the squall, and is past them when the problem is announced", () => {
    expect(SQUALL[0]).toBeLessThan(FRONT[0]);
    expect(FRONT[1]).toBeLessThanOrEqual(TOTAL);
    expect(TOTAL).toBeLessThan(SQUALL[3]); // it dies down a little after
  });

  it("lets the snow settle once the front has passed, a little more each time", () => {
    expect(SETTLE[0].from).toBeGreaterThanOrEqual(FRONT[1] - 0.3);
    SETTLE.slice(1).forEach((s, i) => {
      expect(s.from).toBeGreaterThan(SETTLE[i].from);
    });
  });

  it("slows the wheel down from the start, and never turns it back", () => {
    const at = Array.from({ length: 101 }, (_, i) => cubicBezier(WHEEL_EASE, i / 100));
    expect(at[10]).toBeGreaterThan(0.3); // fast at once
    for (let i = 1; i < at.length; i++) expect(at[i]).toBeGreaterThanOrEqual(at[i - 1]);
    expect(at[100]).toBeCloseTo(1);
  });
});
