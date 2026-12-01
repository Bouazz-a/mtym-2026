import { CENTERS, centerLabel, phaseCenters } from "./labels";

describe("phaseCenters", () => {
  it("gives the finale alone in the finale phase", () => {
    expect(phaseCenters("finale")).toEqual([{ value: "finale", label: "Finale" }]);
  });

  it("gives the eight qualifier centers in the qualifier phase", () => {
    expect(phaseCenters("qualifs")).toEqual(CENTERS);
    expect(phaseCenters("qualifs")).toHaveLength(8);
  });

  it("names the finale", () => {
    expect(centerLabel("finale")).toBe("Finale");
  });
});
