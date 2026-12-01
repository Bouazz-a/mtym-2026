import { QUALIFS_PROBLEMS } from "@/utils/labels";
import { SETTLE } from "./timing";

const names = (files: Record<string, unknown>) => new Set(Object.keys(files).map((path) => path.split("/").at(-1)));

describe("the pictures of the public draw", () => {
  it("has each problem, bare then with more and more snow", () => {
    const art = names(import.meta.glob("@/assets/ceremony/*.webp"));
    for (const problem of QUALIFS_PROBLEMS) {
      for (let stage = 0; stage <= SETTLE.length; stage++) expect(art).toContain(`p${problem}-${stage}.webp`);
    }
  });

  it("has the number of each of the 36 cards", () => {
    const numbers = names(import.meta.glob("@/assets/ceremony/numbers/*.webp"));
    for (let n = 1; n <= 36; n++) expect(numbers).toContain(`${n}.webp`);
  });
});
