/**
 * Pure keyboard helpers (no Foundry globals), for keybindings read while a click or a macro runs.
 */

/** A copy of core `KeyboardManager.MODIFIER_CODES`, so this module stays free of Foundry globals. */
export const MODIFIER_CODES = Object.freeze({
  Alt: ["AltLeft", "AltRight"],
  Control: ["ControlLeft", "ControlRight", "MetaLeft", "MetaRight", "Meta", "OsLeft", "OsRight"],
  Shift: ["ShiftLeft", "ShiftRight"]
});

/** Default binding of "roll without the dialog": either Shift key. */
export const SKIP_DIALOG_KEYS = Object.freeze([{ key: "ShiftLeft" }, { key: "ShiftRight" }]);

/**
 * Whether one of a keybinding's bindings is held down. A binding's key counts as held when it is in
 * `downKeys` or, for a modifier key, when the event says that modifier is active (a click event knows
 * Shift even if the keyboard manager missed the key press); its modifiers must all be active.
 * @param {{key: string, modifiers?: string[]}[]} bindings
 * @param {object} state
 * @param {Set<string>|Iterable<string>} [state.downKeys]  Key codes held down (core `game.keyboard.downKeys`).
 * @param {{shiftKey?: boolean, ctrlKey?: boolean, metaKey?: boolean, altKey?: boolean}} [state.event]
 * @returns {boolean}
 */
export function bindingHeld(bindings, { downKeys = [], event } = {}) {
  const down = new Set(downKeys);
  const fromEvent = {
    Shift: !!event?.shiftKey,
    Control: !!(event?.ctrlKey || event?.metaKey),
    Alt: !!event?.altKey
  };
  const modifierActive = name => fromEvent[name] || MODIFIER_CODES[name].some(code => down.has(code));
  const keyHeld = key => {
    if (down.has(key)) return true;
    const modifier = Object.keys(MODIFIER_CODES).find(
      name => name === key || MODIFIER_CODES[name].includes(key)
    );
    return modifier ? fromEvent[modifier] : false;
  };
  return (bindings ?? []).some(
    ({ key, modifiers = [] }) => !!key && keyHeld(key) && modifiers.every(modifierActive)
  );
}
