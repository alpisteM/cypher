import { describe, expect, it } from "vitest";
import { applyRules } from "../module/rules/attack.mjs";
import {
  canPush,
  matchesTarget,
  pushRollsOver,
  shiftRules,
  shiftTotal,
  shiftWarnings,
  superheroicsChoices,
  superheroicsRecovery,
  taskLimits
} from "../module/rules/superhero.mjs";

const shifts = (values = {}) => ({
  accuracy: 0,
  dexterity: 0,
  flight: 0,
  healing: 0,
  increasedRange: 0,
  intelligence: 0,
  power: 0,
  prodigy: 0,
  resilience: 0,
  savant: 0,
  singleAttack: 0,
  strength: 0,
  ...values
});
const hero = (values = {}, extra = {}) => ({
  rank: 2,
  pool: "speed",
  shifts: shifts(values),
  targets: { singleAttack: "", savant: ["", ""], power: "" },
  ...extra
});

describe("damage rows", () => {
  it("sums the damage of checked rows that apply", () => {
    const rules = [
      { key: "powerShift", ease: 0, hinder: 0, assets: 0, damage: 6, checked: true, stats: null },
      { key: "powerShift", ease: 1, hinder: 0, assets: 0, damage: 3, checked: false, stats: null }
    ];
    expect(applyRules(rules, "might")).toMatchObject({ damage: 6, ease: 0 });
  });
});

describe("taskLimits", () => {
  it("keeps the core limits for a non-superhero", () => {
    expect(
      taskLimits({ reallyImpossible: false, effort: 2, superhero: hero({}, { rank: 0 }), stat: "speed" })
    ).toEqual({ maxDifficulty: 10, maxEffort: 6, effort: 2, superheroics: false });
  });
  it("adds rank to Effort for the Superheroics Pool only, lifting the ceiling", () => {
    const superhero = hero({}, { rank: 5 });
    expect(taskLimits({ reallyImpossible: true, effort: 3, superhero, stat: "speed" })).toEqual({
      maxDifficulty: 15,
      maxEffort: 8,
      effort: 8,
      superheroics: true
    });
    expect(taskLimits({ reallyImpossible: true, effort: 3, superhero, stat: "might" })).toMatchObject({
      maxEffort: 6,
      effort: 3,
      superheroics: false
    });
    // Rank 1, Effort 1, Speed (the book's example): Effort 2 in Speed; the ceiling stays 6.
    expect(taskLimits({ effort: 1, superhero: hero({}, { rank: 1 }), stat: "speed" })).toMatchObject({
      maxEffort: 6,
      effort: 2
    });
  });
  it("needs a chosen Pool", () => {
    expect(taskLimits({ effort: 1, superhero: hero({}, { pool: "" }), stat: "speed" }).superheroics).toBe(
      false
    );
  });
});

describe("push", () => {
  it("is offered only on the Superheroics Pool", () => {
    expect(canPush(hero(), "speed")).toBe(true);
    expect(canPush(hero(), "might")).toBe(false);
    expect(canPush(hero({}, { rank: 0 }), "speed")).toBe(false);
  });
  it("says when the moderate wound will roll over", () => {
    expect(pushRollsOver({ moderate: { value: 1, max: 2 } })).toBe(false);
    expect(pushRollsOver({ moderate: { value: 2, max: 2 } })).toBe(true);
  });
});

describe("shiftWarnings", () => {
  it("warns about a count that differs from the rank and categories above 3", () => {
    expect(shiftWarnings(shifts({ strength: 3 }), 2)).toEqual([]);
    expect(shiftWarnings(shifts({ strength: 2 }), 2)).toEqual([
      { key: "count", data: { count: 2, expected: 3 } }
    ]);
    expect(shiftWarnings(shifts({ strength: 4, power: 1 }), 4)).toEqual([
      { key: "category", data: { category: "strength" } }
    ]);
    expect(shiftWarnings(shifts({ strength: 4 }), 0)).toEqual([]);
    expect(shiftTotal(shifts({ strength: 2, flight: 1 }))).toBe(3);
  });
});

describe("superheroicsChoices", () => {
  it("sends the superheroics points to the Superheroics Pool", () => {
    const choices = [
      { points: 2, stats: ["might", "speed"] },
      { points: 4, stats: ["might", "speed", "intellect"], superheroics: true }
    ];
    expect(superheroicsChoices(choices, ["speed", "might"], "intellect")).toEqual(["speed", "intellect"]);
    expect(superheroicsChoices(choices, ["speed"], "")).toEqual(["speed", undefined]);
  });
});

describe("superheroicsRecovery", () => {
  const pools = {
    might: { value: 5, max: 10 },
    speed: { value: 8, max: 10 },
    intellect: { value: 10, max: 10 }
  };
  it("adds rank only to the Superheroics Pool, losing what does not fit", () => {
    const result = superheroicsRecovery(pools, hero({}, { rank: 3 }));
    expect(result).toMatchObject({ stat: "speed", points: 3, restored: 2, lost: 1 });
    expect(result.pools.speed.value).toBe(10);
    expect(pools.speed.value).toBe(8);
  });
  it("is null for a non-superhero or with no Pool", () => {
    expect(superheroicsRecovery(pools, hero({}, { rank: 0 }))).toBeNull();
    expect(superheroicsRecovery(pools, hero({}, { pool: "" }))).toBeNull();
  });
});

describe("matchesTarget", () => {
  it("matches a name containing the target, ignoring case", () => {
    expect(matchesTarget("Fiery Punch", "punch")).toBe(true);
    expect(matchesTarget("Kick", "punch")).toBe(false);
    expect(matchesTarget("Kick", "")).toBe(false);
  });
});

describe("shiftRules", () => {
  const byId = (rules, id) => rules.find(rule => rule.id === `shift-${id}`);

  it("makes no rows for a non-superhero or for special categories", () => {
    expect(shiftRules(hero({ accuracy: 2 }, { rank: 0 }), { kind: "attack", stat: "speed" })).toEqual([]);
    expect(shiftRules(hero({ flight: 2, healing: 1 }), { kind: "stat", stat: "speed" })).toEqual([]);
  });

  it("pre-checks Accuracy on weapon attacks and offers it on abilities", () => {
    const attack = byId(shiftRules(hero({ accuracy: 2 }), { kind: "attack", stat: "speed" }), "accuracy");
    expect(attack).toMatchObject({ key: "powerShift", ease: 2, checked: true, stats: null });
    const ability = byId(shiftRules(hero({ accuracy: 2 }), { kind: "ability", stat: "speed" }), "accuracy");
    expect(ability.checked).toBe(false);
    expect(
      byId(shiftRules(hero({ accuracy: 2 }), { kind: "skill", stat: "speed" }), "accuracy")
    ).toBeUndefined();
  });

  it("treats an ability that attacks as an attack, with the Power shift and not the Strength one", () => {
    const superhero = hero({ accuracy: 1, strength: 1, power: 1, savant: 1 });
    const rows = shiftRules(superhero, { kind: "ability", attack: true, stat: "intellect" });
    expect(byId(rows, "accuracy").checked).toBe(true);
    expect(byId(rows, "power")).toMatchObject({ damage: 3 });
    expect(byId(rows, "strength")).toBeUndefined();
    expect(byId(rows, "savant")).toBeUndefined();
  });

  it("ties defense shifts to their stat and pre-checks them on the matching defense", () => {
    const superhero = hero({ dexterity: 1, intelligence: 2, resilience: 3 });
    const dodge = shiftRules(superhero, { kind: "defense", stat: "speed", defense: "dodge" });
    expect(byId(dodge, "dexterity")).toMatchObject({ ease: 1, checked: true, stats: ["speed"] });
    const block = shiftRules(superhero, { kind: "defense", stat: "might", defense: "block" });
    expect(byId(block, "resilience")).toMatchObject({ ease: 3, checked: true, stats: ["might"] });
    const mind = shiftRules(superhero, { kind: "defense", stat: "intellect" });
    expect(byId(mind, "intelligence")).toMatchObject({ ease: 2, checked: true, stats: ["intellect"] });
    const initiative = shiftRules(superhero, { kind: "initiative", stat: "speed" });
    expect(byId(initiative, "dexterity").checked).toBe(true);
    // On a plain task the rows are offered unticked for the player to judge.
    const stat = shiftRules(superhero, { kind: "stat", stat: "might" });
    expect(byId(stat, "resilience").checked).toBe(false);
    expect(byId(stat, "dexterity").checked).toBe(false);
  });

  it("gives Strength an easing row on Might tasks and damage on melee attacks", () => {
    const superhero = hero({ strength: 2 });
    const task = shiftRules(superhero, { kind: "stat", stat: "might" });
    expect(byId(task, "strength")).toMatchObject({ ease: 2, damage: 0, checked: false, stats: ["might"] });
    const melee = shiftRules(superhero, { kind: "attack", stat: "might", melee: true });
    expect(byId(melee, "strength")).toMatchObject({ ease: 0, damage: 6, checked: true, stats: null });
    const ranged = shiftRules(superhero, { kind: "attack", stat: "speed", melee: false });
    expect(byId(ranged, "strength")).toMatchObject({ damage: 6, checked: false });
  });

  it("matches Power, Single Attack and Savant targets by name", () => {
    const superhero = hero(
      { power: 2, singleAttack: 1, savant: 3 },
      { targets: { singleAttack: "blast", savant: ["Stealth", "hacking"], power: "Energy Blast" } }
    );
    const ability = shiftRules(superhero, { kind: "ability", stat: "intellect", itemName: "Energy Blast" });
    expect(byId(ability, "power")).toMatchObject({ damage: 6, ease: 0, checked: true });
    expect(byId(ability, "singleAttack")).toMatchObject({ ease: 1, damage: 3, checked: true });
    const other = shiftRules(superhero, { kind: "ability", stat: "intellect", itemName: "Shield" });
    expect(byId(other, "power").checked).toBe(false);
    const skill = shiftRules(superhero, { kind: "skill", stat: "speed", skillName: "Hacking" });
    expect(byId(skill, "savant")).toMatchObject({ ease: 3, checked: true });
    const running = shiftRules(superhero, { kind: "skill", stat: "speed", skillName: "Running" });
    expect(byId(running, "savant").checked).toBe(false);
    // Savant never applies to attacks or defenses.
    expect(byId(shiftRules(superhero, { kind: "attack", stat: "speed" }), "savant")).toBeUndefined();
  });
});
