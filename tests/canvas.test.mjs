import { describe, expect, it } from "vitest";
import {
  defeatedChange,
  rememberDead,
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

  it("places three 110° segments", () => {
    expect(poolRingSegments(pools(10, 10, 10)).map(({ stat, start, end }) => [stat, start, end])).toEqual([
      ["might", -55, 55],
      ["speed", 65, 175],
      ["intellect", 185, 295]
    ]);
  });

  it("fills by value / max", () => {
    const [might, speed, intellect] = poolRingSegments(pools(5, 0, 10));
    expect(might.fillEnd).toBe(0);
    expect(speed.fillEnd).toBe(65);
    expect(intellect.fillEnd).toBe(295);
  });

  it("clamps above max and handles max 0", () => {
    const [might] = poolRingSegments(pools(15, 0, 0));
    expect(might.fillEnd).toBe(55);
    expect(poolRingSegments(pools(3, 3, 3, 0)).every(segment => segment.fillEnd === segment.start)).toBe(
      true
    );
    expect(poolRingSegments(pools(-2, 3, 3))[0].fillEnd).toBe(-55);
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
