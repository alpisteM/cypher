import { describe, expect, it } from "vitest";
import { healChoice } from "../module/rules/recovery.mjs";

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
