import { describe, expect, it } from "vitest";
import {
  announcesDifficulty,
  deferredDefense,
  isConcealed,
  poolChanged,
  requestDifficulty,
  requestRows,
  rerollOpen,
  revealableActors,
  showRevealAll,
  rollRequestWho,
  runsOnThisClient,
  settlesOnRoll,
  validateRequest
} from "../module/rules/roll-request.mjs";

describe("rollRequestWho", () => {
  const pc = (id, name) => ({ id, uuid: `Actor.${id}`, name });
  const token = (id, name) => ({ id, uuid: `Scene.s.Token.t.Actor.${id}`, name });

  it("checks the selected tokens when nobody is marked", () => {
    expect(rollRequestWho({ owned: [pc("1", "Ana")], controlled: [pc("2", "Rui")] })).toEqual([
      { uuid: "Actor.1", name: "Ana", checked: false },
      { uuid: "Actor.2", name: "Rui", checked: true }
    ]);
  });

  it("checks only the marked, keeping selected tokens listed", () => {
    expect(rollRequestWho({ owned: [], controlled: [pc("2", "Rui")], marked: [pc("1", "Ana")] })).toEqual([
      { uuid: "Actor.1", name: "Ana", checked: true },
      { uuid: "Actor.2", name: "Rui", checked: false }
    ]);
  });

  it("lists once a character marked, owned and selected", () => {
    const ana = pc("1", "Ana");
    expect(rollRequestWho({ owned: [ana], controlled: [ana], marked: [ana] })).toEqual([
      { uuid: "Actor.1", name: "Ana", checked: true }
    ]);
  });

  it("lists a marked character once when an unlinked token of theirs is selected", () => {
    expect(rollRequestWho({ owned: [], controlled: [token("1", "Ana")], marked: [pc("1", "Ana")] })).toEqual([
      { uuid: "Actor.1", name: "Ana", checked: true }
    ]);
  });

  it("lets an unlinked token replace its base actor when nobody is marked", () => {
    expect(rollRequestWho({ owned: [pc("1", "Ana")], controlled: [token("1", "Ana")] })).toEqual([
      { uuid: "Scene.s.Token.t.Actor.1", name: "Ana", checked: true }
    ]);
  });

  it("lists a marked character with no player owner", () => {
    expect(rollRequestWho({ owned: [pc("1", "Ana")], controlled: [], marked: [pc("2", "Aide")] })).toEqual([
      { uuid: "Actor.2", name: "Aide", checked: true },
      { uuid: "Actor.1", name: "Ana", checked: false }
    ]);
  });
});

describe("isConcealed", () => {
  it("is false with no request, or visible", () => {
    expect(isConcealed()).toBe(false);
    expect(isConcealed({ visibility: "visible", revealed: false })).toBe(false);
  });
  it("is true for hint and hidden until revealed", () => {
    expect(isConcealed({ visibility: "hint", revealed: false })).toBe(true);
    expect(isConcealed({ visibility: "hidden", revealed: false })).toBe(true);
    expect(isConcealed({ visibility: "hidden", revealed: true })).toBe(false);
  });
});

describe("runsOnThisClient", () => {
  it("runs an action reserved for the active GM only there, so a second GM can't settle twice", () => {
    expect(runsOnThisClient({ activeGMOnly: true, isActiveGM: true, local: true })).toBe(true);
    expect(runsOnThisClient({ activeGMOnly: true, isActiveGM: false, local: true })).toBe(false);
  });
  it("falls back to who can do it alone with no GM connected", () => {
    const alone = { activeGMOnly: true, hasActiveGM: false, isActiveGM: false };
    expect(runsOnThisClient({ ...alone, local: true })).toBe(true);
    expect(runsOnThisClient({ ...alone, local: false })).toBe(false);
  });
  it("runs any other action where the user can do it alone", () => {
    expect(runsOnThisClient({ isActiveGM: false, local: true })).toBe(true);
    expect(runsOnThisClient({ isActiveGM: true, local: false })).toBe(false);
  });
});

it("settlesOnRoll only when visible", () => {
  expect(settlesOnRoll("visible")).toBe(true);
  expect(settlesOnRoll("hint")).toBe(false);
  expect(settlesOnRoll("hidden")).toBe(false);
});

it("rerollOpen closes only after a concealed request's reveal", () => {
  expect(rerollOpen()).toBe(true);
  expect(rerollOpen({ visibility: "visible", revealed: true })).toBe(true);
  expect(rerollOpen({ visibility: "hidden", revealed: false })).toBe(true);
  expect(rerollOpen({ visibility: "hidden", revealed: true })).toBe(false);
});

it("poolChanged compares with the requested Pool", () => {
  expect(poolChanged(undefined, "speed")).toBe(false);
  expect(poolChanged({ requestedStat: "might" }, "might")).toBe(false);
  expect(poolChanged({ requestedStat: "might" }, "speed")).toBe(true);
});

it("poolChanged is false when no Pool was requested, as on a hazard", () => {
  expect(poolChanged({ requestedStat: null }, "speed")).toBe(false);
});

it("requestDifficulty takes a level, clamped, or 3", () => {
  expect(requestDifficulty(5)).toBe(5);
  expect(requestDifficulty(14)).toBe(10);
  expect(requestDifficulty(0)).toBe(0);
  expect(requestDifficulty(14, { maxDifficulty: 15 })).toBe(14);
  expect(requestDifficulty()).toBe(3);
  expect(requestDifficulty("x")).toBe(3);
});

describe("an open request, with nobody chosen", () => {
  it("is valid, with a consequence on a hazard", () => {
    expect(validateRequest({ pickedPool: true, actors: [] })).toEqual({ valid: true });
    expect(validateRequest({ pickedPool: true, actors: [], hazard: { wound: null } })).toEqual({
      valid: false,
      reason: "noConsequence"
    });
  });
  it("has one row per character who answered", () => {
    const results = { a: { actor: "A" }, b: { actor: "B" } };
    expect(requestRows({ actors: [], results })).toEqual(["A", "B"]);
    expect(requestRows({ actors: [] })).toEqual([]);
    expect(requestRows({ actors: ["C", "A"], results })).toEqual(["C", "A"]);
  });
  it("never announces a concealed difficulty: someone may still answer", () => {
    const results = { a: { actor: "A", revealed: true } };
    expect(announcesDifficulty({ visibility: "hidden", actors: [], results })).toBe(false);
    expect(announcesDifficulty({ visibility: "visible", actors: [] })).toBe(true);
  });
});

it("a request with chosen characters announces a concealed difficulty once all are revealed", () => {
  const revealed = { revealed: true };
  expect(
    announcesDifficulty({ visibility: "hint", actors: ["A", "B"], results: { A: revealed, B: {} } })
  ).toBe(false);
  expect(
    announcesDifficulty({ visibility: "hint", actors: ["A", "B"], results: { A: revealed, B: revealed } })
  ).toBe(true);
});

it("validateRequest needs a consequence on a hazard", () => {
  expect(validateRequest({ pickedPool: true, actors: ["a"] })).toEqual({ valid: true });
  expect(
    validateRequest({ pickedPool: true, actors: ["a"], hazard: { wound: null, poolDamage: { amount: 0 } } })
  ).toEqual({
    valid: false,
    reason: "noConsequence"
  });
  expect(validateRequest({ pickedPool: true, actors: ["a"], hazard: { wound: "minor" } })).toEqual({
    valid: true
  });
  expect(
    validateRequest({
      pickedPool: true,
      actors: ["a"],
      hazard: { wound: null, poolDamage: { stat: "might", amount: 2 } }
    })
  ).toEqual({ valid: true });
});

it("validateRequest needs a Pool picked, for the roll and for the damage", () => {
  expect(validateRequest({ pickedPool: false })).toEqual({ valid: false, reason: "noPool" });
  expect(validateRequest({ pickedPool: false, hazard: { wound: "minor" } }).reason).toBe("noPool");
  expect(
    validateRequest({ pickedPool: true, hazard: { wound: "minor", poolDamage: { stat: null, amount: 2 } } })
  ).toEqual({ valid: false, reason: "noDamagePool" });
});

describe("revealableActors", () => {
  const exists = id => id === "m1";
  it("skips unanswered, pending and revealed rows", () => {
    const results = {
      a: { actor: "A", messageId: "m1" },
      b: { actor: "B", pending: true },
      c: { actor: "C", messageId: "m1", revealed: true }
    };
    expect(revealableActors(results, exists)).toEqual({ ready: ["A"], missing: [] });
  });
  it("reports a deleted task card, and a row with no die stays ready", () => {
    const results = {
      a: { actor: "A", messageId: "gone" },
      b: { actor: "B", defense: "none" }
    };
    expect(revealableActors(results, exists)).toEqual({ ready: ["B"], missing: ["A"] });
  });
});

describe("deferredDefense", () => {
  it("not defending takes everything", () => {
    expect(deferredDefense({ defense: "none", wound: "major", success: false })).toEqual({
      wound: "major",
      wounds: ["major"],
      outcome: "taken",
      shield: false,
      poolDamage: true
    });
  });
  it("several wounds are each lowered by a block, with no shield", () => {
    expect(
      deferredDefense({ defense: "block", wound: "major", count: 2, success: true, shieldUsable: true })
    ).toMatchObject({ wounds: ["moderate", "moderate"], shield: false });
  });
  it("ignore-Armor Pool damage lands through a dodge", () => {
    expect(
      deferredDefense({ defense: "dodge", wound: "minor", success: true, ignoreArmor: true })
    ).toMatchObject({
      wounds: [],
      poolDamage: true
    });
  });
  it("the onDodge wound is taken on a successful dodge, without Pool damage", () => {
    expect(
      deferredDefense({ defense: "dodge", wound: "major", onDodge: "minor", success: true })
    ).toMatchObject({
      wounds: ["minor"],
      outcome: "avoided",
      poolDamage: false
    });
  });
  it("a stat defense avoids on success", () => {
    expect(deferredDefense({ defense: "stat", wound: "moderate", success: true })).toMatchObject({
      wound: null,
      outcome: "avoided",
      poolDamage: false
    });
  });
  it("a block reduces one step; a blocked minor is avoided, with no Pool damage", () => {
    expect(deferredDefense({ defense: "block", wound: "moderate", success: true })).toMatchObject({
      wound: "minor",
      outcome: "reduced",
      poolDamage: true
    });
    expect(deferredDefense({ defense: "block", wound: "minor", success: true })).toMatchObject({
      wound: null,
      outcome: "avoided",
      poolDamage: false
    });
  });
  it("a shield takes the wound on a success when usable, and otherwise reduces", () => {
    expect(
      deferredDefense({ defense: "shield", wound: "moderate", success: true, shieldUsable: true })
    ).toEqual({ wound: null, wounds: [], outcome: "avoided", shield: true, poolDamage: false });
    expect(
      deferredDefense({ defense: "shield", wound: "moderate", success: true, shieldUsable: false })
    ).toMatchObject({ wound: "minor", outcome: "reduced", shield: false });
    expect(
      deferredDefense({ defense: "shield", wound: "minor", success: false, shieldUsable: true })
    ).toMatchObject({ wound: "minor", outcome: "taken", shield: false });
  });
  it("Pool-only hazards follow the roll", () => {
    expect(deferredDefense({ defense: "stat", wound: null, success: false })).toMatchObject({
      wound: null,
      outcome: "taken",
      poolDamage: true
    });
    expect(deferredDefense({ defense: "dodge", wound: null, success: true })).toMatchObject({
      outcome: "avoided",
      poolDamage: false
    });
  });
});

describe("showRevealAll", () => {
  it("needs two rows waiting, ready or missing", () => {
    expect(showRevealAll(true, { ready: ["A"], missing: [] })).toBe(false);
    expect(showRevealAll(true, { ready: [], missing: ["A"] })).toBe(false);
    expect(showRevealAll(true, { ready: ["A"], missing: ["B"] })).toBe(true);
    expect(showRevealAll(true, { ready: ["A", "B"], missing: [] })).toBe(true);
  });
  it("is off when the request settles on the roll", () => {
    expect(showRevealAll(false, { ready: ["A", "B"], missing: [] })).toBe(false);
  });
});

describe("deferredDefense with a shield and ignore-Armor Pool damage", () => {
  it("the shield takes the wound but the Pool damage still lands", () => {
    expect(
      deferredDefense({
        defense: "shield",
        wound: "moderate",
        success: true,
        shieldUsable: true,
        ignoreArmor: true
      })
    ).toMatchObject({ shield: true, wounds: [], poolDamage: true });
  });
});
