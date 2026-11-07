import { describe, expect, it } from "vitest";
import {
  canBuyAdvancement,
  freeAbilitiesAt,
  resourcePointsFor,
  tierComplete
} from "../module/rules/advancement.mjs";

const none = { capabilities: false, perfection: false, effort: false, skill: false, other: false };
const character = (changes = {}) => ({ xp: 8, tier: 1, effort: 1, advancements: { ...none }, ...changes });

describe("resourcePointsFor", () => {
  it("gives 1 point at tiers 1–2, 2 at tiers 3–4 and 3 from tier 5", () => {
    expect([1, 2, 3, 4, 5, 9].map(resourcePointsFor)).toEqual([1, 1, 2, 2, 3, 3]);
  });
});

describe("freeAbilitiesAt", () => {
  it("gives a focus ability at every new tier", () => {
    expect(freeAbilitiesAt(2).focus).toBe(1);
    expect(freeAbilitiesAt(7).focus).toBe(1);
  });

  it("gives a genre ability at tiers 3, 6, 9…", () => {
    expect([3, 4, 6, 9].map(t => freeAbilitiesAt(t).genre)).toEqual([1, 0, 1, 1]);
  });
});

describe("tierComplete", () => {
  it("needs four advancements", () => {
    expect(tierComplete({ ...none, capabilities: true, perfection: true, effort: true })).toBe(false);
    expect(tierComplete({ ...none, capabilities: true, perfection: true, effort: true, skill: true })).toBe(
      true
    );
  });

  it("counts Other as one of the four", () => {
    expect(tierComplete({ ...none, capabilities: true, perfection: true, effort: true, other: true })).toBe(
      true
    );
  });
});

describe("canBuyAdvancement", () => {
  it("costs 4 XP", () => {
    expect(canBuyAdvancement(character({ xp: 3 }), "capabilities")).toMatchObject({
      ok: false,
      reason: "notEnoughXP"
    });
    expect(canBuyAdvancement(character({ xp: 4 }), "capabilities")).toEqual({
      ok: true,
      reason: null,
      warnings: []
    });
  });

  it("allows each advancement once per tier", () => {
    const actor = character({ advancements: { ...none, perfection: true } });
    expect(canBuyAdvancement(actor, "perfection").reason).toBe("alreadyBought");
  });

  it("allows only one Other per tier", () => {
    const actor = character({ advancements: { ...none, other: true } });
    expect(canBuyAdvancement(actor, "other", { option: "recovery" }).reason).toBe("otherTaken");
  });

  it("refuses a fifth advancement until the character reaches the next tier", () => {
    const actor = character({
      advancements: { ...none, capabilities: true, effort: true, perfection: true, other: true }
    });
    expect(canBuyAdvancement(actor, "skill").reason).toBe("tierComplete");
  });

  it("refuses Extra Effort at Effort 6", () => {
    expect(canBuyAdvancement(character({ effort: 6 }), "effort").reason).toBe("maxEffort");
  });

  it("warns, without refusing, about tier-restricted skills", () => {
    const result = canBuyAdvancement(character(), "skill", { variant: "specialize" });
    expect(result).toEqual({ ok: true, reason: null, warnings: ["skillTier"] });
    expect(canBuyAdvancement(character({ tier: 2 }), "skill", { variant: "specialize" }).warnings).toEqual(
      []
    );
  });

  it("warns about combat skills below tier 2, and specializing in them below tier 4", () => {
    expect(canBuyAdvancement(character(), "skill", { variant: "train", combat: true }).warnings).toEqual([
      "skillTier"
    ]);
    const tier3 = character({ tier: 3 });
    expect(canBuyAdvancement(tier3, "skill", { variant: "specialize", combat: true }).warnings).toEqual([
      "skillTier"
    ]);
    expect(
      canBuyAdvancement(character({ tier: 4 }), "skill", { variant: "specialize", combat: true }).warnings
    ).toEqual([]);
  });

  it("warns about training an attack ability below tier 2", () => {
    expect(canBuyAdvancement(character(), "skill", { variant: "ability", attack: true }).warnings).toEqual([
      "skillTier"
    ]);
    expect(canBuyAdvancement(character(), "skill", { variant: "cancelInability" }).warnings).toEqual([]);
  });

  it("warns about a genre ability below tier 3", () => {
    expect(canBuyAdvancement(character({ tier: 2 }), "other", { option: "genre" }).warnings).toEqual([
      "genreTier"
    ]);
    expect(canBuyAdvancement(character({ tier: 3 }), "other", { option: "genre" }).warnings).toEqual([]);
  });
});

describe("freeAbilitiesAt for Real World characters", () => {
  it("gives no focus pick without a focus", () => {
    expect(freeAbilitiesAt(3, { hasFocus: false }).focus).toBe(0);
    expect(freeAbilitiesAt(3, { hasFocus: true }).focus).toBe(1);
  });

  it("gives a genre pick only at tiers 3 and 6", () => {
    expect([2, 3, 4, 6, 9, 12].map(t => freeAbilitiesAt(t, { realWorld: true }).genre)).toEqual([
      0, 1, 0, 1, 0, 0
    ]);
  });
});

describe("freeAbilitiesAt for a Real World character given a focus", () => {
  it("keeps the focus pick and the tier 6 genre skill", () => {
    expect(freeAbilitiesAt(6, { realWorld: true, hasFocus: true })).toEqual({ focus: 1, genre: 1 });
  });
});
