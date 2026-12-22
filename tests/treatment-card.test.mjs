import { describe, expect, it } from "vitest";
import { healChoice, settleTreatment } from "../module/rules/recovery.mjs";

describe("healChoice", () => {
  const pending = { patient: "Actor.a", patientName: "Kira", severity: "moderate" };

  it("is null without a pending treatment", () => {
    expect(healChoice({}, true)).toBeNull();
    expect(healChoice({ treatPending: null }, true)).toBeNull();
  });

  it("is null while the task failed or awaits a verdict", () => {
    expect(healChoice({ treatPending: pending }, false)).toBeNull();
    expect(healChoice({ treatPending: pending }, null)).toBeNull();
  });

  it("gives the wound to heal on a success", () => {
    expect(healChoice({ treatPending: pending }, true)).toEqual({
      severity: "moderate",
      patientName: "Kira"
    });
  });
});

describe("settleTreatment", () => {
  const patient = { uuid: "Actor.a", name: "Kira" };
  const treatPending = { patient: "Actor.a", patientName: "Kira", severity: "major" };

  it("heals at once on a success with Apply treatment results on", () => {
    expect(settleTreatment({ apply: true, success: true, patient, severity: "major" })).toEqual({
      heal: true,
      patch: { treated: { patientName: "Kira", severity: "major" } }
    });
  });

  it("leaves the wound to the card's button with it off", () => {
    const result = settleTreatment({ apply: false, success: true, patient, severity: "major" });
    expect(result).toEqual({ heal: false, patch: { treatPending } });
  });

  it("waits for the GM's verdict when the difficulty wasn't announced", () => {
    expect(settleTreatment({ apply: true, success: null, patient, severity: "major" })).toEqual({
      heal: false,
      patch: { treatPending }
    });
  });

  it("keeps a failure on the card, so a reroll that succeeds can heal", () => {
    for (const apply of [true, false]) {
      const { heal, patch } = settleTreatment({ apply, success: false, patient, severity: "major" });
      expect(heal).toBe(false);
      expect(healChoice(patch, false)).toBeNull();
      expect(healChoice(patch, true)).toEqual({ severity: "major", patientName: "Kira" });
    }
  });
});
