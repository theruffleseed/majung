import { describe, it } from "node:test";
import { expect } from "./expect";
import { DOT_KINDS, dotRank, isDot, isHonor, isNatural } from "../src/index";

describe("tile kind predicates", () => {
  it("does not confuse the Red dragon (Rd) with a dot", () => {
    expect(isDot("Rd")).toBe(false);
    expect(dotRank("Rd")).toBe(null);
    expect(isHonor("Rd")).toBe(true);
    expect(isNatural("Rd")).toBe(true);
    for (const kind of DOT_KINDS) {
      expect(isDot(kind)).toBe(true);
      expect(dotRank(kind)).toBe(Number(kind[0]));
    }
  });
});
