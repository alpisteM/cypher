import { describe, expect, it } from "vitest";
import { arcReward, gmIntrusionXP, newArcCost, rerollTask, spendXP } from "../module/rules/xp.mjs";

describe("spendXP", () => {
  it("spends 1 XP by default", () => {
    expect(spendXP(3)).toEqual({ ok: true, xp: 2, reason: null });
  });

  it("refuses when there isn't enough XP", () => {
    expect(spendXP(0)).toEqual({ ok: false, xp: 0, reason: "notEnoughXP" });
    expect(spendXP(1, 2).ok).toBe(false);
  });
});

describe("gmIntrusionXP", () => {
  it("gives 2 XP, one of which is passed on", () => {
    expect(gmIntrusionXP()).toEqual({ award: 2, keep: 1, share: 1 });
  });

  it("lets the player keep both with nobody to share with", () => {
    expect(gmIntrusionXP({ hasRecipient: false })).toEqual({ award: 2, keep: 2, share: 0 });
  });

  it("gives nothing for a free intrusion on a 1", () => {
    expect(gmIntrusionXP({ free: true })).toEqual({ award: 0, keep: 0, share: 0 });
  });
});

describe("rerollTask", () => {
  it("keeps the best roll", () => {
    const result = rerollTask({ dice: [4, 12], target: 9 });
    expect(result.die).toBe(12);
    expect(result.index).toBe(1);
    expect(result.outcome.success).toBe(true);
  });

  it("keeps the best roll and leaves the outcome open with no announced difficulty", () => {
    const result = rerollTask({ dice: [4, 12], target: null });
    expect(result.die).toBe(12);
    expect(result.outcome.success).toBeNull();
  });

  it("gives the points back on a 20 with no announced difficulty", () => {
    expect(rerollTask({ dice: [4, 20], target: null, cost: 3 }).refund).toBe(true);
  });

  it("keeps the original when the reroll is worse", () => {
    const result = rerollTask({ dice: [8, 3], target: 9 });
    expect(result.die).toBe(8);
    expect(result.index).toBe(0);
    expect(result.outcome.success).toBe(false);
  });

  it("removes the intrusion of a 1 when a better roll is kept", () => {
    expect(rerollTask({ dice: [1, 5], target: 6 }).outcome.intrusion).toBe(false);
  });

  it("refunds the cost when the best roll becomes a 20", () => {
    expect(rerollTask({ dice: [7, 20], target: 9, cost: 3 }).refund).toBe(true);
    expect(rerollTask({ dice: [7, 20], target: 9, cost: 0 }).refund).toBe(false);
    expect(rerollTask({ dice: [20, 2], target: 9, cost: 3, refunded: true }).refund).toBe(false);
  });

  it("needs at least one die", () => {
    expect(() => rerollTask({ dice: [], target: 9 })).toThrow();
  });
});

describe("arcReward", () => {
  it("gives 1 XP per step, 4 or 2 at the climax and 1 at the resolution", () => {
    expect(["step", "climaxSuccess", "climaxFailure", "resolution"].map(arcReward)).toEqual([1, 4, 2, 1]);
  });
});

describe("newArcCost", () => {
  it("is free for the first arc and 1 XP afterwards", () => {
    expect(newArcCost({ first: true })).toBe(0);
    expect(newArcCost({ first: false })).toBe(1);
  });
});

describe("gmIntrusionXP group", () => {
  it("gives 1 XP to keep, nothing to share", () =>
    expect(gmIntrusionXP({ group: true })).toEqual({ award: 1, keep: 1, share: 0 }));
  it("free still wins", () =>
    expect(gmIntrusionXP({ group: true, free: true })).toEqual({ award: 0, keep: 0, share: 0 }));
});
