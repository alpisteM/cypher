import { describe, expect, it } from "vitest";
import {
  addHits,
  attackWounds,
  canTakeAttack,
  defenseChoices,
  getResult,
  hitTaken,
  poolDamageLands,
  recordResult,
  resetResult,
  resultKey,
  shieldAllowed,
  undoHit
} from "../module/rules/defense-card.mjs";

const ANA = "Actor.ana0000000000000";
const BO = "Actor.bo00000000000000";

describe("canTakeAttack", () => {
  const taken = { actor: ANA, pending: false, outcome: "taken" };
  it("allows another character to take an attack that hit", () => {
    expect(canTakeAttack(taken, BO)).toBe(true);
  });
  it("refuses the character who was hit", () => {
    expect(canTakeAttack(taken, ANA)).toBe(false);
  });
  it("refuses an attack avoided, reduced or still being defended", () => {
    expect(canTakeAttack({ ...taken, outcome: "avoided" }, BO)).toBe(false);
    expect(canTakeAttack({ ...taken, outcome: "reduced" }, BO)).toBe(false);
    expect(canTakeAttack({ actor: ANA, pending: true }, BO)).toBe(false);
  });
  it("refuses a hit given back with Undo", () => {
    expect(canTakeAttack({ ...taken, undone: true }, BO)).toBe(false);
  });
  it("refuses an attack someone already took", () => {
    expect(canTakeAttack({ ...taken, takenBy: "Bo" }, BO)).toBe(false);
  });
  it("refuses no result", () => {
    expect(canTakeAttack(null, BO)).toBe(false);
  });
});

describe("hitTaken", () => {
  it("measures what a hit changed, including a wound that rolled over", () => {
    const before = { wounds: { minor: { value: 3 }, moderate: { value: 0 }, major: { value: 0 } }, pool: 5 };
    const after = { wounds: { minor: { value: 3 }, moderate: { value: 1 }, major: { value: 0 } }, pool: 2 };
    expect(hitTaken(before, after)).toEqual({ wounds: { minor: 0, moderate: 1, major: 0 }, pool: 3 });
  });
});

describe("undoHit", () => {
  const track = (minor, moderate, major) => ({
    minor: { value: minor },
    moderate: { value: moderate },
    major: { value: major }
  });
  const hit = { wounds: { minor: 0, moderate: 1, major: 0 }, pool: 3 };
  it("gives back the wound and the Pool points", () => {
    expect(undoHit({ wounds: track(3, 1, 0), pool: { value: 2, max: 10 } }, hit)).toEqual({
      wounds: { minor: 3, moderate: 0, major: 0 },
      pool: 5,
      clean: true
    });
  });
  it("keeps what happened since the hit", () => {
    expect(undoHit({ wounds: track(3, 2, 1), pool: { value: 0, max: 10 } }, hit)).toMatchObject({
      wounds: { minor: 3, moderate: 1, major: 1 },
      pool: 3,
      clean: true
    });
  });
  it("isn't clean when the wound was already healed", () => {
    expect(undoHit({ wounds: track(3, 0, 0), pool: { value: 2, max: 10 } }, hit)).toMatchObject({
      wounds: { minor: 3, moderate: 0, major: 0 },
      clean: false
    });
  });
  it("doesn't give Pool points past the maximum", () => {
    expect(undoHit({ wounds: track(3, 1, 0), pool: { value: 9, max: 10 } }, hit).pool).toBe(10);
  });
  it("doesn't lower a Pool already above its maximum", () => {
    expect(undoHit({ wounds: track(3, 1, 0), pool: { value: 12, max: 10 } }, hit).pool).toBe(12);
  });
  it("isn't clean with nothing recorded", () => {
    expect(undoHit({ wounds: track(1, 0, 0), pool: { value: 2, max: 10 } }, null)).toEqual({
      wounds: { minor: 1, moderate: 0, major: 0 },
      pool: 2,
      clean: false
    });
  });
});

describe("resultKey", () => {
  it("has no dots, so flag updates don't expand it", () => {
    expect(resultKey(ANA)).not.toContain(".");
    expect(resultKey(ANA)).not.toBe(resultKey(BO));
  });
});

describe("recordResult", () => {
  it("records the first result for an actor", () => {
    const { ok, results } = recordResult({}, ANA, { outcome: "avoided", defense: "dodge" });
    expect(ok).toBe(true);
    expect(getResult(results, ANA)).toEqual({
      pending: false,
      outcome: "avoided",
      defense: "dodge",
      actor: ANA
    });
  });

  it("refuses a second result for the same actor and leaves the results unchanged", () => {
    const first = recordResult({}, ANA, { outcome: "avoided", defense: "dodge" }).results;
    const second = recordResult(first, ANA, { outcome: "taken", defense: "none", wound: "major" });
    expect(second.ok).toBe(false);
    expect(second.results).toBe(first);
    expect(getResult(second.results, ANA).outcome).toBe("avoided");
  });

  it("records a different actor next to the first", () => {
    const first = recordResult({}, ANA, { outcome: "avoided" }).results;
    const { ok, results } = recordResult(first, BO, { outcome: "taken", wound: "minor" });
    expect(ok).toBe(true);
    expect(getResult(results, ANA).outcome).toBe("avoided");
    expect(getResult(results, BO).outcome).toBe("taken");
  });

  it("does not change the results it was given", () => {
    const before = {};
    recordResult(before, ANA, { outcome: "avoided" });
    expect(before).toEqual({});
  });

  it("lets the user who claimed the defense settle it, and nobody else", () => {
    const claimed = recordResult({}, ANA, { pending: true, user: "u1" }).results;
    expect(recordResult(claimed, ANA, { pending: true, user: "u1" }).ok).toBe(false);
    expect(recordResult(claimed, ANA, { outcome: "taken", user: "u2" }).ok).toBe(false);
    const settled = recordResult(claimed, ANA, { outcome: "reduced", wound: "minor", user: "u1" });
    expect(settled.ok).toBe(true);
    expect(getResult(settled.results, ANA).pending).toBeFalsy();
    expect(getResult(settled.results, ANA).pending).toBe(false);
    expect(recordResult(settled.results, ANA, { outcome: "avoided", user: "u1" }).ok).toBe(false);
  });
});

describe("resetResult", () => {
  it("removes the actor's entry and keeps the others", () => {
    let results = recordResult({}, ANA, { outcome: "avoided" }).results;
    results = recordResult(results, BO, { outcome: "taken" }).results;
    const reset = resetResult(results, ANA);
    expect(getResult(reset, ANA)).toBeNull();
    expect(getResult(reset, BO).outcome).toBe("taken");
    expect(recordResult(reset, ANA, { outcome: "taken" }).ok).toBe(true);
  });

  it("does nothing for an actor without a result", () => {
    expect(resetResult({}, ANA)).toEqual({});
  });
});

describe("defenseChoices", () => {
  const attack = { wound: "moderate", stat: "" };

  it("offers Block, Dodge and Don't defend, and Shield only with a shield", () => {
    expect(defenseChoices(attack)).toEqual(["block", "dodge", "none"]);
    expect(defenseChoices(attack, { shield: true })).toEqual(["block", "dodge", "shield", "none"]);
  });

  it("offers a single stat defense for a stat attack", () => {
    expect(defenseChoices({ ...attack, stat: "might" }, { shield: true })).toEqual(["stat", "none"]);
  });
});

describe("addHits", () => {
  const hit = (minor, moderate, major, pool) => ({ wounds: { minor, moderate, major }, pool });

  it("adds two parts of a hit applied by separate buttons", () => {
    expect(addHits(hit(1, 0, 0, 0), hit(0, 0, 0, 3))).toEqual(hit(1, 0, 0, 3));
  });

  it("starts from nothing when no hit was recorded yet", () => {
    expect(addHits(null, hit(0, 1, 0, 2))).toEqual(hit(0, 1, 0, 2));
  });
});

describe("attackWounds", () => {
  const bite = { wound: "major", count: 2 };
  it("fail takes every wound", () =>
    expect(attackWounds(bite, { defense: "dodge", success: false })).toEqual(["major", "major"]));
  it("none takes every wound", () =>
    expect(attackWounds(bite, { defense: "none", success: false })).toEqual(["major", "major"]));
  it("block lowers each one step", () =>
    expect(attackWounds(bite, { defense: "block", success: true })).toEqual(["moderate", "moderate"]));
  it("shield counts as block", () =>
    expect(attackWounds(bite, { defense: "shield", success: true })).toEqual(["moderate", "moderate"]));
  it("blocked minor wounds vanish", () =>
    expect(attackWounds({ wound: "minor", count: 3 }, { defense: "block", success: true })).toEqual([]));
  it("dodge avoids all", () => expect(attackWounds(bite, { defense: "dodge", success: true })).toEqual([]));
  it("onDodge applies once on a successful dodge", () =>
    expect(attackWounds({ ...bite, onDodge: "minor" }, { defense: "dodge", success: true })).toEqual([
      "minor"
    ]));
  it("onDodge ignored on a block and on a failure", () => {
    expect(attackWounds({ ...bite, onDodge: "minor" }, { defense: "block", success: true })).toEqual([
      "moderate",
      "moderate"
    ]);
    expect(attackWounds({ ...bite, onDodge: "minor" }, { defense: "dodge", success: false })).toEqual([
      "major",
      "major"
    ]);
  });
  it("count defaults to 1 (old cards)", () =>
    expect(attackWounds({ wound: "moderate" }, { defense: "none", success: false })).toEqual(["moderate"]));
  it("stat success avoids", () => expect(attackWounds(bite, { defense: "stat", success: true })).toEqual([]));
  it("blank wound gives nothing but onDodge", () => {
    expect(attackWounds({ wound: "" }, { defense: "none", success: false })).toEqual([]);
    expect(attackWounds({ wound: "", onDodge: "minor" }, { defense: "dodge", success: true })).toEqual([
      "minor"
    ]);
  });
});

describe("poolDamageLands", () => {
  it("follows INT-20 without ignoreArmor", () => {
    expect(poolDamageLands({ outcome: "reduced", defense: "block", success: true })).toBe(true);
    expect(poolDamageLands({ outcome: "avoided", defense: "dodge", success: true })).toBe(false);
  });
  it("ignoreArmor lands through block and dodge, not a successful stat defense", () => {
    expect(poolDamageLands({ outcome: "avoided", ignoreArmor: true, defense: "dodge", success: true })).toBe(
      true
    );
    expect(poolDamageLands({ outcome: "avoided", ignoreArmor: true, defense: "stat", success: true })).toBe(
      false
    );
  });
});

it("shield only for a single wound", () => {
  expect(shieldAllowed(1)).toBe(true);
  expect(shieldAllowed(2)).toBe(false);
});

describe("defenseChoices with several wounds", () => {
  it("offers no shield when the attack inflicts several wounds", () =>
    expect(defenseChoices({ count: 2 }, { shield: true })).toEqual(["block", "dodge", "none"]));
  it("still offers it for one wound", () =>
    expect(defenseChoices({ count: 1 }, { shield: true })).toContain("shield"));
});
