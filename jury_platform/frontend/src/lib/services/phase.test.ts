import { inPhase } from "./phase";

const pool = (id: string, center: "rabat" | "finale" | null) => ({ id, centerDay: center ? { center } : null });

describe("inPhase", () => {
  const pools = [pool("cas", "rabat"), pool("fin", "finale"), pool("loose", null)];

  it("keeps the qualifier pools, a pool without a day counting as one", () => {
    expect(inPhase(pools, "qualifs").map((p) => p.id)).toEqual(["cas", "loose"]);
  });

  it("keeps the finale pools only", () => {
    expect(inPhase(pools, "finale").map((p) => p.id)).toEqual(["fin"]);
  });
});
