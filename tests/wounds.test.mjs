import { describe, expect, it } from "vitest";
import {
  damagePool,
  desperateAction,
  healWounds,
  isDead,
  takeWounds,
  woundFromPoolDamage,
  woundHindrance
} from "../module/rules/wounds.mjs";

const track = (minor = 0, moderate = 0, major = 0, max = 3) => ({
  minor: { value: minor, max },
  moderate: { value: moderate, max },
  major: { value: major, max }
});

describe("woundFromPoolDamage", () => {
  it("converts 1–4 to minor, 5–8 to moderate and 9+ to major", () => {
    expect(woundFromPoolDamage(0)).toBeNull();
    expect(woundFromPoolDamage(1)).toBe("minor");
    expect(woundFromPoolDamage(4)).toBe("minor");
    expect(woundFromPoolDamage(5)).toBe("moderate");
    expect(woundFromPoolDamage(8)).toBe("moderate");
    expect(woundFromPoolDamage(9)).toBe("major");
    expect(woundFromPoolDamage(20)).toBe("major");
  });
});

describe("damagePool", () => {
  it("reduces the Pool without a wound while points remain", () => {
    expect(damagePool(6, 4)).toEqual({ value: 2, excess: 0, wound: null });
  });

  it("converts the excess past 0 into a wound", () => {
    expect(damagePool(3, 6)).toEqual({ value: 0, excess: 3, wound: "minor" });
    expect(damagePool(0, 9)).toEqual({ value: 0, excess: 9, wound: "major" });
  });
});

describe("takeWounds", () => {
  it("marks a box of the given severity", () => {
    expect(takeWounds(track(), "moderate")).toEqual(track(0, 1, 0));
  });

  it("rolls over to the next severity when full", () => {
    expect(takeWounds(track(3, 0, 0), "minor")).toEqual(track(3, 1, 0));
    expect(takeWounds(track(2, 3, 0), "minor", 2)).toEqual(track(3, 3, 1));
  });

  it("never goes past the last major box", () => {
    expect(takeWounds(track(3, 3, 2), "major", 5)).toEqual(track(3, 3, 3));
  });

  it("respects extra wound boxes", () => {
    expect(takeWounds(track(3, 0, 0, 4), "minor")).toEqual(track(4, 0, 0, 4));
  });

  it("does not modify the input", () => {
    const input = track();
    takeWounds(input, "minor");
    expect(input).toEqual(track());
  });
});

describe("healWounds", () => {
  it("removes wounds of one severity, never below 0", () => {
    expect(healWounds(track(2, 1, 0), "minor")).toEqual(track(1, 1, 0));
    expect(healWounds(track(0, 1, 0), "minor", 3)).toEqual(track(0, 1, 0));
  });
});

describe("woundHindrance", () => {
  it("does not hinder for minor wounds or a partial moderate track", () => {
    expect(woundHindrance(track(3, 2, 0))).toBe(0);
  });

  it("hinders one step when every moderate box is filled", () => {
    expect(woundHindrance(track(3, 3, 0))).toBe(1);
  });

  it("hinders one step per major wound", () => {
    expect(woundHindrance(track(0, 0, 2))).toBe(2);
    expect(woundHindrance(track(3, 3, 2))).toBe(3);
  });
});

describe("isDead", () => {
  it("is true on the last major wound", () => {
    expect(isDead(track(3, 3, 2))).toBe(false);
    expect(isDead(track(3, 3, 3))).toBe(true);
    expect(isDead(track(3, 3, 3, 4))).toBe(false);
  });
});

describe("desperateAction", () => {
  it("needs two moderate wounds or one major wound", () => {
    expect(desperateAction(track(0, 1, 0))).toBe(false);
    expect(desperateAction(track(0, 2, 0))).toBe(true);
    expect(desperateAction(track(0, 0, 1))).toBe(true);
    expect(desperateAction(track(3, 0, 0))).toBe(false);
    expect(desperateAction(track(0, -1, -1))).toBe(false);
  });

  it("clamps a value above its maximum", () => {
    const high = { moderate: { value: 5, max: 3 }, major: { value: 0, max: 3 } };
    expect(desperateAction(high)).toBe(true);
    const major = { moderate: { value: 1, max: 3 }, major: { value: 2, max: 1 } };
    expect(desperateAction(major)).toBe(true);
    const capped = { moderate: { value: 5, max: 1 }, major: { value: 0, max: 0 } };
    expect(desperateAction(capped)).toBe(false);
  });
});
