import { describe, expect, it } from "vitest";
import { CYPHER } from "../module/config.mjs";
import {
  canPay,
  AUTOMATION_KEYS,
  AUTOMATION_SECTIONS,
  applyButtonsShown,
  autoDamage,
  automationFlags,
  automationLevel,
  damageRaised,
  defenseApplication,
  defenseDone,
  hitLanded,
  openDefenseChoices,
  healthWithoutHit,
  levelPreset,
  manualDamageAmount,
  openUndo,
  pendingCost,
  promptUserId,
  refundAmount,
  rowSuccess,
  spendPlan
} from "../module/rules/automation.mjs";

const KEYS = [
  "spendCosts",
  "characterOptions",
  "advanceTier",
  "useCyphers",
  "endEffects",
  "applyEffects",
  "recoveryResults",
  "defenseResults",
  "treatmentResults",
  "ruleRows",
  "depletion",
  "markDefeated",
  "damageOnHit",
  "promptDefense",
  "openRollRequests",
  "effectsOnTargets",
  "followUps"
];

describe("automation keys", () => {
  it("lists the seventeen groups in menu order", () => {
    expect(AUTOMATION_KEYS).toEqual(KEYS);
  });

  it("has a label and hint for every key in CYPHER.automation", () => {
    for (const key of AUTOMATION_KEYS) {
      expect(CYPHER.automation[key].label).toMatch(/^CYPHER\.Setting\.Automation\..+\.Name$/);
      expect(CYPHER.automation[key].hint).toMatch(/^CYPHER\.Setting\.Automation\..+\.Hint$/);
    }
  });

  it("puts every key in exactly one menu section", () => {
    const listed = Object.values(AUTOMATION_SECTIONS).flat();
    expect([...listed].sort()).toEqual([...KEYS].sort());
    expect(new Set(listed).size).toBe(listed.length);
  });
});

describe("automation presets", () => {
  it("turns on only your own actions for Assisted", () => {
    const on = Object.entries(levelPreset("assisted"))
      .filter(([, v]) => v)
      .map(([k]) => k);
    expect(on).toEqual([
      "spendCosts",
      "characterOptions",
      "advanceTier",
      "useCyphers",
      "endEffects",
      "applyEffects"
    ]);
  });

  it("leaves the recovery's rolled points on the card's button for Assisted (a die result)", () => {
    expect(levelPreset("assisted").recoveryResults).toBe(false);
  });

  it("turns every group off for Manual", () => {
    expect(Object.values(levelPreset("manual")).every(v => v === false)).toBe(true);
    expect(automationLevel(levelPreset("manual"))).toBe("manual");
  });

  it("turns every group on for Automated", () => {
    expect(Object.values(levelPreset("automated")).every(v => v === true)).toBe(true);
    expect(Object.keys(levelPreset("automated"))).toEqual(KEYS);
  });
});

describe("automationFlags", () => {
  it("is the Assisted preset for nothing stored", () => {
    expect(automationFlags({})).toEqual(levelPreset("assisted"));
  });

  it("keeps stored values, ignores the old cypherUpkeep and defaults the new keys", () => {
    const flags = automationFlags({ cypherUpkeep: true, spendCosts: false, ruleRows: "yes" });
    expect(flags.spendCosts).toBe(false);
    expect(flags.useCyphers).toBe(true);
    expect(flags.depletion).toBe(false);
    expect(flags.ruleRows).toBe(false);
    expect(flags).not.toHaveProperty("cypherUpkeep");
  });
});

describe("automationLevel", () => {
  it("names each preset", () => {
    expect(automationLevel(levelPreset("assisted"))).toBe("assisted");
    expect(automationLevel(levelPreset("automated"))).toBe("automated");
  });

  it("is custom when the groups match neither preset", () => {
    expect(automationLevel({ ...levelPreset("assisted"), ruleRows: true })).toBe("custom");
    expect(automationLevel({ ...levelPreset("automated"), spendCosts: false })).toBe("custom");
  });
});

describe("pendingCost", () => {
  it("spends the cost while pending", () => {
    expect(pendingCost({ cost: 3, pending: true, free: false })).toBe(3);
  });

  it("spends nothing on a free outcome (a 20)", () => {
    expect(pendingCost({ cost: 3, pending: true, free: true })).toBe(0);
  });

  it("spends nothing once spent", () => {
    expect(pendingCost({ cost: 3, pending: false, free: false })).toBe(0);
  });
});

describe("spendPlan", () => {
  it("subtracts a cost the Pool can pay", () => {
    expect(spendPlan({ cost: 3, value: 5, spend: true })).toEqual({
      subtract: true,
      refuse: false,
      warn: null,
      pending: false
    });
  });

  it("refuses a cost the Pool can't pay", () => {
    expect(spendPlan({ cost: 3, value: 2, spend: true })).toMatchObject({
      subtract: false,
      refuse: true,
      warn: "notEnoughPoints"
    });
  });

  it("rolls anyway with Spend from Pool unchecked, with a warning and the cost left pending", () => {
    expect(spendPlan({ cost: 3, value: 2, spend: false })).toEqual({
      subtract: false,
      refuse: false,
      warn: "notEnoughPoints",
      pending: true
    });
  });

  it("leaves a payable cost pending with no warning when unchecked", () => {
    expect(spendPlan({ cost: 3, value: 5, spend: false })).toMatchObject({ warn: null, pending: true });
  });

  it("has nothing to do for no cost", () => {
    // A roll with no Effort, or only free levels (INT-39): nothing comes from the Pool.
    expect(spendPlan({ cost: 0, base: 0, value: 0, spend: true })).toEqual({
      subtract: false,
      refuse: false,
      warn: null,
      pending: false
    });
  });

  it("refuses Effort from a Pool at 0 even when Edge covers its cost (p. 290)", () => {
    // Edge 3 against one level of Effort.
    expect(spendPlan({ cost: 0, base: 3, value: 0, spend: true })).toEqual({
      subtract: false,
      refuse: true,
      warn: "emptyPool",
      pending: false
    });
    expect(spendPlan({ cost: 2, base: 5, value: 0, spend: true })).toMatchObject({
      refuse: true,
      warn: "emptyPool"
    });
  });

  it("lets Edge cover the cost while the Pool has a point", () => {
    expect(spendPlan({ cost: 0, base: 3, value: 1, spend: true })).toMatchObject({
      refuse: false,
      warn: null
    });
  });

  it("only warns about a Pool at 0 with Spend from Pool unchecked", () => {
    expect(spendPlan({ cost: 0, base: 3, value: 0, spend: false })).toEqual({
      subtract: false,
      refuse: false,
      warn: "emptyPool",
      pending: false
    });
  });
});

describe("refundAmount", () => {
  it("gives back a cost spent at the roll", () => {
    expect(refundAmount({ cost: 3, pending: false, free: false })).toBe(3);
  });

  it("gives back nothing a second time, after a 20, or for a cost never spent", () => {
    expect(refundAmount({ cost: 3, pending: false, free: false, costRefunded: true })).toBe(0);
    expect(refundAmount({ cost: 3, pending: false, free: true })).toBe(0);
    expect(refundAmount({ cost: 3, pending: false, free: false, refunded: true })).toBe(0);
    expect(refundAmount({ cost: 3, pending: true, free: false })).toBe(0);
    expect(refundAmount({ cost: 0, pending: false, free: false })).toBe(0);
  });
});

describe("defenseApplication", () => {
  it("lowers each of several wounds on a block, with no shield", () => {
    expect(
      defenseApplication({ defense: "block", wound: "major", count: 2, success: true, shieldUsable: true })
    ).toMatchObject({ wound: "moderate", wounds: ["moderate", "moderate"], shield: false });
  });

  it("lands ignore-Armor Pool damage through a dodge", () => {
    expect(
      defenseApplication({
        defense: "dodge",
        wound: "minor",
        success: true,
        ignoreArmor: true,
        poolDamage: { stat: "might", amount: 2 }
      }).poolDamage
    ).toBeTruthy();
  });

  it("offers the shield on a block that lets a reduced wound through", () => {
    expect(
      defenseApplication({ defense: "block", wound: "moderate", success: true, shieldUsable: true })
    ).toMatchObject({ wound: "minor", shield: true, poolDamage: null });
  });

  it("offers no shield when none is usable", () => {
    expect(
      defenseApplication({ defense: "block", wound: "moderate", success: true, shieldUsable: false })
    ).toMatchObject({ wound: "minor", shield: false });
  });

  it("takes the full wound on a failed block, with no shield", () => {
    expect(
      defenseApplication({ defense: "block", wound: "moderate", success: false, shieldUsable: true })
    ).toMatchObject({ wound: "moderate", shield: false });
  });

  it("offers no shield when a block leaves no wound", () => {
    expect(
      defenseApplication({ defense: "block", wound: "minor", success: true, shieldUsable: true })
    ).toMatchObject({ wound: null, shield: false });
  });

  it("treats a shield defense as a block", () => {
    expect(
      defenseApplication({ defense: "shield", wound: "major", success: true, shieldUsable: true })
    ).toMatchObject({ wound: "moderate", shield: true });
  });

  it("avoids a dodged attack entirely, Pool damage included", () => {
    expect(
      defenseApplication({
        defense: "dodge",
        wound: "major",
        success: true,
        poolDamage: { stat: "might", amount: 2 },
        shieldUsable: false
      })
    ).toMatchObject({ wound: null, shield: false, poolDamage: null, outcome: "avoided" });
  });

  it("keeps Pool damage on a reduced wound (INT-20)", () => {
    expect(
      defenseApplication({
        defense: "block",
        wound: "moderate",
        success: true,
        poolDamage: { stat: "might", amount: 2 },
        shieldUsable: false
      })
    ).toMatchObject({ wound: "minor", poolDamage: { stat: "might", amount: 2 }, outcome: "reduced" });
  });

  it("takes everything on a failed stat defense", () => {
    expect(
      defenseApplication({
        defense: "stat",
        wound: "moderate",
        success: false,
        poolDamage: { stat: "intellect", amount: 3 },
        shieldUsable: false
      })
    ).toMatchObject({ wound: "moderate", shield: false, poolDamage: { stat: "intellect", amount: 3 } });
  });

  it("avoids everything on a successful stat defense", () => {
    expect(
      defenseApplication({
        defense: "stat",
        wound: "moderate",
        success: true,
        poolDamage: { stat: "intellect", amount: 3 }
      })
    ).toMatchObject({ wound: null, poolDamage: null, outcome: "avoided" });
  });

  it("takes everything with no defense, even on a 'success'", () => {
    expect(
      defenseApplication({
        defense: "none",
        wound: "minor",
        success: true,
        poolDamage: { stat: "speed", amount: 1 }
      })
    ).toMatchObject({ wound: "minor", shield: false, poolDamage: { stat: "speed", amount: 1 } });
  });

  it("handles a Pool-only attack", () => {
    const poolDamage = { stat: "might", amount: 4 };
    expect(defenseApplication({ defense: "dodge", wound: null, success: false, poolDamage })).toMatchObject({
      wound: null,
      poolDamage
    });
    expect(defenseApplication({ defense: "dodge", wound: null, success: true, poolDamage })).toMatchObject({
      poolDamage: null
    });
  });

  it("ignores zero Pool damage", () => {
    expect(
      defenseApplication({
        defense: "none",
        wound: "minor",
        success: false,
        poolDamage: { stat: "might", amount: 0 }
      }).poolDamage
    ).toBeNull();
  });
});

describe("openDefenseChoices", () => {
  const blocked = { wound: "minor", shield: true, poolDamage: { stat: "might", amount: 2 } };

  it("offers the wound and the shield, and holds the Pool damage while the shield could avoid it", () => {
    expect(openDefenseChoices(blocked, {})).toEqual(["wound", "shield"]);
  });

  it("offers the Pool damage once the wound was taken", () => {
    expect(openDefenseChoices(blocked, { wound: true })).toEqual(["pool"]);
  });

  it("offers wound and Pool damage together with no shield", () => {
    expect(openDefenseChoices({ ...blocked, shield: false }, {})).toEqual(["wound", "pool"]);
  });

  it("offers nothing once everything is done", () => {
    expect(openDefenseChoices(blocked, { wound: true, pool: true })).toEqual([]);
  });

  it("offers nothing for an avoided attack", () => {
    expect(openDefenseChoices({ wound: null, shield: false, poolDamage: null }, {})).toEqual([]);
  });
});

describe("defenseDone", () => {
  it("spends the wound choice on Take wound", () => {
    expect(defenseDone({}, "wound")).toMatchObject({ wound: true, pool: false });
  });

  it("spends both on the shield, which avoids the attack entirely", () => {
    expect(defenseDone({}, "shield")).toMatchObject({ wound: true, pool: true });
  });

  it("keeps what was done before", () => {
    expect(defenseDone({ wound: true }, "pool")).toMatchObject({ wound: true, pool: true });
  });

  it("remembers that the Pool damage was taken, not avoided by the shield", () => {
    expect(defenseDone({}, "pool").poolTaken).toBe(true);
    expect(defenseDone({}, "shield").poolTaken).toBeFalsy();
    expect(defenseDone({ poolTaken: true }, "wound").poolTaken).toBe(true);
  });
});

describe("rowSuccess", () => {
  it("takes the defense card's current success", () => {
    expect(rowSuccess({ found: true, success: true, stored: false })).toBe(true);
  });

  it("is null while the defense card awaits the GM's verdict", () => {
    expect(rowSuccess({ found: true, success: null, stored: true })).toBeNull();
  });

  it("falls back to the stored success with no card (not defending, or a deleted card)", () => {
    expect(rowSuccess({ found: false, success: undefined, stored: true })).toBe(true);
    expect(rowSuccess({ found: false, stored: undefined })).toBe(false);
  });
});

describe("healthWithoutHit", () => {
  const hit = { before: 10, after: 6 };

  it("gives the hit back", () => {
    expect(healthWithoutHit({ value: 6, max: 10 }, hit)).toBe(10);
  });

  it("keeps damage and healing since", () => {
    expect(healthWithoutHit({ value: 3, max: 10 }, hit)).toBe(7);
    expect(healthWithoutHit({ value: 9, max: 10 }, hit)).toBe(10);
  });

  it("never lowers health, and goes past the maximum only if the hit started there", () => {
    expect(healthWithoutHit({ value: 12, max: 10 }, hit)).toBe(12);
    expect(healthWithoutHit({ value: 8, max: 10 }, { before: 12, after: 8 })).toBe(12);
  });
});

describe("openUndo", () => {
  const entries = [
    { id: "a", undone: false },
    { id: "b", undone: true }
  ];

  it("finds an entry not undone yet", () => {
    expect(openUndo(entries, "a")).toEqual(entries[0]);
  });

  it("is null for an undone or unknown entry", () => {
    expect(openUndo(entries, "b")).toBeNull();
    expect(openUndo(entries, "c")).toBeNull();
    expect(openUndo(undefined, "a")).toBeNull();
  });
});

describe("hitLanded", () => {
  it("is true for a wound or Pool damage taken", () => {
    expect(hitLanded({ wounds: { minor: 1, moderate: 0, major: 0 }, pool: 0 })).toBe(true);
    expect(hitLanded({ wounds: { minor: 0, moderate: 0, major: 0 }, pool: 2 })).toBe(true);
  });

  it("is false for nothing taken, or no hit", () => {
    expect(hitLanded({ wounds: { minor: 0, moderate: 0, major: 0 }, pool: 0 })).toBe(false);
    expect(hitLanded(null)).toBe(false);
  });
});

describe("autoDamage", () => {
  const targets = [
    { uuid: "npc", type: "npc" },
    { uuid: "pc", type: "character" },
    { uuid: "car", type: "vehicle" }
  ];
  const base = { enabled: true, success: true, choice: false, applied: false, targets };

  it("applies to NPCs on a known success, never to characters or vehicles", () => {
    expect(autoDamage(base)).toEqual(["npc"]);
  });

  it("waits while the success isn't known", () => {
    expect(autoDamage({ ...base, success: null })).toEqual([]);
  });

  it("applies nothing on a failure", () => {
    expect(autoDamage({ ...base, success: false })).toEqual([]);
  });

  it("leaves a 19 or 20 with an effect choice to the button", () => {
    expect(autoDamage({ ...base, choice: true })).toEqual([]);
  });

  it("applies once: nothing after a reroll of a card already applied", () => {
    expect(autoDamage({ ...base, applied: true })).toEqual([]);
  });

  it("does nothing with the setting off", () => {
    expect(autoDamage({ ...base, enabled: false })).toEqual([]);
  });

  it("does nothing for a vehicle alone", () => {
    expect(autoDamage({ ...base, targets: [{ uuid: "car", type: "vehicle" }] })).toEqual([]);
  });
});

describe("applyButtonsShown", () => {
  it("shows them until the damage was applied on its own", () => {
    expect(applyButtonsShown({ applied: false, choice: false, targets: [{ type: "npc" }] })).toBe(true);
  });

  it("hides them once applied to every target", () => {
    expect(applyButtonsShown({ applied: true, choice: false, targets: [{ type: "npc" }] })).toBe(false);
  });

  it("keeps them for a character or vehicle target, or a new effect choice", () => {
    const npc = { type: "npc" };
    expect(applyButtonsShown({ applied: true, choice: false, targets: [npc, { type: "character" }] })).toBe(
      true
    );
    expect(applyButtonsShown({ applied: true, choice: false, targets: [{ type: "vehicle" }] })).toBe(true);
    expect(applyButtonsShown({ applied: true, choice: true, targets: [npc] })).toBe(true);
  });

  it("keeps them for an NPC the automatic write didn't reach", () => {
    const targets = [
      { uuid: "a", type: "npc" },
      { uuid: "b", type: "npc" }
    ];
    expect(applyButtonsShown({ applied: true, choice: false, targets, appliedTo: ["a"] })).toBe(true);
    expect(applyButtonsShown({ applied: true, choice: false, targets, appliedTo: ["a", "b"] })).toBe(false);
  });

  it("keeps them when a reroll raised the damage", () => {
    expect(applyButtonsShown({ applied: true, choice: false, targets: [{ type: "npc" }], raised: 2 })).toBe(
      true
    );
  });
});

describe("manualDamageAmount", () => {
  it("deals the full damage to a target not hit on its own", () => {
    expect(manualDamageAmount({ amount: 4, uuid: "pc", appliedTo: ["npc"], appliedAmount: 4 })).toBe(4);
  });

  it("never hits an auto-hit target twice for the same damage", () => {
    expect(manualDamageAmount({ amount: 4, uuid: "npc", appliedTo: ["npc"], appliedAmount: 4 })).toBe(0);
  });

  it("deals only what a reroll or the effect choice added", () => {
    expect(manualDamageAmount({ amount: 7, uuid: "npc", appliedTo: ["npc"], appliedAmount: 4 })).toBe(3);
    expect(manualDamageAmount({ amount: 3, uuid: "npc", appliedTo: ["npc"], appliedAmount: 4 })).toBe(0);
  });

  it("leaves an auto-hit target out on a card with no applied amount", () => {
    expect(manualDamageAmount({ amount: 7, uuid: "npc", appliedTo: ["npc"] })).toBe(0);
  });
});

describe("promptUserId", () => {
  const user = (id, { active = true, isGM = false, characterId = null } = {}) => ({
    id,
    active,
    isGM,
    characterId
  });

  it("picks the active player whose assigned character it is", () => {
    const users = [user("a"), user("b", { characterId: "pc" })];
    expect(promptUserId({ actorId: "pc", owners: ["a", "b"], users })).toBe("b");
  });

  it("falls back to another active owner when the assigned player is away", () => {
    const users = [user("b", { characterId: "pc", active: false }), user("c")];
    expect(promptUserId({ actorId: "pc", owners: ["b", "c"], users })).toBe("c");
  });

  it("picks the lower id of two owners", () => {
    const users = [user("z"), user("m")];
    expect(promptUserId({ actorId: "pc", owners: ["z", "m"], users })).toBe("m");
  });

  it("is null when only the GM owns it", () => {
    const users = [user("gm", { isGM: true })];
    expect(promptUserId({ actorId: "pc", owners: ["gm"], users })).toBeNull();
  });

  it("skips a GM even when the character is assigned to them", () => {
    const users = [user("gm", { isGM: true, characterId: "pc" }), user("p")];
    expect(promptUserId({ actorId: "pc", owners: ["gm", "p"], users })).toBe("p");
  });
});

describe("damageRaised", () => {
  const task = { damageApplied: true, damageAppliedAmount: 4 };
  it("is what a reroll added after the damage was applied on its own", () => {
    expect(damageRaised({ task, damage: 6 })).toBe(2);
  });
  it("is 0 when the damage didn't grow, nothing was applied, or the card has no amount", () => {
    expect(damageRaised({ task, damage: 4 })).toBe(0);
    expect(damageRaised({ task, damage: null })).toBe(0);
    expect(damageRaised({ task: { damageAppliedAmount: 4 }, damage: 6 })).toBe(0);
    expect(damageRaised({ task: { damageApplied: true }, damage: 6 })).toBe(0);
  });
});

describe("canPay", () => {
  const pools = {
    might: { value: 1, edge: 0 },
    speed: { value: 0, edge: 3 },
    intellect: { value: 2, edge: 1 }
  };

  it("compares the cost after Edge with the Pool", () => {
    expect(canPay({ value: 3, pools: ["intellect"] }, pools)).toBe(true);
    expect(canPay({ value: 4, pools: ["intellect"] }, pools)).toBe(false);
  });

  it("needs only one of the Pools that pay the cost", () => {
    expect(canPay({ value: 2, pools: ["might", "intellect"] }, pools)).toBe(true);
    expect(canPay({ value: 2, pools: ["might", "speed"] }, pools)).toBe(false);
  });

  it("gets nothing from a Pool at 0, even when Edge covers the cost (p. 290)", () => {
    expect(canPay({ value: 1, pools: ["speed"] }, pools)).toBe(false);
  });

  it("adds a weakness to the cost (INT-32)", () => {
    expect(canPay({ value: 2, pools: ["might"] }, { might: { value: 2, edge: -1 } })).toBe(false);
  });

  it("pays when Edge covers the cost and the Pool has any points", () => {
    expect(canPay({ value: 3, pools: ["might"] }, { might: { value: 1, edge: 3 } })).toBe(true);
  });

  it("charges Might when no Pool is set, as the roll does", () => {
    expect(canPay({ value: 1, pools: [] }, pools)).toBe(true);
    expect(canPay({ value: 2, pools: [] }, pools)).toBe(false);
  });

  it("always pays for an ability with no cost", () => {
    expect(canPay({ value: 0, pools: [] }, pools)).toBe(true);
  });
});
