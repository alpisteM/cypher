import { describe, expect, it } from "vitest";
import { CYPHER } from "../module/config.mjs";
import {
  clampedPool,
  effectState,
  endedByRecovery,
  recoveryExpiryEvents,
  suppressionReason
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
