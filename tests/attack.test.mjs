import { describe, expect, it } from "vitest";
import {
  activeRules,
  applyRules,
  armorEffects,
  armorSpeedRule,
  cooperativeDefenseRules,
  defenseRules,
  ruleEffect,
  effortDamagePerLevel,
  freelyUsesArmor,
  freelyUsesWeapon,
  presetRules,
  skippedRules,
  weaponRules,
  woundRule
} from "../module/rules/attack.mjs";

const none = { weapons: [], typeFamilies: [] };
const row = (rules, key) => rules.find(r => r.key === key);

describe("freelyUsesWeapon", () => {
  it("always allows light weapons", () => {
    expect(freelyUsesWeapon({ weight: "light", families: [] }, none)).toBe(true);
  });
  it("needs the weight for heavier weapons", () => {
    expect(freelyUsesWeapon({ weight: "heavy", families: [] }, none)).toBe(false);
    expect(
      freelyUsesWeapon({ weight: "heavy", families: [] }, { weapons: ["heavy"], typeFamilies: [] })
    ).toBe(true);
  });
  it("accepts a weapon family", () => {
    expect(
      freelyUsesWeapon({ weight: "medium", families: ["axe"] }, { weapons: [], typeFamilies: ["axe"] })
    ).toBe(true);
  });
});

describe("freelyUsesArmor", () => {
  it("checks the weight", () => {
    expect(freelyUsesArmor("medium", ["medium"])).toBe(true);
    expect(freelyUsesArmor("medium", new Set(["light"]))).toBe(false);
  });
});

describe("weaponRules", () => {
  it("eases a light weapon and never hinders it", () => {
    const rules = weaponRules({ weight: "light", families: [], range: "immediate" }, none);
    expect(row(rules, "light")).toMatchObject({ ease: 1, checked: true });
    expect(row(rules, "notFreelyUsed")).toBeUndefined();
    expect(row(rules, "area").checked).toBe(false);
    expect(row(rules, "ignoreArmor").checked).toBe(false);
    expect(row(rules, "allyHelps")).toMatchObject({ assets: 1, checked: false });
  });
  it("hinders a heavy weapon that is not freely used", () => {
    const rules = weaponRules({ weight: "heavy", families: [], range: "immediate" }, none);
    expect(row(rules, "heavy").checked).toBe(true);
    expect(row(rules, "notFreelyUsed")).toMatchObject({ hinder: 1, checked: true });
  });
});

describe("armorEffects", () => {
  const armor = { weight: "medium", steps: 2 };
  it("gives the steps, with no Speed penalty when freely used", () => {
    expect(armorEffects(armor, ["medium"])).toEqual({ steps: 2, speed: 0 });
  });
  it("adds the Speed penalty when not freely used", () => {
    expect(armorEffects(armor, [])).toEqual({ steps: 2, speed: 2 });
  });
  it("is null with no armor", () => {
    expect(armorEffects(undefined, [])).toBeNull();
  });
});

describe("armorSpeedRule", () => {
  const armor = { weight: "medium", steps: 2 };
  it("hinders Speed tasks by the armor's steps", () => {
    expect(armorSpeedRule(armor, [], {})).toMatchObject({ hinder: 2, stats: ["speed"], checked: true });
  });
  it("is null for dodge, freely used armor or no armor", () => {
    expect(armorSpeedRule(armor, [], { defense: "dodge" })).toBeNull();
    expect(armorSpeedRule(armor, ["medium"], {})).toBeNull();
    expect(armorSpeedRule(null, [], {})).toBeNull();
  });
});

describe("defenseRules", () => {
  const armor = { weight: "medium", steps: 2 };
  it("eases a block by the armor's steps, on Might, naming the armor", () => {
    expect(defenseRules("block", { armor, armorName: "Mail" })).toEqual([
      expect.objectContaining({
        key: "armorBlock",
        ease: 2,
        hinder: 0,
        stats: ["might"],
        checked: true,
        source: "Mail",
        data: { name: "Mail", steps: 2 }
      })
    ]);
  });
  it("hinders a dodge by the armor's steps, on Speed", () => {
    expect(defenseRules("dodge", { armor, armorName: "Mail" })).toEqual([
      expect.objectContaining({ key: "armorDodge", ease: 0, hinder: 2, stats: ["speed"], checked: true })
    ]);
  });
  it("hinders a dodge against an area attack by one more step, also with no armor", () => {
    expect(defenseRules("dodge", { area: true })).toEqual([
      expect.objectContaining({ key: "areaDodge", hinder: 1, stats: ["speed"], checked: true })
    ]);
    expect(defenseRules("dodge", { armor, armorName: "Mail", area: true }).map(r => r.hinder)).toEqual([
      2, 1
    ]);
  });
  it("has no row for a block against an area attack, or with no armor", () => {
    expect(defenseRules("block", { area: true })).toEqual([]);
    expect(defenseRules("dodge")).toEqual([]);
  });
  it("sums to the book's steps on the defense's stat, and drops out on another (INT-18)", () => {
    const rules = defenseRules("dodge", {
      armor: { weight: "heavy", steps: 3 },
      armorName: "Plate",
      area: true
    });
    expect(applyRules(rules, "speed").hinder).toBe(4);
    expect(applyRules(rules, "might").hinder).toBe(0);
  });
});

describe("cooperativeDefenseRules", () => {
  it("offers guarding, eased by 1, unchecked, on the defense's stat", () => {
    expect(row(cooperativeDefenseRules("intellect"), "guarding")).toMatchObject({
      ease: 1,
      hinder: 0,
      assets: 0,
      checked: false,
      stats: ["intellect"]
    });
  });
  it("offers a drawn attack, hindered by 2, unchecked, on the defense's stat", () => {
    expect(row(cooperativeDefenseRules("speed"), "drawnAttack")).toMatchObject({
      ease: 0,
      hinder: 2,
      checked: false,
      stats: ["speed"]
    });
  });
});

describe("ruleEffect", () => {
  it("tells easing rows from hindering rows, whatever their stat", () => {
    expect(ruleEffect({ ease: 1, stats: ["might"] })).toBe("eases");
    expect(ruleEffect({ assets: 1 })).toBe("eases");
    expect(ruleEffect({ hinder: 2, stats: ["speed"] })).toBe("hinders");
  });
  it("is null for a row with no steps", () => {
    expect(ruleEffect({ ease: 0, hinder: 0, assets: 0 })).toBeNull();
  });
});

describe("activeRules", () => {
  it("keeps the checked rows that apply to the stat", () => {
    const anyStat = { key: "a", checked: true, stats: null };
    const speedOnly = { key: "b", checked: true, stats: ["speed"] };
    const unchecked = { key: "c", checked: false, stats: null };
    expect(activeRules([anyStat, speedOnly, unchecked], "might")).toEqual([anyStat]);
    expect(activeRules([anyStat, speedOnly, unchecked], "speed")).toEqual([anyStat, speedOnly]);
  });
});

describe("applyRules", () => {
  const armorRow = armorSpeedRule({ weight: "medium", steps: 2 }, [], {});
  it("applies a stat-bound row only to that stat", () => {
    expect(applyRules([armorRow], "might").hinder).toBe(0);
    expect(applyRules([armorRow], "speed").hinder).toBe(2);
  });
  it("keeps a stat-free easing row when the stat changes and drops the Speed armor row", () => {
    const light = weaponRules({ weight: "light", families: [], range: "immediate" }, none);
    const rules = [...light, armorRow];
    expect(applyRules(rules, "speed")).toMatchObject({ ease: 1, hinder: 2 });
    expect(applyRules(rules, "might")).toMatchObject({ ease: 1, hinder: 0 });
  });
  it("sums checked rows and reports flags", () => {
    const rules = weaponRules({ weight: "light", families: [], range: "immediate" }, none).map(r =>
      r.key === "area" ? { ...r, checked: true } : r
    );
    expect(applyRules(rules, "might")).toEqual({
      ease: 1,
      hinder: 0,
      assets: 0,
      xp: 0,
      area: true,
      ignoreArmor: false
    });
  });
  it("offers a lucky shot unchecked: 1 XP, hindered 4", () => {
    const rules = weaponRules({ weight: "medium", families: [] }, { weapons: ["medium"] });
    expect(row(rules, "luckyShot")).toMatchObject({ checked: false, hinder: 4, xp: 1 });
    expect(applyRules(rules, "might")).toMatchObject({ hinder: 0, xp: 0 });
    const checked = rules.map(r => (r.key === "luckyShot" ? { ...r, checked: true } : r));
    expect(applyRules(checked, "speed")).toMatchObject({ hinder: 4, xp: 1 });
  });
});

describe("effortDamagePerLevel", () => {
  it("is lower for area attacks", () => {
    expect(effortDamagePerLevel(true)).toBe(2);
    expect(effortDamagePerLevel(false)).toBe(3);
  });
});

describe("weapon exception", () => {
  it("drops the not-freely-used row of a cancelled heavy weapon and gives no easing", () => {
    const weapon = { weight: "heavy", families: [], inabilityCancelled: true };
    expect(freelyUsesWeapon(weapon, {})).toBe(true);
    const rules = weaponRules(weapon, {});
    expect(rules.some(rule => rule.key === "notFreelyUsed")).toBe(false);
    expect(rules.some(rule => rule.ease > 0)).toBe(false);
  });
});

describe("weapon exception on a medium weapon", () => {
  it("drops the not-freely-used row only when cancelled", () => {
    const medium = { weight: "medium", families: [] };
    expect(weaponRules(medium, {}).some(rule => rule.key === "notFreelyUsed")).toBe(true);
    expect(
      weaponRules({ ...medium, inabilityCancelled: true }, {}).some(rule => rule.key === "notFreelyUsed")
    ).toBe(false);
  });
});

describe("woundRule", () => {
  it("is no row without wounds", () => {
    expect(woundRule(0)).toBeNull();
  });

  it("hinders by the wound steps, checked, on any stat", () => {
    expect(woundRule(2)).toMatchObject({ key: "wounds", hinder: 2, checked: true, stats: null });
    expect(woundRule(2).data).toEqual({ steps: 2 });
  });
});

describe("presetRules", () => {
  const light = () => weaponRules({ weight: "light" }, none)[0];

  it("unchecks every row when the group is off, without changing the input", () => {
    const rules = [light()];
    const preset = presetRules(rules, false);
    expect(preset[0].checked).toBe(false);
    expect(rules[0].checked).toBe(true);
  });

  it("keeps the rows as detected when the group is on", () => {
    expect(presetRules([light()], true)[0].checked).toBe(true);
  });

  it("marks the rows the system detected", () => {
    const preset = presetRules([light(), row(weaponRules({ weight: "light" }, none), "area")], false);
    expect(preset.map(rule => rule.suggested)).toEqual([true, false]);
  });
});

describe("skippedRules", () => {
  it("lists detected rows left unchecked that fit the stat", () => {
    const rules = presetRules(
      [weaponRules({ weight: "light" }, none)[0], woundRule(1), ...defenseRules("dodge", { area: true })],
      false
    );
    expect(skippedRules(rules, "might").map(rule => rule.key)).toEqual(["light", "wounds"]);
    expect(skippedRules(rules, "speed").map(rule => rule.key)).toEqual(["light", "wounds", "areaDodge"]);
  });

  it("leaves out checked rows and rows the player never had checked", () => {
    const rules = presetRules([woundRule(1), row(weaponRules({ weight: "light" }, none), "area")], true);
    expect(skippedRules(rules, "might")).toEqual([]);
  });
});
