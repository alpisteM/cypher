import { describe, expect, it } from "vitest";
import { attackDifficulty, deadStatusChange, defaultHealth, defaultWound } from "../module/rules/npc.mjs";

describe("defaultWound", () => {
  it.each([
    [0, "minor"],
    [1, "minor"],
    [3, "minor"],
    [4, "moderate"],
    [7, "moderate"],
    [8, "major"],
    [10, "major"]
  ])("level %i → %s", (level, wound) => expect(defaultWound(level)).toBe(wound));
});

describe("attackDifficulty", () => {
  it("uses the attack's own level", () => expect(attackDifficulty({ level: 4 }, 2)).toBe(4));
  it("falls back to the NPC level on 0 or missing", () => {
    expect(attackDifficulty({ level: 0 }, 5)).toBe(5);
    expect(attackDifficulty({}, 5)).toBe(5);
  });
});

it("defaultHealth is level × 3", () => expect(defaultHealth(4)).toBe(12));

describe("deadStatusChange", () => {
  it("adds on reaching 0", () =>
    expect(deadStatusChange({ before: 3, after: 0, object: false })).toBe("add"));
  it("removes when back above 0", () =>
    expect(deadStatusChange({ before: 0, after: 2, object: false })).toBe("remove"));
  it("nothing when staying above or at 0", () => {
    expect(deadStatusChange({ before: 5, after: 2, object: false })).toBeNull();
    expect(deadStatusChange({ before: 0, after: 0, object: false })).toBeNull();
  });
  it("never for objects", () => expect(deadStatusChange({ before: 3, after: 0, object: true })).toBeNull());
});
