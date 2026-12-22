import { describe, expect, it } from "vitest";
import { CYPHER } from "../module/config.mjs";
import {
  clampedPool,
  effectRules,
  effectState,
  endedByRecovery,
  autoEffectTargets,
  recoveryExpiryEvents,
  replacedCopies,
  suppressionReason,
  templateCopy,
  templateTarget
} from "../module/rules/effects.mjs";

const TEN_MINUTES = "cypher.recovery.tenMinutes";
const ONE_HOUR = "cypher.recovery.oneHour";
const TEN_HOURS = "cypher.recovery.tenHours";

describe("recoveryExpiryEvents", () => {
  it("fires nothing for the one-action recovery", () => {
    expect(recoveryExpiryEvents("action")).toEqual([]);
  });

  it("fires the recovery's own event and those of every shorter threshold", () => {
    expect(recoveryExpiryEvents("tenMinutes")).toEqual([TEN_MINUTES]);
    expect(recoveryExpiryEvents("oneHour")).toEqual([TEN_MINUTES, ONE_HOUR]);
    expect(recoveryExpiryEvents("tenHours")).toEqual([TEN_MINUTES, ONE_HOUR, TEN_HOURS]);
  });

  it("fires nothing for an unknown key", () => {
    expect(recoveryExpiryEvents("newDay")).toEqual([]);
  });

  it("uses the events of the config table", () => {
    expect(Object.values(CYPHER.recoveryExpiry).map(entry => entry.event)).toEqual([
      TEN_MINUTES,
      ONE_HOUR,
      TEN_HOURS
    ]);
  });
});

describe("endedByRecovery", () => {
  const effects = [
    { id: "a", expiry: TEN_MINUTES, remaining: Infinity },
    { id: "b", expiry: ONE_HOUR, remaining: Infinity },
    { id: "c", expiry: TEN_HOURS, remaining: Infinity },
    { id: "d", expiry: null, remaining: Infinity },
    { id: "e", expiry: "turnEnd", remaining: 1 }
  ];
  const ids = key => endedByRecovery(effects, key).map(effect => effect.id);

  it("ends nothing on the one-action recovery", () => {
    expect(ids("action")).toEqual([]);
  });

  it("ends the effects of the recovery used and of the shorter ones", () => {
    expect(ids("tenMinutes")).toEqual(["a"]);
    expect(ids("oneHour")).toEqual(["a", "b"]);
    expect(ids("tenHours")).toEqual(["a", "b", "c"]);
  });

  it("leaves an effect whose own duration is still running", () => {
    const running = [{ id: "x", expiry: TEN_MINUTES, remaining: 3 }];
    expect(endedByRecovery(running, "tenMinutes")).toEqual([]);
    expect(endedByRecovery([{ id: "y", expiry: TEN_MINUTES, remaining: 0 }], "tenMinutes")).toHaveLength(1);
  });
});

describe("suppressionReason", () => {
  it("suppresses an unequipped weapon, armor or shield", () => {
    expect(suppressionReason({ type: "weapon", system: { equipped: false } })).toBe("unequipped");
    expect(suppressionReason({ type: "armor", system: { equipped: false } })).toBe("unequipped");
    expect(suppressionReason({ type: "weapon", system: { equipped: true } })).toBeNull();
  });

  it("suppresses a broken shield, equipped or not", () => {
    const shield = { shield: true, broken: true, equipped: true };
    expect(suppressionReason({ type: "equipment", system: shield })).toBe("broken");
    expect(suppressionReason({ type: "equipment", system: { ...shield, equipped: false } })).toBe(
      "unequipped"
    );
  });

  it("suppresses a depleted artifact", () => {
    expect(suppressionReason({ type: "artifact", system: { depleted: true } })).toBe("depleted");
    expect(suppressionReason({ type: "artifact", system: { depleted: false } })).toBeNull();
  });

  it("never suppresses a type with no equipped field", () => {
    expect(suppressionReason({ type: "ability", system: {} })).toBeNull();
    expect(suppressionReason({ type: "cypher", system: {} })).toBeNull();
    expect(suppressionReason({ type: "skill" })).toBeNull();
  });
});

describe("clampedPool", () => {
  it("stops at a lowered maximum", () => {
    expect(clampedPool({ value: 8, max: 5, sourceMax: 10 })).toBe(5);
    expect(clampedPool({ value: 3, max: 5, sourceMax: 10 })).toBe(3);
  });

  it("leaves the value alone when the maximum is as stored or raised", () => {
    expect(clampedPool({ value: 8, max: 10, sourceMax: 10 })).toBe(8);
    expect(clampedPool({ value: 8, max: 14, sourceMax: 10 })).toBe(8);
  });

  it("keeps a value stored above its maximum (Perfected Form)", () => {
    expect(clampedPool({ value: 12, max: 10, sourceMax: 10 })).toBe(12);
  });

  it("never goes below 0", () => {
    expect(clampedPool({ value: 4, max: -2, sourceMax: 10 })).toBe(0);
  });
});

describe("effectState", () => {
  it("is active when on and not suppressed", () => {
    expect(effectState({ disabled: false })).toEqual({ active: true, reason: null });
  });

  it("gives the item's reason before the switch", () => {
    expect(effectState({ disabled: true, reason: "depleted" })).toEqual({
      active: false,
      reason: "depleted"
    });
  });

  it("is inactive when ended or switched off", () => {
    expect(effectState({ disabled: false, expired: true }).reason).toBe("expired");
    expect(effectState({ disabled: true }).reason).toBe("off");
  });
});

describe("effectRules", () => {
  const change = (type, key, value = 1, extra = {}) => ({
    type: `cypher.${type}`,
    key,
    value,
    name: "Fx",
    effectId: "e1",
    ...extra
  });
  const attack = { kind: "attack", stat: "might", melee: true, itemId: "sword" };

  it("turns each change type into its field", () => {
    const rows = effectRules(
      [change("ease", "all", 2), change("hinder", "all"), change("asset", "all"), change("damage", "all", 3)],
      attack
    );
    expect(rows.map(r => [r.ease, r.hinder, r.assets, r.damage ?? 0])).toEqual([
      [2, 0, 0, 0],
      [0, 1, 0, 0],
      [0, 0, 1, 0],
      [0, 0, 0, 3]
    ]);
    expect(rows.every(r => r.checked && r.key === "effect" && r.source === "Fx")).toBe(true);
    expect(rows[0].reason).toBe("CYPHER.Rule.Effect.Ease");
  });

  it("keeps damage to attacks", () => {
    expect(effectRules([change("damage", "all", 2)], { kind: "stat", stat: "might" })).toEqual([]);
  });

  it("skips other change types, empty keys and values that are not positive whole numbers", () => {
    const rows = effectRules(
      [
        { type: "add", key: "all", value: 1 },
        change("ease", ""),
        change("ease", "all", 0),
        change("ease", "all", "x")
      ],
      attack
    );
    expect(rows).toEqual([]);
  });

  it("limits a stat scope to that stat", () => {
    const [row] = effectRules([change("ease", "Speed")], { kind: "stat", stat: "might" });
    expect(row.stats).toEqual(["speed"]);
    expect(row.checked).toBe(true);
  });

  it("matches defense:block and defense:dodge only on that defense", () => {
    const dodge = { kind: "defense", stat: "speed", defense: "dodge" };
    const block = { kind: "defense", stat: "might", defense: "block" };
    const poison = { kind: "defense", stat: "might", defense: null };
    expect(effectRules([change("ease", "defense:dodge")], dodge)).toHaveLength(1);
    expect(effectRules([change("ease", "defense:dodge")], block)).toEqual([]);
    expect(effectRules([change("ease", "defense:block")], block)[0].stats).toBeNull();
    expect(effectRules([change("ease", "defense:block")], poison)).toEqual([]);
    expect(effectRules([change("ease", "defense:block")], { kind: "stat", stat: "might" })).toEqual([]);
  });

  it("matches defense, defense:<stat>, initiative and the attack scopes", () => {
    const defense = { kind: "defense", stat: "speed", defense: "dodge" };
    expect(effectRules([change("ease", "defense"), change("ease", "defense:speed")], defense)).toHaveLength(
      2
    );
    expect(effectRules([change("ease", "defense:might")], defense)[0].stats).toEqual(["might"]);
    expect(effectRules([change("ease", "attack")], defense)).toEqual([]);
    expect(effectRules([change("ease", "attack:ranged")], { kind: "attack", stat: "speed" })).toEqual([]);
    expect(effectRules([change("ease", "initiative")], { kind: "initiative", stat: "speed" })).toHaveLength(
      1
    );
    expect(
      effectRules([change("ease", "attack:melee"), change("ease", "attack:ranged")], attack)
    ).toHaveLength(1);
    const ranged = { ...attack, melee: false };
    expect(effectRules([change("ease", "attack:ranged")], ranged)).toHaveLength(1);
  });

  it("matches an ability that attacks as an attack, and never as a weapon's", () => {
    const blast = { kind: "ability", attack: true, stat: "intellect", itemId: "blast" };
    const fits = (type, scope, context) => effectRules([change(type, scope)], context).length === 1;
    expect(fits("damage", "attack", blast)).toBe(true);
    expect(fits("damage", "attack:ability", blast)).toBe(true);
    for (const scope of ["attack:melee", "attack:ranged", "attack:light", "attack:unarmed"])
      expect(fits("ease", scope, blast)).toBe(false);
    expect(fits("ease", "attack:ability", attack)).toBe(false);
    // An ability that doesn't attack, and an attack that deals no damage.
    expect(fits("ease", "attack:ability", { ...blast, attack: false })).toBe(false);
    expect(fits("damage", "attack", { ...blast, noDamage: true })).toBe(false);
    expect(fits("ease", "attack", { ...blast, noDamage: true })).toBe(true);
  });

  it("matches an attack scope against the weight, range and families of the weapon used", () => {
    const axe = { ...attack, weight: "medium", families: ["axe", "bladed"] };
    const dagger = { ...attack, weight: "light", families: ["knife", "bladed", "thrown"] };
    const bow = { ...attack, stat: "speed", melee: false, weight: "medium", families: ["bow", "projectile"] };
    const rows = (key, context) => effectRules([change("damage", key)], context);
    expect(rows("attack:axe", axe)[0]).toMatchObject({ damage: 1, checked: true });
    expect(rows("attack:axe", dagger)).toEqual([]);
    expect(rows("attack:light:melee", dagger)).toHaveLength(1);
    expect(rows("attack:light:melee", axe)).toEqual([]);
    expect(rows("attack:projectile:ranged", bow)).toHaveLength(1);
    expect(rows("attack:projectile:ranged", axe)).toEqual([]);
    expect(rows("attack:heavy", { ...attack, weight: "heavy" })).toHaveLength(1);
    // A weapon with no families (made by hand before families existed) fits no family scope.
    expect(rows("attack:bladed", attack)).toEqual([]);
    // An unknown condition never fits; outside attacks nothing fits.
    expect(rows("attack:whip", axe)).toEqual([]);
    expect(effectRules([change("ease", "attack:axe")], { kind: "stat", stat: "might" })).toEqual([]);
  });

  it("offers a thrown-weapon scope unticked, since the roll cannot tell a throw", () => {
    const dagger = { ...attack, weight: "light", families: ["knife", "thrown"] };
    expect(effectRules([change("damage", "attack:light:thrown")], dagger)[0].checked).toBe(false);
    expect(effectRules([change("damage", "attack:light:thrown")], { ...dagger, weight: "medium" })).toEqual(
      []
    );
  });

  it("matches the item scope only on rolls made with the item that holds the effect", () => {
    const fx = change("ease", "item", 1, { itemId: "sword" });
    expect(effectRules([fx], attack)).toHaveLength(1);
    expect(effectRules([fx], { ...attack, itemId: "axe" })).toEqual([]);
    expect(effectRules([change("ease", "item")], attack)).toEqual([]);
  });

  it("ticks a tag that names the picked skill and offers any other tag unticked", () => {
    const tag = change("ease", "Climbing");
    expect(effectRules([tag], { kind: "skill", stat: "might", skillName: "climbing" })[0].checked).toBe(true);
    const [row] = effectRules([tag], { kind: "stat", stat: "might" });
    expect(row.checked).toBe(false);
    expect(row.stats).toBeNull();
  });
});

describe("templateTarget", () => {
  it("is yourself unless the template names another creature", () => {
    expect(templateTarget({})).toBe("self");
    expect(templateTarget(undefined)).toBe("self");
    expect(templateTarget({ cypher: { target: "other" } })).toBe("other");
    expect(templateTarget({ cypher: { target: "anything" } })).toBe("self");
  });
});

describe("templateCopy", () => {
  const template = {
    _id: "tpl1",
    name: "Muscles",
    transfer: false,
    disabled: true,
    changes: [{ type: "cypher.ease", key: "might", value: "1" }],
    flags: { cypher: { target: "other" }, core: { x: 1 } }
  };

  it("points at the item and the template, and keeps the item's name", () => {
    const copy = templateCopy(template, { uuid: "Actor.a.Item.i", name: "Pill" });
    expect(copy).not.toHaveProperty("_id");
    expect(copy.origin).toBe("Actor.a.Item.i");
    expect(copy.transfer).toBe(false);
    expect(copy.disabled).toBe(false);
    expect(copy.flags.cypher).toEqual({ template: "tpl1", sourceName: "Pill" });
    expect(copy.flags.core).toEqual({ x: 1 });
    expect(copy.changes).toEqual(template.changes);
  });

  it("does not change the template", () => {
    const copy = templateCopy(template, { uuid: "u", name: "n" });
    copy.changes[0].value = "9";
    expect(template.changes[0].value).toBe("1");
    expect(template.flags.cypher.target).toBe("other");
  });
});

describe("replacedCopies", () => {
  it("finds earlier copies of the same template from the same item", () => {
    const effects = [
      { id: "a", origin: "I1", template: "t1" },
      { id: "b", origin: "I1", template: "t2" },
      { id: "c", origin: "I2", template: "t1" },
      { id: "d", origin: null, template: null }
    ];
    expect(replacedCopies(effects, { origin: "I1", template: "t1" })).toEqual(["a"]);
  });
});

describe("autoEffectTargets", () => {
  const base = { enabled: true, success: true, rolled: true, applied: false, targets: ["T1", "T2"] };

  it("applies to the stored targets once the success is known", () => {
    expect(autoEffectTargets(base)).toEqual(["T1", "T2"]);
    expect(autoEffectTargets({ ...base, success: null })).toEqual([]);
    expect(autoEffectTargets({ ...base, success: false })).toEqual([]);
  });

  it("applies at once when the use rolls nothing", () => {
    expect(autoEffectTargets({ ...base, rolled: false, success: null })).toEqual(["T1", "T2"]);
  });

  it("does nothing when off or already applied", () => {
    expect(autoEffectTargets({ ...base, enabled: false })).toEqual([]);
    expect(autoEffectTargets({ ...base, applied: true })).toEqual([]);
  });
});
