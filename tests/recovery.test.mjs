import { describe, expect, it } from "vitest";
import {
  healingSkill,
  allocationLeft,
  canRerollRecovery,
  distributeRecovery,
  nextRecovery,
  unusedRecoveries,
  placeRecovery,
  rally,
  rallyCost,
  recoveryFormula,
  recoveryPoints,
  recoveryRoom,
  rerollRecovery,
  restChoice,
  restWounds,
  settleRecovery,
  soleAllocation,
  treatment
} from "../module/rules/recovery.mjs";

const pools = (might, speed, intellect, max = 10) => ({
  might: { value: might, max },
  speed: { value: speed, max },
  intellect: { value: intellect, max }
});

const track = (minor, moderate, major) => ({
  minor: { value: minor, max: 3 },
  moderate: { value: moderate, max: 3 },
  major: { value: major, max: 3 }
});

describe("placeRecovery", () => {
  it("waits for a choice when several Pools have room", () => {
    const result = placeRecovery(pools(5, 5, 10), 4);
    expect(result).toMatchObject({ pending: 4, lost: 0 });
    expect(result.restored).toEqual({ might: 0, speed: 0, intellect: 0 });
  });

  it("places the points on its own when only one Pool has room", () => {
    const result = placeRecovery(pools(10, 7, 10), 2);
    expect(result).toMatchObject({ pending: 0, lost: 0 });
    expect(result.restored.speed).toBe(2);
  });

  it("loses what the only open Pool can't take", () => {
    const result = placeRecovery(pools(10, 8, 10), 5);
    expect(result).toMatchObject({ pending: 0, lost: 3 });
    expect(result.pools.speed.value).toBe(10);
  });

  it("loses every point when the Pools are full", () => {
    expect(placeRecovery(pools(10, 10, 10), 5)).toMatchObject({ pending: 0, lost: 5 });
  });

  it("keeps only what still fits when there is less room than points", () => {
    expect(placeRecovery(pools(9, 9, 10), 5)).toMatchObject({ pending: 2, lost: 3 });
  });

  it("applies the player's allocation", () => {
    const result = placeRecovery(pools(5, 5, 5), 5, { might: 2, intellect: 3 });
    expect(result.restored).toEqual({ might: 2, speed: 0, intellect: 3 });
    expect(result).toMatchObject({ pending: 0, lost: 0 });
  });

  it("keeps pending what an allocation left out, while there is room", () => {
    expect(placeRecovery(pools(5, 5, 5), 5, { might: 2 })).toMatchObject({ pending: 3, lost: 0 });
  });

  it("does not place more than is pending, whatever the allocation says", () => {
    const result = placeRecovery(pools(0, 0, 0), 2, { might: 9 });
    expect(result.restored.might).toBe(2);
    expect(result.pending).toBe(0);
  });

  it("doesn't count a Pool above its maximum as room", () => {
    const above = {
      might: { value: 14, max: 11 },
      speed: { value: 9, max: 10 },
      intellect: { value: 10, max: 10 }
    };
    expect(recoveryRoom(above)).toBe(1);
    expect(soleAllocation(above, 1)).toEqual({ speed: 1 });
  });
});

describe("allocationLeft", () => {
  it("counts down to zero", () => {
    expect(allocationLeft(pools(5, 5, 5), 5, { might: 2, speed: 0, intellect: 0 })).toBe(3);
    expect(allocationLeft(pools(5, 5, 5), 5, { might: 2, speed: 3, intellect: 0 })).toBe(0);
  });

  it("goes negative when too many are chosen", () => {
    expect(allocationLeft(pools(5, 5, 5), 2, { might: 3 })).toBe(-1);
  });

  it("asks only for what fits", () => {
    expect(allocationLeft(pools(9, 9, 10), 5, { might: 1, speed: 1 })).toBe(0);
  });
});

describe("rerollRecovery", () => {
  it("keeps the best die and gives the difference", () => {
    expect(rerollRecovery({ dice: [2, 5], tier: 1, points: 3 })).toEqual({ die: 5, points: 6, extra: 3 });
  });

  it("gives nothing for a worse die", () => {
    expect(rerollRecovery({ dice: [4, 1], tier: 2, bonus: 2, points: 8 })).toEqual({
      die: 4,
      points: 8,
      extra: 0
    });
  });

  it("can't improve once a 6 was rolled", () => {
    expect(canRerollRecovery([3, 5])).toBe(true);
    expect(canRerollRecovery([3, 6])).toBe(false);
  });
});

describe("recoveryPoints", () => {
  it("is 1d6 + tier + bonus", () => {
    expect(recoveryPoints(4, 1)).toBe(5);
    expect(recoveryPoints(4, 2, 2)).toBe(8);
  });
});

describe("unusedRecoveries", () => {
  it("lists the recoveries left, in order", () => {
    expect(unusedRecoveries({ action: true, oneHour: true })).toEqual(["tenMinutes", "tenHours"]);
  });
  it("is empty when all were used", () => {
    expect(unusedRecoveries({ action: true, tenMinutes: true, oneHour: true, tenHours: true })).toEqual([]);
  });
});

describe("nextRecovery", () => {
  it("returns the first unused recovery in order", () => {
    expect(nextRecovery({})).toBe("action");
    expect(nextRecovery({ action: true, tenMinutes: true })).toBe("oneHour");
    expect(nextRecovery({ action: true, tenMinutes: true, oneHour: true, tenHours: true })).toBeNull();
  });
});

describe("distributeRecovery", () => {
  it("applies an explicit allocation, capped by maximum and points", () => {
    const result = distributeRecovery(pools(4, 8, 10), 5, { might: 3, speed: 4 });
    expect(result.restored).toEqual({ might: 3, speed: 2, intellect: 0 });
    expect(result.pools.might.value).toBe(7);
    expect(result.leftover).toBe(0);
  });

  it("without an allocation, gives each point to the Pool missing the most", () => {
    const result = distributeRecovery(pools(4, 8, 10), 5);
    expect(result.restored).toEqual({ might: 5, speed: 0, intellect: 0 });
    expect(distributeRecovery(pools(4, 8, 10), 6).restored).toEqual({ might: 5, speed: 1, intellect: 0 });
  });

  it("keeps leftover points when every Pool is full", () => {
    expect(distributeRecovery(pools(9, 10, 10), 4).leftover).toBe(3);
  });

  it("does not modify the input", () => {
    const input = pools(4, 8, 10);
    distributeRecovery(input, 5);
    expect(input.might.value).toBe(4);
  });
});

describe("restChoice", () => {
  it("needs the player only when a long rest could remove either moderate or minor wounds", () => {
    expect(restChoice("oneHour", track(2, 1, 0))).toBeNull();
    expect(restChoice("tenHours", track(1, 1, 1))).toBeNull();
  });

  it("picks the only option that removes something", () => {
    expect(restChoice("oneHour", track(2, 0, 0))).toBe("minor");
    expect(restChoice("tenHours", track(0, 2, 1))).toBe("moderate");
    expect(restChoice("tenMinutes", track(2, 2, 0))).toBe("moderate");
  });
});

describe("restWounds", () => {
  it("removes all minor wounds on a ten-minute rest", () => {
    expect(restWounds("tenMinutes", track(3, 2, 1))).toEqual(track(0, 2, 1));
  });

  it("removes one moderate or all minor wounds on a one-hour rest", () => {
    expect(restWounds("oneHour", track(3, 2, 1))).toEqual(track(3, 1, 1));
    expect(restWounds("oneHour", track(3, 2, 1), { choice: "minor" })).toEqual(track(0, 2, 1));
  });

  it("removes all moderate wounds and, on a successful Might task, one major on a ten-hour rest", () => {
    expect(restWounds("tenHours", track(3, 2, 2))).toEqual(track(3, 0, 2));
    expect(restWounds("tenHours", track(3, 2, 2), { majorSuccess: true })).toEqual(track(3, 0, 1));
    expect(restWounds("tenHours", track(3, 2, 2), { choice: "minor" })).toEqual(track(0, 1, 2));
  });

  it("removes nothing on a one-action recovery", () => {
    expect(restWounds("action", track(3, 2, 1))).toEqual(track(3, 2, 1));
  });
});

describe("rally", () => {
  it("costs 2 Might for minor and 5 for moderate wounds", () => {
    expect(rallyCost("minor")).toBe(2);
    expect(rallyCost("moderate")).toBe(5);
  });

  it("can't rally major wounds outside superheroic games", () => {
    expect(rallyCost("major")).toBeNull();
    expect(rallyCost("major", { majorRally: true })).toBe(10);
    expect(rally(12, track(0, 0, 1), "major")).toEqual({ ok: false, reason: "cannotRally" });
  });

  it("spends Might and removes one wound", () => {
    expect(rally(6, track(2, 1, 0), "moderate")).toEqual({
      ok: true,
      might: 1,
      wounds: track(2, 0, 0),
      cost: 5
    });
  });

  it("fails without the wound or enough Might", () => {
    expect(rally(6, track(0, 0, 0), "minor")).toEqual({ ok: false, reason: "noWound" });
    expect(rally(4, track(0, 1, 0), "moderate")).toEqual({ ok: false, reason: "notEnoughMight" });
  });
});

describe("healingSkill", () => {
  const named = (...names) => names.map(name => ({ name }));

  it.each(["Healing", "Self-healing", "Cura", "Curar", "Primeiros socorros e cura", "Curandeiro"])(
    "finds %s by name",
    name => expect(healingSkill(named("Climbing", name))?.name).toBe(name)
  );

  it.each(["Health lore", "Procurar", "Curadoria", "Segurança"])("ignores %s", name =>
    expect(healingSkill(named(name))).toBeNull()
  );

  it("prefers the compendium's skill, whatever its name", () => {
    const renamed = { name: "Field medicine", key: "skill/healing" };
    expect(healingSkill([{ name: "Healing plants" }, renamed])).toBe(renamed);
  });

  it("is null without skills", () => expect(healingSkill([])).toBeNull());
});

describe("treatment", () => {
  it("has difficulty 0/3/6 and genre-dependent times", () => {
    expect(treatment("minor")).toEqual({ difficulty: 0, time: "oneMinute" });
    expect(treatment("major", "realWorld")).toEqual({ difficulty: 6, time: "oneWeek" });
    expect(treatment("moderate", "superhero")).toEqual({ difficulty: 3, time: "oneMinute" });
    expect(treatment("moderate", "unknown").time).toBe("tenMinutes");
  });

  it("uses the optional Action times whatever the genre (p. 35)", () => {
    const action = { actionTreatment: true };
    expect(treatment("minor", "realWorld", action)).toEqual({ difficulty: 0, time: "lastAction" });
    expect(treatment("moderate", "standard", action).time).toBe("oneMinute");
    expect(treatment("major", "epicFantasy", action)).toEqual({ difficulty: 6, time: "tenMinutes" });
  });
});

describe("recoveryFormula", () => {
  it("is 1d6 + tier", () => expect(recoveryFormula(1)).toBe("1d6+1"));
  it("adds the bonus", () => expect(recoveryFormula(2, 2)).toBe("1d6+4"));
  it("drops a zero modifier", () => expect(recoveryFormula(0)).toBe("1d6"));
  it("shows a negative modifier", () => expect(recoveryFormula(1, -3)).toBe("1d6-2"));
});

describe("settleRecovery", () => {
  it("places the points in the Pools it is given, keeping the Effort already spent", () => {
    // 10 Might before the rest's Might task, 7 after its Effort: 2 points don't bring back all 3.
    const result = settleRecovery({
      key: "tenHours",
      points: 2,
      pools: pools(7, 10, 10),
      wounds: track(0, 2, 1),
      majorSuccess: true
    });
    expect(result.pools.might.value).toBe(9);
    expect(result.restored.might).toBe(2);
    expect(result.wounds).toEqual(track(0, 0, 0));
    expect(result.removed).toEqual({ minor: 0, moderate: 2, major: 1 });
    expect(result.superheroics).toBeNull();
  });

  it("places the Superheroics points first (INT-31)", () => {
    const result = settleRecovery({
      key: "action",
      points: 3,
      pools: pools(5, 10, 10),
      wounds: track(1, 0, 0),
      superhero: { rank: 2, pool: "might" }
    });
    expect(result.pools.might.value).toBe(10);
    expect(result.superheroics).toEqual({ stat: "might", points: 2, restored: 2, lost: 0 });
    expect(result.removed.minor).toBe(0);
  });

  it("follows the choice and the allocation of the card", () => {
    const result = settleRecovery({
      key: "oneHour",
      points: 4,
      pools: pools(5, 5, 10),
      wounds: track(2, 1, 0),
      allocation: { might: 1, speed: 3 },
      choice: "minor"
    });
    expect(result.restored).toMatchObject({ might: 1, speed: 3 });
    expect(result.removed).toEqual({ minor: 2, moderate: 0, major: 0 });
  });
});
