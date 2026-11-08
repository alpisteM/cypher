import { describe, expect, it } from "vitest";
import { bindingHeld, SKIP_DIALOG_KEYS } from "../module/helpers/keyboard.mjs";

describe("bindingHeld", () => {
  it("is off with nothing held", () => {
    expect(bindingHeld(SKIP_DIALOG_KEYS)).toBe(false);
    expect(bindingHeld(SKIP_DIALOG_KEYS, { downKeys: new Set(), event: { shiftKey: false } })).toBe(false);
  });

  it("sees the default Shift binding from the keyboard or from a click", () => {
    expect(bindingHeld(SKIP_DIALOG_KEYS, { downKeys: new Set(["ShiftRight"]) })).toBe(true);
    expect(bindingHeld(SKIP_DIALOG_KEYS, { event: { shiftKey: true } })).toBe(true);
  });

  it("treats Meta as Control for a click", () => {
    expect(bindingHeld([{ key: "ControlLeft" }], { event: { metaKey: true } })).toBe(true);
  });

  it("needs every modifier of a rebound key", () => {
    const bindings = [{ key: "KeyQ", modifiers: ["Alt"] }];
    expect(bindingHeld(bindings, { downKeys: ["KeyQ"] })).toBe(false);
    expect(bindingHeld(bindings, { downKeys: ["KeyQ", "AltLeft"] })).toBe(true);
    expect(bindingHeld(bindings, { downKeys: ["KeyQ"], event: { altKey: true } })).toBe(true);
  });

  it("is off for an unbound action", () => {
    expect(bindingHeld([], { event: { shiftKey: true } })).toBe(false);
    expect(bindingHeld(undefined, { event: { shiftKey: true } })).toBe(false);
  });
});
