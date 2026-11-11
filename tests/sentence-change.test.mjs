import { describe, expect, it } from "vitest";
import { focusPicksNeeded } from "../module/rules/creation.mjs";
import {
  FOCUS_ROLES,
  changeModes,
  changePicks,
  focusPickSources,
  focusTierLimit,
  needsTimingWarning,
  replaceTargets,
  splitFoci
} from "../module/rules/sentence-change.mjs";

describe("FOCUS_ROLES", () => {
  it("names the two marks a focus can carry", () => {
    expect(FOCUS_ROLES).toEqual({ switched: "switched", former: "former" });
  });
});

describe("changeModes", () => {
  it("adds silently while the character lacks its expected descriptors", () => {
    expect(changeModes("descriptor", 0, 1)).toEqual([]);
    expect(changeModes("descriptor", 1, 2)).toEqual([]);
  });

  it("offers replace or additional once the descriptors are complete", () => {
    expect(changeModes("descriptor", 1, 1)).toEqual(["replace", "additional"]);
    expect(changeModes("descriptor", 2, 2)).toEqual(["replace", "additional"]);
  });

  it("adds a first focus silently", () => {
    expect(changeModes("focus", 0, 1)).toEqual([]);
  });

  it("offers replace, switch or additional for a focus", () => {
    expect(changeModes("focus", 1, 1)).toEqual(["replace", "switch", "additional"]);
    expect(changeModes("focus", 2, 1)).toEqual(["replace", "switch", "additional"]);
  });
});

describe("changePicks", () => {
  it("new and replace pick the tier's usual count up to the tier", () => {
    expect(changePicks("new", 3)).toEqual({ count: focusPicksNeeded(3), maxTier: 3, onlyTier: null });
    expect(changePicks("replace", 1)).toEqual({ count: focusPicksNeeded(1), maxTier: 1, onlyTier: null });
  });

  it("switch picks one ability of a lower tier", () => {
    expect(changePicks("switch", 3)).toEqual({ count: 1, maxTier: 2, onlyTier: null });
  });

  it("switch at tier 1 picks nothing", () => {
    expect(changePicks("switch", 1)).toEqual({ count: 0, maxTier: 0, onlyTier: null });
  });

  it("additional picks two tier 1 abilities at any tier", () => {
    expect(changePicks("additional", 5)).toEqual({ count: 2, maxTier: 1, onlyTier: 1 });
  });
});

describe("needsTimingWarning", () => {
  it("warns for switch and additional with no pending focus pick", () => {
    expect(needsTimingWarning("switch", 0)).toBe(true);
    expect(needsTimingWarning("additional", 0)).toBe(true);
  });

  it("is quiet with a pending pick or for other modes", () => {
    expect(needsTimingWarning("switch", 1)).toBe(false);
    expect(needsTimingWarning("replace", 0)).toBe(false);
    expect(needsTimingWarning("new", 0)).toBe(false);
  });
});

describe("focusTierLimit", () => {
  it("a switched-to focus offers tiers below the character's", () => {
    expect(focusTierLimit("switched", 7)).toBe(6);
  });

  it("any other focus offers up to the character's tier", () => {
    expect(focusTierLimit(null, 7)).toBe(7);
  });
});

describe("splitFoci", () => {
  it("separates active and former foci keeping order", () => {
    const foci = [
      { id: "a", role: null },
      { id: "b", role: "former" },
      { id: "c", role: "switched" }
    ];
    expect(splitFoci(foci)).toEqual({ active: [foci[0], foci[2]], former: [foci[1]] });
  });

  it("handles no foci", () => {
    expect(splitFoci([])).toEqual({ active: [], former: [] });
  });
});

describe("focusPickSources", () => {
  it("lists every active focus with its tier limit", () => {
    const foci = [
      { id: "a", role: "former" },
      { id: "b", role: "switched" },
      { id: "c", role: null }
    ];
    expect(focusPickSources(foci, 4)).toEqual([
      { id: "b", maxTier: 3 },
      { id: "c", maxTier: 4 }
    ]);
  });

  it("offers nothing when only former foci are left", () => {
    expect(focusPickSources([{ id: "a", role: "former" }], 4)).toEqual([]);
  });
});

describe("replaceTargets", () => {
  it("never offers a former focus", () => {
    expect(
      replaceTargets("focus", [
        { id: "a", role: "former" },
        { id: "b", role: null }
      ])
    ).toEqual([{ id: "b", role: null }]);
  });

  it("offers every descriptor", () => {
    const held = [
      { id: "a", role: null },
      { id: "b", role: null }
    ];
    expect(replaceTargets("descriptor", held)).toEqual(held);
  });
});
