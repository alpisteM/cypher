import { describe, expect, it } from "vitest";
import {
  defeatedChange,
  DISPLAY_MODES,
  rememberDead,
  rememberScrolling,
  scrollingDelays,
  scrollingChanges,
  scrollingSnapshot,
  scrollingVisible,
  shouldSnapshot,
  partyDropCells,
  poolRingSegments,
  rangeCategory,
  rangeUnitSystem,
  worstWound
} from "../module/rules/canvas.mjs";

describe("rangeCategory", () => {
  it.each([
    [0, "ft", "immediate"],
    [10, "ft", "immediate"],
    [10.01, "ft", "short"],
    [50, "ft", "short"],
    [100, "ft", "long"],
    [500, "ft", "veryLong"],
    [500.5, "ft", "beyond"],
    [3.5, "m", "immediate"],
    [3.6, "m", "short"],
    [16, "m", "short"],
    [30, "m", "long"],
    [150, "m", "veryLong"],
    [151, "m", "beyond"]
  ])("%s %s → %s", (distance, units, category) => {
    expect(rangeCategory(distance, units)).toBe(category);
  });

  it("accepts common spellings of feet and metres", () => {
    for (const units of ["ft.", "Feet", " FT ", "foot", "metres", "Meters", "meter"]) {
      expect(rangeCategory(5, units)).not.toBeNull();
    }
    expect(rangeUnitSystem("ft.")).toBe("ft");
    expect(rangeUnitSystem("Metres")).toBe("m");
  });

  it("returns null for other units or bad distances", () => {
    for (const units of ["", "mi", "sq", "km", undefined, null]) expect(rangeCategory(5, units)).toBeNull();
    expect(rangeCategory(-1, "ft")).toBeNull();
    expect(rangeCategory(Number.NaN, "ft")).toBeNull();
    expect(rangeCategory(Infinity, "ft")).toBeNull();
  });
});

describe("poolRingSegments", () => {
  const pools = (might, speed, intellect, max = 10) => ({
    might: { value: might, max },
    speed: { value: speed, max },
    intellect: { value: intellect, max }
  });

  it("places the three segments on the lower half", () => {
    const segments = poolRingSegments(pools(10, 10, 10));
    expect(segments.map(({ stat, start, end }) => [stat, start, end])).toEqual([
      ["might", 212, 264],
      ["speed", 154, 206],
      ["intellect", 96, 148]
    ]);
    for (const { start, end } of segments) {
      expect(start).toBeGreaterThan(90);
      expect(end).toBeLessThan(270);
    }
  });

  it("fills Might and Intellect from the bottom and Speed from left to right", () => {
    const [might, speed, intellect] = poolRingSegments(pools(5, 5, 5));
    expect([might.fillStart, might.fillEnd]).toEqual([212, 238]);
    expect([speed.fillStart, speed.fillEnd]).toEqual([180, 206]);
    expect([intellect.fillStart, intellect.fillEnd]).toEqual([122, 148]);
  });

  it("clamps above max and handles max 0", () => {
    const [might] = poolRingSegments(pools(15, 0, 0));
    expect(might.fillEnd).toBe(264);
    const empty = poolRingSegments(pools(3, 3, 3, 0));
    expect(empty.every(({ fillStart, fillEnd }) => fillStart === fillEnd)).toBe(true);
    const [negative] = poolRingSegments(pools(-2, 3, 3));
    expect(negative.fillEnd).toBe(negative.fillStart);
  });
});

describe("worstWound", () => {
  const track = (minor = 0, moderate = 0, major = 0, max = [3, 3, 3]) => ({
    minor: { value: minor, max: max[0] },
    moderate: { value: moderate, max: max[1] },
    major: { value: major, max: max[2] }
  });

  it("picks the most severe wound taken", () => {
    expect(worstWound(track())).toBeNull();
    expect(worstWound(track(2))).toBe("minor");
    expect(worstWound(track(3, 1))).toBe("moderate");
    expect(worstWound(track(0, 0, 1))).toBe("major");
  });

  it("works with other track sizes and hand edits", () => {
    expect(worstWound(track(5, 0, 0, [5, 4, 3]))).toBe("minor");
    expect(worstWound(track(0, 9, 0))).toBe("moderate");
  });
});

describe("defeatedChange", () => {
  it("marks and unmarks only on a change", () => {
    expect(defeatedChange(false, true)).toBe("mark");
    expect(defeatedChange(true, false)).toBe("unmark");
    expect(defeatedChange(true, true)).toBeNull();
    expect(defeatedChange(false, false)).toBeNull();
    expect(defeatedChange(undefined, true)).toBeNull();
  });
});

describe("rememberDead", () => {
  it("keeps each actor's state apart in one batch update", () => {
    const options = {};
    rememberDead(options, "a", true);
    rememberDead(options, "b", false);
    expect(defeatedChange(options.cypherWasDead.a, false)).toBe("unmark");
    expect(defeatedChange(options.cypherWasDead.b, true)).toBe("mark");
    expect(options.cypherWasDead.c).toBeUndefined();
  });
});

describe("scrollingSnapshot", () => {
  it("reads a character's Pools and wounds", () => {
    const system = {
      pools: { might: { value: 8 }, speed: { value: 5 }, intellect: { value: 3 } },
      wounds: { minor: { value: 1 }, moderate: { value: 0 }, major: { value: 0 } }
    };
    expect(scrollingSnapshot("character", system)).toEqual({
      might: 8,
      speed: 5,
      intellect: 3,
      minor: 1,
      moderate: 0,
      major: 0
    });
  });

  it("reads an NPC's health and nothing for other types", () => {
    expect(scrollingSnapshot("npc", { health: { value: 9 } })).toEqual({ health: 9 });
    expect(scrollingSnapshot("party", {})).toBeNull();
  });

  it("reads missing numbers as 0", () => {
    expect(scrollingSnapshot("npc", {})).toEqual({ health: 0 });
  });
});

describe("shouldSnapshot", () => {
  it.each([
    ["character", { system: {} }, true],
    ["npc", { "system.health.value": 3 }, true],
    ["character", { name: "x" }, false],
    ["party", { system: {} }, false]
  ])("%s %j → %s", (type, changes, expected) => {
    expect(shouldSnapshot(type, changes)).toBe(expected);
  });
});

describe("rememberScrolling", () => {
  it("keeps each actor's snapshot apart in a shared options object", () => {
    const options = {};
    rememberScrolling(options, "a", { health: 3 });
    rememberScrolling(options, "b", { health: 7 });
    rememberScrolling(options, "c", null);
    expect(options.cypherOldValues).toEqual({ a: { health: 3 }, b: { health: 7 } });
  });
});

describe("scrollingChanges", () => {
  const full = { might: 8, speed: 5, intellect: 3, minor: 0, moderate: 0, major: 0 };

  it("lists Pool then wound changes in order", () => {
    expect(scrollingChanges(full, { ...full, might: 0, minor: 1 })).toEqual([
      { key: "might", kind: "pool", delta: -8 },
      { key: "minor", kind: "wound", delta: 1 }
    ]);
  });

  it("gives several wounds and removals as one delta each", () => {
    expect(scrollingChanges(full, { ...full, moderate: 2 })).toEqual([
      { key: "moderate", kind: "wound", delta: 2 }
    ]);
    expect(scrollingChanges({ ...full, major: 1 }, full)).toEqual([
      { key: "major", kind: "wound", delta: -1 }
    ]);
  });

  it("reads NPC health", () => {
    expect(scrollingChanges({ health: 9 }, { health: 6 })).toEqual([
      { key: "health", kind: "health", delta: -3 }
    ]);
  });

  it("reports only the values the update itself changed", () => {
    const changed = { system: { pools: { speed: { value: 2 } } } };
    expect(scrollingChanges(full, { ...full, might: 4, speed: 2 }, changed)).toEqual([
      { key: "speed", kind: "pool", delta: -3 }
    ]);
    expect(scrollingChanges({ health: 9 }, { health: 6 }, { system: { level: 2 } })).toEqual([]);
    expect(scrollingChanges({ health: 9 }, { health: 6 }, { system: { health: { value: 6 } } })).toEqual([
      { key: "health", kind: "health", delta: -3 }
    ]);
  });

  it("gives nothing without a change or without old values", () => {
    expect(scrollingChanges(full, { ...full })).toEqual([]);
    expect(scrollingChanges(undefined, full)).toEqual([]);
    expect(scrollingChanges(full, null)).toEqual([]);
  });
});

describe("scrollingVisible", () => {
  const { NONE, CONTROL, OWNER_HOVER, HOVER, OWNER, ALWAYS } = DISPLAY_MODES;
  it.each([
    [ALWAYS, false, true],
    [HOVER, false, true],
    [OWNER, false, false],
    [OWNER, true, true],
    [OWNER_HOVER, false, false],
    [OWNER_HOVER, true, true],
    [CONTROL, false, false],
    [CONTROL, true, true],
    [NONE, true, false],
    [NONE, false, false]
  ])("mode %s, owner %s → %s", (mode, owner, expected) => {
    expect(scrollingVisible({ mode, owner, visible: true, secret: false })).toBe(expected);
  });

  it("hides the text on a token this client can't see or a secret one", () => {
    expect(scrollingVisible({ mode: ALWAYS, owner: true, visible: false, secret: false })).toBe(false);
    expect(scrollingVisible({ mode: ALWAYS, owner: true, visible: true, secret: true })).toBe(false);
  });
});

describe("scrollingDelays", () => {
  it("spaces the lines of one update", () => {
    expect(scrollingDelays(1000, 0, 3, 300)).toEqual({ delays: [0, 300, 600], nextFree: 1900 });
  });

  it("queues a second update's lines after the first one's on the same token", () => {
    const first = scrollingDelays(1000, 0, 1, 300);
    expect(first).toEqual({ delays: [0], nextFree: 1300 });
    expect(scrollingDelays(1005, first.nextFree, 1, 300)).toEqual({ delays: [295], nextFree: 1600 });
  });

  it("starts at once when the token's queue is free", () => {
    expect(scrollingDelays(5000, 1300, 2, 300)).toEqual({ delays: [0, 300], nextFree: 5600 });
  });
});

describe("partyDropCells", () => {
  it("starts at the drop cell and goes clockwise from the top", () => {
    expect(partyDropCells(5)).toEqual([
      { col: 0, row: 0 },
      { col: 0, row: -1 },
      { col: 1, row: 0 },
      { col: 0, row: 1 },
      { col: -1, row: 0 }
    ]);
  });

  it("fills the diagonals after the sides", () => {
    expect(partyDropCells(6).at(-1)).toEqual({ col: 1, row: -1 });
  });

  it("skips occupied cells", () => {
    expect(partyDropCells(2, [{ col: 0, row: 0 }])).toEqual([
      { col: 0, row: -1 },
      { col: 1, row: 0 }
    ]);
  });

  it("returns nothing for no tokens and stops at the radius", () => {
    expect(partyDropCells(0)).toEqual([]);
    expect(partyDropCells(20, [], 1)).toHaveLength(5);
  });
});
