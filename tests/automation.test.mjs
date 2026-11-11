import { describe, expect, it } from "vitest";
import { CYPHER } from "../module/config.mjs";
import {
  AUTOMATION_KEYS,
  allAutomation,
  automationFlags,
  defenseApplication,
  defenseDone,
  openDefenseChoices,
  pendingCost,
  rowSuccess
} from "../module/rules/automation.mjs";

describe("automation keys", () => {
  it("lists the eight groups in menu order", () => {
    expect(AUTOMATION_KEYS).toEqual([
      "spendCosts",
      "defenseResults",
      "recoveryResults",
      "characterOptions",
      "advanceTier",
      "ruleRows",
      "cypherUpkeep",
      "markDefeated"
    ]);
  });

  it("has a label and hint for every key in CYPHER.automation", () => {
    for (const key of AUTOMATION_KEYS) {
      expect(CYPHER.automation[key].label).toMatch(/^CYPHER\.Setting\.Automation\..+\.Name$/);
      expect(CYPHER.automation[key].hint).toMatch(/^CYPHER\.Setting\.Automation\..+\.Hint$/);
    }
  });
});

describe("automationFlags", () => {
  it("is all off for nothing stored", () => {
    const flags = automationFlags({});
    expect(Object.keys(flags)).toEqual(AUTOMATION_KEYS);
    expect(Object.values(flags).every(v => v === false)).toBe(true);
  });

  it("is on only for a stored true", () => {
    const flags = automationFlags({ spendCosts: true, ruleRows: "yes" });
    expect(flags.spendCosts).toBe(true);
    expect(flags.ruleRows).toBe(false);
  });
});

describe("allAutomation", () => {
  it("turns every group on or off", () => {
    expect(Object.values(allAutomation(true)).every(v => v === true)).toBe(true);
    expect(Object.values(allAutomation(false)).every(v => v === false)).toBe(true);
    expect(Object.keys(allAutomation(true))).toEqual(AUTOMATION_KEYS);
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
