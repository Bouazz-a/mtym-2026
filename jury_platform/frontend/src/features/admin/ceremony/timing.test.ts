import { FRONT, FRONT_EASE, SETTLE, SQUALL, SWAP, TOTAL } from "./timing";

// How far along a cubic-bezier is at time t (0 to 1), as a browser works it out
function eased([x1, y1, x2, y2]: readonly number[], t: number): number {
  const at = (a: number, b: number, u: number) => 3 * a * u * (1 - u) ** 2 + 3 * b * u ** 2 * (1 - u) + u ** 3;
  let [low, high] = [0, 1];
  for (let i = 0; i < 50; i++) {
    const mid = (low + high) / 2;
    if (at(x1, x2, mid) < t) low = mid;
    else high = mid;
  }
  return at(y1, y2, low);
}

describe("the timing, in seconds", () => {
  it("swaps the letters when the cloud is right in front of them", () => {
    expect(eased(FRONT_EASE, (SWAP - FRONT[0]) / (FRONT[1] - FRONT[0]))).toBeCloseTo(0.5, 2);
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
});
