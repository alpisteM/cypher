import { describe, expect, it } from "vitest";
import { keptResults } from "../module/rules/dice.mjs";

describe("keptResults", () => {
  it("keeps one die of a single-die roll", () => {
    expect(keptResults([2, 5, 4], 1, 1)).toEqual([
      { result: 2, active: false, discarded: true },
      { result: 5, active: true, discarded: false },
      { result: 4, active: false, discarded: true }
    ]);
  });

  it("keeps every die of the kept roll in a multi-die roll", () => {
    expect(keptResults([1, 1, 3, 4], 2, 1).map(r => r.active)).toEqual([false, false, true, true]);
  });

  it("keeps the first roll when it is the kept one", () => {
    expect(keptResults([6], 1, 0)).toEqual([{ result: 6, active: true, discarded: false }]);
  });
});
