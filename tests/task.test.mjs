import { describe, expect, it } from "vitest";
import {
  applyEdge,
  attackDamage,
  clampDifficulty,
  effortCost,
  graduatedDifficulty,
  hitDamage,
  horrorIntrusion,
  initiativeFormula,
  initiativeSteps,
  npcInitiative,
  pcInitiative,
  pickedDifficulty,
  resolveTask,
  rollOutcome,
  cardSuccess,
  verdictNeeded,
  specialRoll,
  swapSkillAssets,
  targetNumber,
  taskCost,
  validateEffort,
  woundedInitiative
} from "../module/rules/task.mjs";

describe("targetNumber", () => {
  it("is difficulty × 3", () => {
    expect(targetNumber(0)).toBe(0);
    expect(targetNumber(3)).toBe(9);
    expect(targetNumber(10)).toBe(30);
  });

  it("clamps out-of-range difficulties", () => {
    expect(clampDifficulty(-2)).toBe(0);
    expect(clampDifficulty(14)).toBe(10);
    expect(targetNumber(12)).toBe(30);
  });
});

describe("effortCost", () => {
  it("costs 3 for the first level and 2 for each after", () => {
    expect(effortCost(0)).toBe(0);
    expect(effortCost(1)).toBe(3);
    expect(effortCost(2)).toBe(5);
    expect(effortCost(3)).toBe(7);
    expect(effortCost(6)).toBe(13);
  });
});

describe("applyEdge", () => {
  it("subtracts Edge once, never below 0", () => {
    expect(applyEdge(5, 1)).toBe(4);
    expect(applyEdge(2, 3)).toBe(0);
  });
  it("adds a weakness (negative Edge) only to an action that spends points", () => {
    expect(applyEdge(3, -1)).toBe(4);
    expect(applyEdge(1, -2)).toBe(3);
    expect(applyEdge(0, -1)).toBe(0);
  });
});

describe("validateEffort", () => {
  it("counts paid levels against the Effort score", () => {
    expect(validateEffort({ ease: 1 }, 1)).toMatchObject({ levels: 1, paid: 1, valid: true });
    expect(validateEffort({ ease: 1, damage: 1 }, 1)).toMatchObject({ valid: false, reason: "effortScore" });
  });

  it("does not count free levels against the score, but caps the total at 6", () => {
    expect(validateEffort({ ease: 2, free: 1 }, 1)).toMatchObject({
      levels: 2,
      paid: 1,
      free: 1,
      valid: true
    });
    expect(validateEffort({ ease: 7, free: 2 }, 6)).toMatchObject({ valid: false, reason: "maxEffort" });
    expect(validateEffort({ ease: 1, free: 3 }, 1)).toMatchObject({ paid: 0, free: 1 });
  });

  it("counts levels on an ability's own options like any other", () => {
    expect(validateEffort({ damage: 1, ability: 1 }, 2)).toMatchObject({ levels: 2, paid: 2, valid: true });
    expect(validateEffort({ ability: 2 }, 1)).toMatchObject({ valid: false, reason: "effortScore" });
    expect(validateEffort({ ability: 1, free: 1 }, 1)).toMatchObject({ paid: 0, free: 1 });
  });
});

describe("resolveTask", () => {
  it("eases with skill, assets and Effort, and hinders", () => {
    const task = resolveTask({ difficulty: 5, skill: 1, assets: 1, effort: { ease: 1 }, hinder: 1 });
    expect(task).toMatchObject({
      base: 5,
      steps: 2,
      difficulty: 3,
      target: 9,
      routine: false,
      impossible: false
    });
  });

  it("caps skills at 3 steps and assets at 2", () => {
    expect(resolveTask({ difficulty: 10, skill: 5, assets: 4 }).steps).toBe(5);
  });

  it("can make a task routine", () => {
    expect(resolveTask({ difficulty: 2, skill: 2 })).toMatchObject({
      difficulty: 0,
      target: 0,
      routine: true
    });
  });

  it("eases at most 11 steps from skill, assets and Effort", () => {
    expect(resolveTask({ difficulty: 10, skill: 3, assets: 2, effort: { ease: 9 } }).steps).toBe(11);
  });

  it("treats an inability as one hindering step and flags impossible targets", () => {
    expect(resolveTask({ difficulty: 6, skill: -1 })).toMatchObject({
      difficulty: 7,
      target: 21,
      impossible: true
    });
  });

  it("does not ease with Effort spent on damage", () => {
    expect(resolveTask({ difficulty: 3, effort: { ease: 0, damage: 2 } }).difficulty).toBe(3);
  });
});

describe("swapSkillAssets", () => {
  it("adds the permanent assets of a chosen skill", () => {
    expect(swapSkillAssets(0, 0, 1)).toBe(1);
  });
  it("removes those of the skill being left and keeps what was added by hand", () => {
    expect(swapSkillAssets(2, 1, 0)).toBe(1);
  });
  it("never goes past 2 assets or below 0", () => {
    expect(swapSkillAssets(2, 0, 2)).toBe(2);
    expect(swapSkillAssets(0, 1, 0)).toBe(0);
  });
});

describe("taskCost", () => {
  it("adds ability cost and paid Effort, then subtracts Edge once", () => {
    expect(taskCost({ abilityCost: 1, effortLevels: 2, edge: 1 })).toBe(5);
    expect(taskCost({ abilityCost: 2, edge: 3 })).toBe(0);
    expect(taskCost()).toBe(0);
  });
  it("charges a weakness once per action, and nothing on a free action", () => {
    expect(taskCost({ abilityCost: 1, effortLevels: 1, edge: -1 })).toBe(5);
    expect(taskCost({ effortLevels: 1, edge: -1 })).toBe(4);
    expect(taskCost({ edge: -1 })).toBe(0);
  });
});

describe("graduatedDifficulty", () => {
  it("is null when the die beats exactly the difficulty rolled", () => {
    expect(graduatedDifficulty({ die: 12, difficulty: 4 })).toBeNull();
    expect(graduatedDifficulty({ die: 14, difficulty: 4 })).toBeNull();
  });
  it("gives the lower difficulty a failed roll would have beaten", () => {
    expect(graduatedDifficulty({ die: 10, difficulty: 4 })).toEqual({ beaten: 3, steps: -1 });
    expect(graduatedDifficulty({ die: 2, difficulty: 4 })).toEqual({ beaten: 0, steps: -4 });
  });
  it("gives the higher difficulty a success also beats", () => {
    expect(graduatedDifficulty({ die: 17, difficulty: 4 })).toEqual({ beaten: 5, steps: 1 });
    expect(graduatedDifficulty({ die: 20, difficulty: 1 })).toEqual({ beaten: 6, steps: 5 });
  });
  it("counts from the task as rolled and answers on the GM's scale", () => {
    // Difficulty 5 eased to 3 (target 9): a 7 would have beaten the eased 2, which is a 4 as set.
    expect(graduatedDifficulty({ die: 7, difficulty: 3, base: 5 })).toEqual({ beaten: 4, steps: -1 });
    // Hindered from 2 to 4: a 3 beats only 1, three steps under, never below 0.
    expect(graduatedDifficulty({ die: 3, difficulty: 4, base: 2 })).toEqual({ beaten: 0, steps: -3 });
  });
  it("is null with no die or no announced difficulty", () => {
    expect(graduatedDifficulty({ die: null, difficulty: 3 })).toBeNull();
    expect(graduatedDifficulty({ die: 12, difficulty: null })).toBeNull();
  });
});

describe("special rolls", () => {
  it("flags 1 as a GM intrusion", () => {
    expect(specialRoll(1)).toEqual({ intrusion: true, damage: 0, effect: null, free: false });
  });

  it("adds damage on 17–20 and effects on 19–20", () => {
    expect(specialRoll(17)).toMatchObject({ damage: 1, effect: null });
    expect(specialRoll(18)).toMatchObject({ damage: 2, effect: null });
    expect(specialRoll(19)).toMatchObject({ damage: 3, effect: "minor", free: false });
    expect(specialRoll(20)).toMatchObject({ damage: 4, effect: "major", free: true });
    expect(specialRoll(10)).toEqual({ intrusion: false, damage: 0, effect: null, free: false });
  });
});

describe("rollOutcome", () => {
  it("succeeds on the target number or higher", () => {
    expect(rollOutcome(9, 9).success).toBe(true);
    expect(rollOutcome(8, 9)).toMatchObject({ success: false, margin: -1 });
  });

  it("always succeeds on routine tasks and never on impossible ones", () => {
    expect(rollOutcome(1, 0).success).toBe(true);
    expect(rollOutcome(20, 21)).toMatchObject({ success: false, free: true });
  });

  it("gives no minor or major effect on a failure (INT-01)", () => {
    expect(rollOutcome(20, 21)).toMatchObject({ success: false, free: true, effect: null });
    expect(rollOutcome(19, null, "failure")).toMatchObject({ success: false, effect: null });
    expect(rollOutcome(19, null, "success").effect).toBe("minor");
    expect(rollOutcome(20, 18).effect).toBe("major");
  });

  it("waits for the GM's verdict when no difficulty was announced", () => {
    expect(rollOutcome(12, null)).toMatchObject({ success: null, margin: null });
    expect(rollOutcome(2, null, "success").success).toBe(true);
    expect(rollOutcome(18, null, "failure").success).toBe(false);
  });

  it("keeps the special results when no difficulty was announced", () => {
    expect(rollOutcome(20, null)).toMatchObject({ success: null, free: true, effect: "major" });
    expect(rollOutcome(1, null)).toMatchObject({ success: null, intrusion: true });
  });
});

describe("horrorIntrusion (Horror Mode, INT-28)", () => {
  it("is a natural 1 when Horror Mode is off", () => {
    expect(horrorIntrusion(1, 0)).toBe(true);
    expect(horrorIntrusion(2, 0)).toBe(false);
    expect(horrorIntrusion(1)).toBe(true);
  });

  it("covers every die up to the range when it is 2 or more", () => {
    expect(horrorIntrusion(1, 2)).toBe(true);
    expect(horrorIntrusion(2, 2)).toBe(true);
    expect(horrorIntrusion(3, 2)).toBe(false);
    expect(horrorIntrusion(5, 5)).toBe(true);
    expect(horrorIntrusion(6, 5)).toBe(false);
  });

  it("reads a range under 2 as off", () => {
    expect(horrorIntrusion(1, 1)).toBe(true);
    expect(horrorIntrusion(2, 1)).toBe(false);
    expect(horrorIntrusion(2, -3)).toBe(false);
  });
});

describe("rollOutcome in Horror Mode", () => {
  it("makes a die in the range a GM intrusion and keeps the success", () => {
    expect(rollOutcome(2, 3, null, 2)).toMatchObject({ success: false, intrusion: true, horror: true });
    expect(rollOutcome(4, 3, null, 4)).toMatchObject({ success: true, intrusion: true, horror: true });
  });

  it("leaves a natural 1 as an ordinary intrusion", () => {
    expect(rollOutcome(1, 3, null, 5)).toMatchObject({ intrusion: true, horror: false });
  });

  it("ignores dice above the range and a range of 0", () => {
    expect(rollOutcome(3, 3, null, 2)).toMatchObject({ intrusion: false, horror: false });
    expect(rollOutcome(2, 3)).toMatchObject({ intrusion: false, horror: false });
  });

  it("works with no announced difficulty", () => {
    expect(rollOutcome(3, null, null, 3)).toMatchObject({ success: null, intrusion: true, horror: true });
  });
});

describe("resolveTask with no announced difficulty", () => {
  it("knows only the steps and always rolls", () => {
    expect(resolveTask({ difficulty: null, skill: 2, hinder: 1 })).toEqual({
      base: null,
      steps: 1,
      difficulty: null,
      target: null,
      routine: false,
      impossible: false
    });
  });

  it("still treats difficulty 0 as routine", () => {
    expect(resolveTask({ difficulty: 0 }).routine).toBe(true);
  });
});

describe("pickedDifficulty", () => {
  it("reads the empty choice as not announced", () => {
    expect(pickedDifficulty("")).toBeNull();
    expect(pickedDifficulty(null)).toBeNull();
  });

  it("reads a number, including 0", () => {
    expect(pickedDifficulty("0")).toBe(0);
    expect(pickedDifficulty("4")).toBe(4);
    expect(pickedDifficulty(6)).toBe(6);
  });

  it("falls back to 0 for a task with no difficulty field", () => {
    expect(pickedDifficulty(undefined)).toBe(0);
  });
});

describe("attackDamage", () => {
  it("adds 3 per level of Effort and the special-roll bonus", () => {
    expect(attackDamage({ base: 4, effortLevels: 1, die: 18 })).toBe(9);
    expect(attackDamage({ base: 2, die: 20 })).toBe(6);
  });

  it("drops the bonus when the player takes the effect", () => {
    expect(attackDamage({ base: 4, die: 19, useEffect: true })).toBe(4);
    expect(attackDamage({ base: 4, die: 18, useEffect: true })).toBe(6);
  });
});

describe("initiative", () => {
  it("counts each eased step as +3 for PCs and uses the target number for NPCs", () => {
    expect(pcInitiative(12, 1)).toBe(15);
    expect(pcInitiative(12, -1)).toBe(9);
    expect(npcInitiative(2)).toBe(6);
  });
  it("uses an NPC's initiative modification when it has one", () => {
    const detective = [
      { task: "perception", level: 4 },
      { task: "initiative", level: 4 }
    ];
    expect(npcInitiative(3, undefined, detective)).toBe(12);
    expect(npcInitiative(3, undefined, [{ task: "perception", level: 4 }])).toBe(9);
    expect(npcInitiative(12, { maxDifficulty: 15, maxEffort: 8 }, [{ task: "initiative", level: 13 }])).toBe(
      39
    );
  });
});

describe("initiativeSteps", () => {
  it("adds skill, assets and Effort, minus hindrance", () => {
    expect(initiativeSteps({ skill: 1, assets: 1, effort: { ease: 1 }, hinder: 1 })).toBe(2);
    expect(initiativeSteps()).toBe(0);
  });

  it("caps skill and assets like any task", () => {
    expect(initiativeSteps({ skill: 5, assets: 4 })).toBe(5);
  });
});

describe("initiativeFormula", () => {
  it("adds or subtracts 3 per step", () => {
    expect(initiativeFormula(0)).toBe("1d20");
    expect(initiativeFormula(2)).toBe("1d20 + 6");
    expect(initiativeFormula(-1)).toBe("1d20 - 3");
  });
});

describe("hitDamage", () => {
  it("is null for a miss or a task that isn't an attack", () => {
    expect(hitDamage({ damage: 4, success: false, die: 20 })).toBeNull();
    expect(hitDamage({ damage: null, success: true, die: 20 })).toBeNull();
  });

  it("adds the special-roll bonus unless the effect is chosen", () => {
    expect(hitDamage({ damage: 4, success: true, die: 19 })).toBe(7);
    expect(hitDamage({ damage: 4, success: true, die: 19, useEffect: true })).toBe(4);
    expect(hitDamage({ damage: 4, success: true, die: 17, useEffect: true })).toBe(5);
  });

  it("has no bonus without a die (routine)", () => {
    expect(hitDamage({ damage: 4, success: true })).toBe(4);
  });
});

describe("woundedInitiative", () => {
  it("lists only the combatants hindered by wounds", () => {
    expect(
      woundedInitiative([
        { name: "Kira", hindrance: 1 },
        { name: "Bo", hindrance: 0 },
        { name: "Ana", hindrance: 2 }
      ])
    ).toEqual([
      { name: "Kira", steps: 1 },
      { name: "Ana", steps: 2 }
    ]);
  });
});

describe("limits (really impossible tasks and Superheroics)", () => {
  const raised = { maxDifficulty: 15, maxEffort: 8 };
  it("clamps difficulty and target number at 10 by default and 15 when raised", () => {
    expect(clampDifficulty(13)).toBe(10);
    expect(clampDifficulty(13, raised)).toBe(13);
    expect(clampDifficulty(19, raised)).toBe(15);
    expect(targetNumber(12)).toBe(30);
    expect(targetNumber(12, raised)).toBe(36);
    expect(npcInitiative(12, raised)).toBe(36);
    expect(npcInitiative(12)).toBe(30);
  });
  it("resolves difficulties above 10 and Effort above 6 with raised limits", () => {
    const task = resolveTask({ difficulty: 14, effort: { ease: 8 } }, raised);
    expect(task).toMatchObject({ base: 14, difficulty: 6, target: 18 });
    expect(resolveTask({ difficulty: 14, effort: { ease: 8 } })).toMatchObject({ base: 10, difficulty: 4 });
  });
  it("validates Effort against the raised ceiling", () => {
    expect(validateEffort({ ease: 7 }, 7, raised)).toMatchObject({ valid: true, paid: 7 });
    expect(validateEffort({ ease: 9 }, 9, raised)).toMatchObject({ valid: false, reason: "maxEffort" });
  });
  it("counts push levels as free, within the Pool's Effort limit", () => {
    expect(validateEffort({ ease: 2, push: 2 }, 2)).toMatchObject({ valid: true, paid: 0, free: 2 });
    expect(validateEffort({ ease: 3, push: 2 }, 2)).toMatchObject({ valid: false, reason: "pushLimit" });
    expect(validateEffort({ ease: 3, free: 1, push: 2 }, 3)).toMatchObject({ valid: true, paid: 0, free: 3 });
  });
});

describe("verdictNeeded", () => {
  it("is false for a plain roll with nothing that depends on the verdict", () => {
    expect(verdictNeeded({ stat: "might", damage: null, targets: [] })).toBe(false);
    expect(verdictNeeded({})).toBe(false);
  });

  it("is false for an attack: its card shows the damage of a hit", () => {
    expect(verdictNeeded({ damage: 0 })).toBe(false);
    expect(verdictNeeded({ damage: 4, targets: ["Actor.x"] })).toBe(false);
  });

  it("is true when a defense, a treatment or a roll request depend on it", () => {
    expect(verdictNeeded({ defensePending: { defense: "speed" } })).toBe(true);
    expect(verdictNeeded({ treatPending: { severity: "minor" } })).toBe(true);
    expect(verdictNeeded({ request: { id: "r1" } })).toBe(true);
    expect(verdictNeeded({ damage: 4, request: { id: "r1" } })).toBe(true);
  });
});

describe("cardSuccess", () => {
  it("takes an attack nobody ruled on as a hit, for its damage", () => {
    expect(cardSuccess({ damage: 4 }, null)).toBe(true);
  });

  it("keeps a known result", () => {
    expect(cardSuccess({ damage: 4 }, false)).toBe(false);
    expect(cardSuccess({ damage: 4 }, true)).toBe(true);
  });

  it("stays unknown while the card waits for the GM", () => {
    expect(cardSuccess({ damage: 4, request: { id: "r1" } }, null)).toBeNull();
  });
});
