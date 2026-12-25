import { clock, remaining } from "./timerClock";

describe("a role's timer", () => {
  it("counts down from the role's time, paused or running", () => {
    const total = 15 * 60_000;
    expect(remaining({ startedAt: null, spent: 0 }, total, 5_000)).toBe(total);
    expect(remaining({ startedAt: 1_000, spent: 0 }, total, 61_000)).toBe(total - 60_000);
    // paused after 2 min, then running again for 30 s
    expect(remaining({ startedAt: 100_000, spent: 120_000 }, total, 130_000)).toBe(total - 150_000);
  });

  it("shows minutes and seconds, and the time over once it is up", () => {
    expect(clock(15 * 60_000)).toBe("15:00");
    expect(clock(59_001)).toBe("1:00");
    expect(clock(800)).toBe("0:01");
    expect(clock(0)).toBe("0:00");
    expect(clock(-400)).toBe("0:00");
    expect(clock(-42_000)).toBe("+0:42");
    expect(clock(-61_500)).toBe("+1:01");
  });
});
