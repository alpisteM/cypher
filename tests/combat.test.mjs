import { describe, expect, it } from "vitest";
import {
  actionTiming,
  compareTurns,
  toggleActionTiming,
  canShieldBlock,
  damageNPC,
  damageObject,
  defenseOutcome,
  defenseSkill,
  resolveTargets,
  shieldTakesWound,
  woundAfterDefense
} from "../module/rules/combat.mjs";

describe("defenseSkill", () => {
  const skill = (defense, steps) => ({ system: { defense, steps } });

  it("finds the skill marked with that kind of defense", () => {
    const dodge = skill("dodge", 1);
    expect(defenseSkill([skill("block", 2), dodge, skill("", 2)], "dodge")).toBe(dodge);
  });

  it("does not use a block skill for a Might defense", () => {
    expect(defenseSkill([skill("block", 1)], "might")).toBeNull();
  });

  it("prefers the highest level", () => {
    const specialized = skill("might", 2);
    expect(defenseSkill([skill("might", 1), specialized, skill("might", -1)], "might")).toBe(specialized);
  });

  it("finds nothing with no skills", () => {
    expect(defenseSkill([], "block")).toBeNull();
  });
});

describe("woundAfterDefense", () => {
  it("takes the full wound on a failed defense", () => {
    expect(woundAfterDefense("major", "block", false)).toBe("major");
  });

  it("reduces the wound one step on a successful block", () => {
    expect(woundAfterDefense("major", "block", true)).toBe("moderate");
    expect(woundAfterDefense("minor", "block", true)).toBeNull();
  });

  it("avoids the wound on a successful dodge", () => {
    expect(woundAfterDefense("major", "dodge", true)).toBeNull();
  });
});

describe("damageNPC", () => {
  it("subtracts Armor from physical damage", () => {
    expect(damageNPC(9, 4, { armor: 1 })).toEqual({ health: 6, taken: 3, defeated: false });
    expect(damageNPC(9, 2, { armor: 3 })).toEqual({ health: 9, taken: 0, defeated: false });
  });

  it("ignores Armor when told to and defeats at 0", () => {
    expect(damageNPC(3, 4, { armor: 3, ignoreArmor: true })).toEqual({ health: 0, taken: 4, defeated: true });
  });
});

describe("damageObject", () => {
  it("breaks a level 2 window with 4 damage and destroys it with 2 more", () => {
    const broken = damageObject({ level: 2, originalLevel: 2 }, 4);
    expect(broken).toMatchObject({ level: 0, broken: true, destroyed: false });
    expect(damageObject(broken, 2)).toMatchObject({ destroyed: true });
  });

  it("wears down a level 6 steel door hit for 7 three times", () => {
    let door = { level: 6, originalLevel: 6 };
    door = damageObject(door, 7);
    expect(door.level).toBe(5);
    door = damageObject(door, 7);
    expect(door.level).toBe(3);
    door = damageObject(door, 7);
    expect(door).toMatchObject({ level: 0, broken: true, destroyed: false });
    expect(damageObject(door, 6).destroyed).toBe(true);
  });
});

describe("shields", () => {
  const fresh = () => ({
    minor: { value: 0, max: 3 },
    moderate: { value: 0, max: 2 },
    major: { value: 0, max: 1 }
  });

  it("takes a minor wound into an empty track without breaking", () => {
    const { track, broken } = shieldTakesWound(fresh(), "minor");
    expect(track.minor.value).toBe(1);
    expect(broken).toBe(false);
  });

  it("rolls a moderate wound over to major when moderate is full, breaking the shield", () => {
    const full = { ...fresh(), moderate: { value: 2, max: 2 } };
    const { track, broken } = shieldTakesWound(full, "moderate");
    expect(track.major.value).toBe(1);
    expect(broken).toBe(true);
  });

  it("breaks on a major wound and does not modify the input", () => {
    const input = fresh();
    const { track, broken } = shieldTakesWound(input, "major");
    expect(track.major.value).toBe(1);
    expect(broken).toBe(true);
    expect(input.major.value).toBe(0);
  });

  it("cannot block once broken", () => {
    expect(canShieldBlock(fresh())).toBe(true);
    expect(canShieldBlock(shieldTakesWound(fresh(), "major").track)).toBe(false);
  });
});

describe("defenseOutcome", () => {
  it("is taken when the full wound gets through", () => {
    expect(defenseOutcome("major", "major")).toBe("taken");
  });

  it("is reduced when a lower wound gets through", () => {
    expect(defenseOutcome("major", "moderate")).toBe("reduced");
  });

  it("is avoided when no wound gets through", () => {
    expect(defenseOutcome("minor", null)).toBe("avoided");
  });

  it("for an attack with no wound, is avoided on success and taken on failure", () => {
    expect(defenseOutcome(null, null, true)).toBe("avoided");
    expect(defenseOutcome(null, null, false)).toBe("taken");
    expect(defenseOutcome("", null, false)).toBe("taken");
  });
});

describe("resolveTargets", () => {
  it("prefers the targets stored on the card", () => {
    expect(resolveTargets(["a", "b"], ["c"])).toEqual(["a", "b"]);
  });

  it("falls back to the selected targets when none were stored", () => {
    expect(resolveTargets([], ["c"])).toEqual(["c"]);
    expect(resolveTargets(undefined, ["c"])).toEqual(["c"]);
  });

  it("is empty when there is nothing anywhere", () => {
    expect(resolveTargets(undefined, [])).toEqual([]);
  });
});

describe("First and Last actions", () => {
  it("counts a mark only in the round it was made", () => {
    expect(actionTiming({ action: "first", round: 2 }, 2)).toBe("first");
    expect(actionTiming({ action: "last", round: 2 }, 2)).toBe("last");
    expect(actionTiming({ action: "first", round: 2 }, 3)).toBe("normal");
    expect(actionTiming({ action: "", round: 2 }, 2)).toBe("normal");
    expect(actionTiming(undefined, 1)).toBe("normal");
  });
  it("toggles the clicked timing, switching from the other one", () => {
    expect(toggleActionTiming("normal", "first")).toBe("first");
    expect(toggleActionTiming("first", "first")).toBe("normal");
    expect(toggleActionTiming("first", "last")).toBe("last");
    expect(toggleActionTiming("last", "last")).toBe("normal");
  });
  it("puts First actions first and Last actions last, each in initiative order", () => {
    const turn = (id, initiative, timing = "normal", pc = true) => ({ id, initiative, timing, pc });
    const turns = [
      turn("a", 18),
      turn("b", 4, "first"),
      turn("c", 12, "last"),
      turn("d", 9, "normal", false),
      turn("e", 15, "first"),
      turn("f", 20, "last"),
      turn("g", null)
    ];
    expect(turns.sort(compareTurns).map(t => t.id)).toEqual(["e", "b", "a", "d", "g", "f", "c"]);
  });
  it("keeps a PC before an NPC with the same initiative", () => {
    const pc = { id: "z", initiative: 9, timing: "normal", pc: true };
    const npc = { id: "a", initiative: 9, timing: "normal", pc: false };
    expect([npc, pc].sort(compareTurns).map(t => t.id)).toEqual(["z", "a"]);
  });
  it("falls back to the id between two PCs or two NPCs, and ignores marks before the combat starts", () => {
    const one = { id: "b", initiative: 9, timing: "first", pc: false };
    const two = { id: "a", initiative: 9, timing: "first", pc: false };
    expect([one, two].sort(compareTurns).map(t => t.id)).toEqual(["a", "b"]);
    expect(actionTiming({ action: "first", round: 0 }, 1)).toBe("normal");
  });
});
