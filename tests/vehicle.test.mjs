import { describe, expect, it } from "vitest";
import { CYPHER } from "../module/config.mjs";
import {
  damageVehiclePart,
  outOfControl,
  partState,
  stateChange,
  targetableParts,
  vehicleStatus
} from "../module/rules/vehicle.mjs";

describe("CYPHER.vehicleParts", () => {
  it("lists the part kinds in book order", () => {
    expect(Object.keys(CYPHER.vehicleParts)).toEqual([
      "body",
      "control",
      "power",
      "computer",
      "weapon",
      "shields"
    ]);
  });
});

describe("partState", () => {
  it("intact, damaged, broken, destroyed", () => {
    expect(partState({ originalLevel: 4, lost: 0, excess: 0 })).toEqual({ current: 4, state: "intact" });
    expect(partState({ originalLevel: 4, lost: 2, excess: 0 })).toEqual({ current: 2, state: "damaged" });
    expect(partState({ originalLevel: 4, lost: 4, excess: 3 })).toEqual({ current: 0, state: "broken" });
    expect(partState({ originalLevel: 4, lost: 4, excess: 4 })).toEqual({ current: 0, state: "destroyed" });
  });
  it("clamps when the vehicle level drops below what was lost", () => {
    expect(partState({ originalLevel: 3, lost: 5, excess: 0 })).toEqual({ current: 0, state: "broken" });
  });
});

describe("damageVehiclePart", () => {
  const part = { originalLevel: 4, lost: 0, excess: 0 };
  it("vehicle Armor first, then the part's level (INT-26)", () => {
    expect(damageVehiclePart(part, 7, { armor: 1 })).toMatchObject({
      lost: 2,
      current: 2,
      before: "intact",
      after: "damaged",
      taken: 2
    });
  });
  it("ignoring Armor skips only the vehicle Armor", () => {
    expect(damageVehiclePart(part, 7, { armor: 1, ignoreArmor: true })).toMatchObject({
      lost: 3,
      current: 1
    });
  });
  it("damage not above Armor + level changes nothing", () => {
    expect(damageVehiclePart(part, 5, { armor: 1 })).toMatchObject({
      lost: 0,
      excess: 0,
      after: "intact",
      taken: 0
    });
    expect(damageVehiclePart(part, 0)).toMatchObject({ lost: 0, taken: 0 });
  });
  it("door example on a level 6 part: 6 → 5 → 3 → 0, then 6 more destroys it", () => {
    let p = { originalLevel: 6, lost: 0, excess: 0 };
    for (const [hit, current] of [
      [7, 5],
      [7, 3],
      [7, 0]
    ]) {
      p = { ...p, ...damageVehiclePart(p, hit) };
      expect(p.current).toBe(current);
    }
    expect(damageVehiclePart(p, 6)).toMatchObject({
      excess: 6,
      before: "broken",
      after: "destroyed",
      taken: 6
    });
  });
  it("Armor also reduces damage at level 0", () => {
    expect(damageVehiclePart({ originalLevel: 4, lost: 4, excess: 0 }, 4, { armor: 1 })).toMatchObject({
      excess: 3,
      after: "broken",
      taken: 3
    });
  });
  it("a part with its own level and a lost value above it stays at 0", () => {
    expect(damageVehiclePart({ originalLevel: 3, lost: 5, excess: 0 }, 2)).toMatchObject({
      lost: 5,
      excess: 2,
      current: 0,
      after: "broken"
    });
  });
});

describe("targetableParts", () => {
  const p = (id, kind, state = "intact") => ({ id, kind, state });
  it("only shields while a shield is not broken (INT-27)", () => {
    expect(targetableParts([p("a", "body"), p("s", "shields", "damaged")]).map(x => x.id)).toEqual(["s"]);
  });
  it("every part not destroyed once shields are broken or absent", () => {
    expect(
      targetableParts([p("a", "body"), p("s", "shields", "broken"), p("w", "weapon", "destroyed")]).map(
        x => x.id
      )
    ).toEqual(["a", "s"]);
  });
  it("empty when everything is destroyed or there are no parts", () => {
    expect(targetableParts([p("a", "body", "destroyed")])).toEqual([]);
    expect(targetableParts([])).toEqual([]);
  });
});

describe("vehicleStatus", () => {
  const p = (kind, state) => ({ kind, state });
  it("one of two controls broken hinders; all broken loses control (INT-27)", () => {
    expect(vehicleStatus([p("control", "broken"), p("control", "intact")])).toContain("controlHindered");
    expect(vehicleStatus([p("control", "broken"), p("control", "destroyed")])).toContain("controlLost");
  });
  it("vehicle destroyed only when every body is destroyed", () => {
    expect(vehicleStatus([p("body", "destroyed"), p("body", "intact")])).toEqual(["bodyBroken"]);
    expect(vehicleStatus([p("body", "destroyed"), p("body", "destroyed")])).toContain("destroyed");
    expect(vehicleStatus([p("body", "broken")])).toEqual(["bodyBroken"]);
  });
  it("power, computer, weapon, shields", () => {
    expect(
      vehicleStatus([
        p("power", "broken"),
        p("computer", "broken"),
        p("weapon", "destroyed"),
        p("shields", "broken")
      ])
    ).toEqual(expect.arrayContaining(["powerBroken", "computerBroken", "weaponBroken", "shieldsDown"]));
    expect(vehicleStatus([p("body", "damaged")])).toEqual([]);
    expect(vehicleStatus([])).toEqual([]);
  });
});

describe("stateChange", () => {
  it("body or weapon broken asks for the Might roll", () => {
    expect(stateChange("body", "damaged", "broken")).toEqual({ hint: "body.broken", mightRoll: true });
    expect(stateChange("weapon", "intact", "broken")).toEqual({ hint: "weapon.broken", mightRoll: true });
  });
  it("destroyed body: no roll (major wound by hand)", () => {
    expect(stateChange("body", "broken", "destroyed")).toEqual({ hint: "body.destroyed", mightRoll: false });
  });
  it("other kinds announce without a roll", () => {
    expect(stateChange("control", "damaged", "broken")).toEqual({ hint: "control.broken", mightRoll: false });
  });
  it("no change → null", () => {
    expect(stateChange("control", "intact", "damaged")).toBeNull();
    expect(stateChange("control", "broken", "broken")).toBeNull();
  });
});

describe("outOfControl", () => {
  const p = (kind, state) => ({ kind, state });
  it("a broken body or power source loses control", () => {
    expect(outOfControl("body", [p("body", "broken")])).toBe(true);
    expect(outOfControl("power", [p("power", "broken"), p("body", "intact")])).toBe(true);
  });
  it("a broken control only once every control is down (INT-27)", () => {
    expect(outOfControl("control", [p("control", "broken"), p("control", "intact")])).toBe(false);
    expect(outOfControl("control", [p("control", "broken"), p("control", "destroyed")])).toBe(true);
  });
  it("other kinds never", () => {
    expect(outOfControl("weapon", [p("weapon", "broken")])).toBe(false);
  });
});
