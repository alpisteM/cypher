import { describe, expect, it } from "vitest";
import {
  cleanWeakness,
  creationWarnings,
  weaknessEdgeDelta,
  defaultWeaponRoute,
  extraPointsLeft,
  focusPicksNeeded,
  poolChoiceBonuses,
  lowerSkillLevel,
  poolTotals,
  withoutSlotChoices,
  raiseSkillLevel,
  replaceExtraPoints,
  typeWeaponGrants,
  woundBonusDelta,
  skillsToRestore,
  replaceBackground
} from "../module/rules/creation.mjs";

/** A complete, legal plan: Fast Warrior who Bears a Halo of Fire. */
const legal = () => ({
  descriptors: ["Fast"],
  secondDescriptor: false,
  type: "Warrior",
  focus: "Bears a Halo of Fire",
  extra: { might: 3, speed: 3, intellect: 0 },
  coreSkills: ["Athletics", "Perception"],
  thirdSkill: "",
  inability: "",
  grantedSkills: ["Running"],
  focusPicks: ["a", "b"],
  equipmentRoute: "bundle",
  equipment: []
});

describe("poolTotals", () => {
  it("adds the type and descriptor bonuses and the extra points to 8/8/8", () => {
    const totals = poolTotals({
      bonuses: [
        { might: 3, speed: 1, intellect: 0 },
        { might: 0, speed: 2, intellect: 0 }
      ],
      extra: { might: 3, speed: 3 }
    });
    expect(totals).toEqual({ might: 14, speed: 14, intellect: 8 });
  });
});

describe("extraPointsLeft", () => {
  it("counts down from 6", () => {
    expect(extraPointsLeft({ might: 3, speed: 3, intellect: 0 })).toBe(0);
    expect(extraPointsLeft({ might: 2 })).toBe(4);
    expect(extraPointsLeft({ might: 8 })).toBe(-2);
  });
});

describe("replaceExtraPoints", () => {
  it("adds the points on a first run", () => {
    expect(replaceExtraPoints({ max: 8, value: 8 }, 0, 3)).toEqual({ max: 11, value: 11 });
  });
  it("swaps the points of an earlier run instead of adding to them", () => {
    expect(replaceExtraPoints({ max: 11, value: 11 }, 3, 0)).toEqual({ max: 8, value: 8 });
    expect(replaceExtraPoints({ max: 11, value: 9 }, 3, 6)).toEqual({ max: 14, value: 12 });
  });
  it("treats missing points as 0 and never goes below 0", () => {
    expect(replaceExtraPoints({ max: 8, value: 8 })).toEqual({ max: 8, value: 8 });
    expect(replaceExtraPoints({ max: 11, value: 1 }, 3, 0)).toEqual({ max: 8, value: 0 });
  });
});

describe("focusPicksNeeded", () => {
  it("is 2 at tier 1 and one more per tier", () => {
    expect(focusPicksNeeded(1)).toBe(2);
    expect(focusPicksNeeded(4)).toBe(5);
  });
});

describe("creationWarnings", () => {
  it("is empty for a complete, legal character", () => {
    expect(creationWarnings(legal())).toEqual([]);
  });

  it("flags missing sentence parts", () => {
    const plan = { ...legal(), descriptors: [], type: null, focus: null };
    expect(creationWarnings(plan)).toEqual(
      expect.arrayContaining(["missingDescriptor", "missingType", "missingFocus"])
    );
  });

  it("asks for a second descriptor when the species gives one", () => {
    expect(creationWarnings({ ...legal(), secondDescriptor: true })).toContain("missingSecondDescriptor");
    const human = { ...legal(), secondDescriptor: true, descriptors: ["Fast", "Brash"] };
    expect(creationWarnings(human)).toEqual([]);
  });

  it("flags extra points that don't add up to 6", () => {
    expect(creationWarnings({ ...legal(), extra: { might: 2 } })).toContain("extraPoints");
  });

  it("flags two equal core skills", () => {
    expect(creationWarnings({ ...legal(), coreSkills: ["Athletics", " athletics"] })).toContain(
      "duplicateSkill"
    );
  });

  it("flags a core skill the sentence already trains (INT-13)", () => {
    expect(creationWarnings({ ...legal(), coreSkills: ["Running", "Perception"] })).toContain(
      "overlappingSkill"
    );
  });

  it("flags a third skill without an inability", () => {
    expect(creationWarnings({ ...legal(), thirdSkill: "Climbing" })).toContain("thirdSkillNoInability");
    expect(creationWarnings({ ...legal(), thirdSkill: "Climbing", inability: "Charm" })).toEqual([]);
  });

  it("flags a third skill equal to a core skill", () => {
    const plan = { ...legal(), thirdSkill: "Perception", inability: "Charm" };
    expect(creationWarnings(plan)).toContain("duplicateSkill");
  });

  it("asks for two tier 1 focus abilities", () => {
    expect(creationWarnings({ ...legal(), focusPicks: ["a"] })).toContain("focusPicks");
  });

  it("checks hand-picked equipment against the book's counts", () => {
    const equipment = [{ price: "expensive" }, { price: "expensive" }];
    expect(creationWarnings({ ...legal(), equipmentRoute: "manual", equipment })).toContain("bundleCount");
    expect(creationWarnings({ ...legal(), equipmentRoute: "bundle", equipment })).toEqual([]);
  });
});

describe("raiseSkillLevel / lowerSkillLevel", () => {
  it("moves one step: inability, practiced, trained, specialized, expert", () => {
    expect(raiseSkillLevel("trained")).toBe("specialized");
    expect(raiseSkillLevel("inability")).toBe("practiced");
    expect(lowerSkillLevel("specialized")).toBe("trained");
  });

  it("stops at specialized: expert only comes from an ability that allows it (p. 20)", () => {
    expect(raiseSkillLevel("specialized")).toBe("specialized");
    expect(raiseSkillLevel("expert")).toBe("expert");
  });

  it("stops at inability going down", () => {
    expect(lowerSkillLevel("inability")).toBe("inability");
  });
});

describe("poolChoiceBonuses", () => {
  const choices = [{ points: 2, stats: ["speed", "might"] }];

  it("adds the points to the chosen Pool", () => {
    expect(poolChoiceBonuses(choices, ["might"])).toEqual({ might: 2, speed: 0, intellect: 0 });
  });

  it("falls back to the first Pool offered when nothing valid is chosen", () => {
    expect(poolChoiceBonuses(choices, [])).toEqual({ might: 0, speed: 2, intellect: 0 });
    expect(poolChoiceBonuses(choices, ["intellect"])).toEqual({ might: 0, speed: 2, intellect: 0 });
  });
});

describe("withoutSlotChoices", () => {
  it("forgets the bundle choices of the slot that changed and keeps the others", () => {
    const choices = { "type:0": "Item.a", "type:3": "Item.b", "focus:0": "Item.c" };
    expect(withoutSlotChoices(choices, "type")).toEqual({ "focus:0": "Item.c" });
    expect(choices).toEqual({ "type:0": "Item.a", "type:3": "Item.b", "focus:0": "Item.c" });
  });
});

describe("defaultWeaponRoute", () => {
  it("takes the bundle weapons with the bundle and a weapon of choice when assembling by hand", () => {
    expect(defaultWeaponRoute("bundle")).toBe("bundle");
    expect(defaultWeaponRoute("manual")).toBe("choice");
  });
});

describe("typeWeaponGrants", () => {
  const any = { type: "weapon", weights: [], families: [] };
  const sword = { uuid: "U.sword", quantity: 1, choose: { type: "", weights: [], families: [] } };

  it("gives nothing without a type or type weapons (old world items)", () => {
    expect(typeWeaponGrants(null, "bundle", {})).toEqual([]);
    expect(typeWeaponGrants({ weaponChoices: 0, bundleWeapons: [] }, "bundle", {})).toEqual([]);
  });

  it("gives the bundle weapons of a type with no weapon of choice, whatever the route", () => {
    const type = { weaponChoices: 0, bundleWeapons: [sword] };
    expect(typeWeaponGrants(type, "choice", {})).toEqual([{ uuid: "U.sword", quantity: 1 }]);
  });

  it("gives the bundle weapon or the weapon picked instead", () => {
    const type = { weaponChoices: 1, bundleWeapons: [sword] };
    expect(typeWeaponGrants(type, "bundle", {})).toEqual([{ uuid: "U.sword", quantity: 1 }]);
    expect(typeWeaponGrants(type, "choice", { "type:weapon:0": "U.axe" })).toEqual([
      { uuid: "U.axe", quantity: 1, choice: { key: "type:weapon:0", choose: any } }
    ]);
  });

  it("offers one picker per weapon of choice", () => {
    const grants = typeWeaponGrants({ weaponChoices: 2, bundleWeapons: [sword] }, "choice", {});
    expect(grants.map(g => [g.choice.key, g.uuid])).toEqual([
      ["type:weapon:0", null],
      ["type:weapon:1", null]
    ]);
  });

  it("keeps a filtered bundle weapon as a choice and ignores the other side's picks", () => {
    const heavy = { uuid: null, quantity: 1, choose: { type: "weapon", weights: ["heavy"], families: [] } };
    const grants = typeWeaponGrants({ weaponChoices: 1, bundleWeapons: [heavy] }, "bundle", {
      "type:weapon:0": "U.x"
    });
    expect(grants).toEqual([
      { uuid: null, quantity: 1, choice: { key: "type:bundleWeapon:0", choose: heavy.choose } }
    ]);
  });

  it("offers only the choice when the bundle names no weapon", () => {
    const grants = typeWeaponGrants({ weaponChoices: 1, bundleWeapons: [] }, "bundle", {});
    expect(grants).toEqual([{ uuid: null, quantity: 1, choice: { key: "type:weapon:0", choose: any } }]);
  });

  it("weapon picks go with the type", () => {
    const choices = { "type:weapon:0": "a", "type:bundleWeapon:0": "b", "focus:0": "c" };
    expect(withoutSlotChoices(choices, "type")).toEqual({ "focus:0": "c" });
  });
});

describe("creationWarnings for a Real World character", () => {
  const lawyer = () => ({
    ...legal(),
    type: null,
    focus: null,
    realWorld: true,
    profession: "Lawyer",
    professionSkill: "Law"
  });

  it("asks for no type or focus", () => {
    expect(creationWarnings(lawyer())).toEqual([]);
  });

  it("asks for the profession and its skill", () => {
    expect(creationWarnings({ ...lawyer(), profession: "  " })).toContain("missingProfession");
    expect(creationWarnings({ ...lawyer(), professionSkill: "" })).toContain("missingProfessionSkill");
  });

  it("counts the profession skill among the starting skills", () => {
    expect(creationWarnings({ ...lawyer(), professionSkill: " athletics" })).toContain("duplicateSkill");
    expect(creationWarnings({ ...lawyer(), grantedSkills: ["Law"] })).toContain("overlappingSkill");
  });
});

describe("woundBonusDelta", () => {
  const bonus = { minor: 2, moderate: 1, major: 0 };
  it("adds nothing when rerun with the same bonus", () => {
    expect(woundBonusDelta(bonus, bonus)).toEqual({ minor: 0, moderate: 0, major: 0 });
  });
  it("gives the change from the last bonus", () => {
    expect(woundBonusDelta({}, bonus)).toEqual(bonus);
    expect(woundBonusDelta(bonus, {})).toEqual({ minor: -2, moderate: -1, major: 0 });
  });
});

describe("skillsToRestore", () => {
  const rec = { id: "a", from: "trained", to: "specialized" };
  it("restores a skill still at the level the wizard gave", () => {
    expect(skillsToRestore([rec], [{ id: "a", system: { level: "specialized" } }])).toEqual([
      { id: "a", level: "trained" }
    ]);
  });
  it("skips a deleted skill", () => {
    expect(skillsToRestore([rec], [])).toEqual([]);
  });
  it("skips a skill now at another level", () => {
    expect(skillsToRestore([rec], [{ id: "a", system: { level: "expert" } }])).toEqual([]);
  });
});

describe("replaceBackground", () => {
  it("adds one, and a second call replaces it", () => {
    const once = replaceBackground("<p>Notes</p>", "A");
    const twice = replaceBackground(once, "B");
    expect(twice).toBe("<p data-creation-background>B</p><p>Notes</p>");
  });
  it("an empty paragraph removes it, keeping other text", () => {
    const once = replaceBackground("<p>Notes</p>", "A");
    expect(replaceBackground(once, "")).toBe("<p>Notes</p>");
  });
  it("replaces an older unmarked paragraph only when it opens the biography", () => {
    const old = "<p><strong>Background:</strong> Old</p><p>Notes</p>";
    expect(replaceBackground(old, "B", "Background")).toBe("<p data-creation-background>B</p><p>Notes</p>");
    const inside = "<p>Notes</p><p><strong>Background:</strong> Old</p>";
    expect(replaceBackground(inside, "B", "Background")).toBe(`<p data-creation-background>B</p>${inside}`);
  });
});

describe("weakness trade (GM's Guide p. 49)", () => {
  it("keeps only a known stat and a different Edge stat", () => {
    expect(cleanWeakness({ stat: "speed", edge: "might" })).toEqual({ stat: "speed", edge: "might" });
    expect(cleanWeakness({ stat: "speed", edge: "speed" })).toEqual({ stat: "speed", edge: "" });
    expect(cleanWeakness({ stat: "luck", edge: "might" })).toEqual({ stat: "", edge: "" });
    expect(cleanWeakness()).toEqual({ stat: "", edge: "" });
  });
  it("is −1 Edge in the weak stat and +1 in the other", () => {
    expect(weaknessEdgeDelta({}, { stat: "speed", edge: "might" })).toEqual({
      might: 1,
      speed: -1,
      intellect: 0
    });
  });
  it("replaces the last run's trade instead of adding to it", () => {
    const first = { stat: "speed", edge: "might" };
    expect(weaknessEdgeDelta(first, first)).toEqual({ might: 0, speed: 0, intellect: 0 });
    expect(weaknessEdgeDelta(first, {})).toEqual({ might: -1, speed: 1, intellect: 0 });
    expect(weaknessEdgeDelta(first, { stat: "intellect", edge: "might" })).toEqual({
      might: 0,
      speed: 1,
      intellect: -1
    });
  });
  it("warns, never refuses, about a weakness with no Edge in exchange or in a stat that has Edge", () => {
    const base = { descriptors: ["Strong"], type: "Warrior", focus: "X", focusPicks: ["a", "b"] };
    const extra = { might: 2, speed: 2, intellect: 2 };
    const warnings = plan => creationWarnings({ ...base, extra, ...plan });
    expect(warnings({ weakness: { stat: "speed", edge: "might" } })).toEqual([]);
    expect(warnings({ weakness: { stat: "speed", edge: "" } })).toEqual(["weaknessNoEdge"]);
    expect(warnings({ weakness: { stat: "speed", edge: "might" }, sentenceEdge: { speed: 1 } })).toEqual([
      "weaknessWithEdge"
    ]);
  });
});
