import { describe, expect, it } from "vitest";
import {
  abilityHazard,
  canFollow,
  defenseFailed,
  followUpReady,
  followUpsOf,
  rowExtras
} from "../module/rules/creature-ability.mjs";

const HIT = { wounds: { minor: 1, moderate: 0, major: 0 }, pool: 0 };
const NO_HIT = { wounds: { minor: 0, moderate: 0, major: 0 }, pool: 0 };

const row = changes => ({ pending: false, defense: "dodge", outcome: "taken", hit: HIT, ...changes });

describe("abilityHazard", () => {
  it("copies the defense into an attack's shape", () => {
    const hazard = abilityHazard({
      id: "a1",
      name: "Venom",
      defense: {
        roll: true,
        wound: "",
        count: 1,
        onDodge: "",
        ignoreArmor: true,
        level: 0,
        area: false,
        stat: "might",
        poolDamage: { stat: "speed", amount: 3 }
      }
    });
    expect(hazard).toEqual({
      id: "a1",
      name: "Venom",
      wound: "",
      count: 1,
      onDodge: null,
      ignoreArmor: true,
      level: 0,
      area: false,
      stat: "might",
      poolDamage: { stat: "speed", amount: 3 }
    });
  });
});

describe("followUpsOf", () => {
  const ability = (id, kind, roll) => ({ id, name: id.toUpperCase(), system: { kind, defense: { roll } } });

  it("keeps actions with a defense, in the attack's order, once each", () => {
    const abilities = [ability("venom", "action", true), ability("grab", "action", true)];
    expect(followUpsOf(["grab", "venom", "grab"], abilities)).toEqual([
      { id: "grab", name: "GRAB" },
      { id: "venom", name: "VENOM" }
    ]);
  });

  it("drops missing abilities, passives and actions without a defense", () => {
    const abilities = [ability("web", "action", false), ability("light", "passive", true)];
    expect(followUpsOf(["web", "light", "gone"], abilities)).toEqual([]);
    expect(canFollow({ kind: "passive", defense: { roll: true } })).toBe(false);
  });
});

describe("defenseFailed", () => {
  it("is true only for a settled row whose hazard got through in full", () => {
    expect(defenseFailed(row({ defense: "stat" }))).toBe(true);
    expect(defenseFailed(row({ outcome: "reduced" }))).toBe(false);
    expect(defenseFailed(row({ outcome: "avoided" }))).toBe(false);
  });

  it("a reduced block, a shield and a successful stat defense are not failures", () => {
    expect(defenseFailed(row({ defense: "block", outcome: "reduced" }))).toBe(false);
    expect(defenseFailed(row({ defense: "shield", outcome: "avoided", hit: null, shield: true }))).toBe(
      false
    );
    expect(defenseFailed(row({ defense: "stat", outcome: "avoided", hit: NO_HIT }))).toBe(false);
  });

  it("waits for a roll or a verdict, and ignores rows taken by someone else or undone", () => {
    expect(defenseFailed(row({ pending: true }))).toBe(false);
    expect(defenseFailed(row({ awaiting: true, outcome: null }))).toBe(false);
    expect(defenseFailed(row({ takenBy: "Ana" }))).toBe(false);
    expect(defenseFailed(row({ undone: true }))).toBe(false);
  });
});

describe("followUpReady", () => {
  it("damage: needs the hit on the sheet", () => {
    expect(followUpReady(row({}), "damage")).toBe(true);
    expect(followUpReady(row({ outcome: "reduced", defense: "block" }), "damage")).toBe(true);
    // Apply defense results off: nothing taken yet.
    expect(followUpReady(row({ hit: null }), "damage")).toBe(false);
    expect(followUpReady(row({ outcome: "avoided", hit: NO_HIT, defense: "block" }), "damage")).toBe(false);
  });

  it("touch: also a block or a failed defense with nothing taken, never a dodge", () => {
    expect(followUpReady(row({ outcome: "avoided", hit: NO_HIT, defense: "block" }), "touch")).toBe(true);
    expect(followUpReady(row({ outcome: "avoided", hit: null, defense: "shield" }), "touch")).toBe(true);
    expect(followUpReady(row({ hit: null }), "touch")).toBe(true);
    expect(followUpReady(row({ outcome: "avoided", hit: NO_HIT, defense: "dodge" }), "touch")).toBe(false);
    expect(followUpReady(row({ outcome: "reduced", hit: NO_HIT, defense: "stat" }), "touch")).toBe(false);
  });

  it("touch: a failed stat defense fires it; damage: a Pool-only hit fires it", () => {
    expect(followUpReady(row({ defense: "stat", hit: null }), "touch")).toBe(true);
    const pool = { wounds: { minor: 0, moderate: 0, major: 0 }, pool: 3 };
    expect(followUpReady(row({ defense: "stat", hit: pool }), "damage")).toBe(true);
    expect(followUpReady(row({ defense: "stat", hit: NO_HIT }), "damage")).toBe(false);
  });

  it("waits while the row is not settled", () => {
    expect(followUpReady(row({ pending: true }), "touch")).toBe(false);
    expect(followUpReady(row({ takenBy: "Ana" }), "damage")).toBe(false);
  });
});

describe("rowExtras", () => {
  const card = {
    effects: [{ id: "e1" }],
    then: [
      { id: "venom", name: "Venom" },
      { id: "grab", name: "Grab" }
    ],
    thenOn: "damage"
  };

  it("offers the effect after a failed defense and the follow-ups once the hit landed", () => {
    expect(rowExtras(row({}), card)).toEqual({ effects: true, followUps: card.then });
  });

  it("leaves out what was already done", () => {
    const done = row({ effectsApplied: true, followed: ["venom"] });
    expect(rowExtras(done, card)).toEqual({ effects: false, followUps: [{ id: "grab", name: "Grab" }] });
  });

  it("offers nothing after a successful defense, or on a card with neither", () => {
    expect(rowExtras(row({ outcome: "avoided", hit: NO_HIT }), card)).toEqual({
      effects: false,
      followUps: []
    });
    expect(rowExtras(row({}), {})).toEqual({ effects: false, followUps: [] });
  });
});
