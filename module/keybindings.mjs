/**
 * Keybindings: roll without the task dialog, and toggle a sheet between Play and Edit.
 * (Shift+B, the Compendium Browser, is registered next to the browser in cypher.mjs.)
 */
import { SYSTEM_ID } from "./settings.mjs";
import { bindingHeld, SKIP_DIALOG_KEYS } from "./helpers/keyboard.mjs";

/** Register this system's keybindings. Called on init. */
export function registerKeybindings() {
  // Read while a roll starts (see `skipRollDialog`), so it has no handler of its own.
  game.keybindings.register(SYSTEM_ID, "skipRollDialog", {
    name: "CYPHER.Keybinding.SkipRollDialog.Name",
    hint: "CYPHER.Keybinding.SkipRollDialog.Hint",
    editable: SKIP_DIALOG_KEYS.map(binding => ({ ...binding }))
  });
  game.keybindings.register(SYSTEM_ID, "toggleSheetMode", {
    name: "CYPHER.Keybinding.ToggleSheetMode.Name",
    hint: "CYPHER.Keybinding.ToggleSheetMode.Hint",
    editable: [{ key: "KeyE", modifiers: ["Shift"] }],
    onDown: toggleFrontSheetMode
  });
}

/**
 * Whether the user holds the "roll without the dialog" key: on a sheet click, or while a hotbar macro
 * runs (a macro gets no event, so the keyboard manager's held keys decide).
 * @param {{shiftKey?: boolean, ctrlKey?: boolean, metaKey?: boolean, altKey?: boolean}} [event]
 * @returns {boolean}
 */
export function skipRollDialog(event) {
  return bindingHeld(game.keybindings.get(SYSTEM_ID, "skipRollDialog"), {
    downKeys: game.keyboard?.downKeys,
    event
  });
}

/**
 * Toggle Play / Edit on the sheet in front, when it is one of this system's sheets and shows its
 * mode toggle (it only does where the user may edit). Clicking the toggle keeps one code path.
 * @returns {boolean}  Whether the key was used.
 */
function toggleFrontSheetMode() {
  const app = ui.activeWindow;
  if (!app?.rendered || !app.document || !app.options?.classes?.includes(SYSTEM_ID)) return false;
  const toggle = app.element?.querySelector('[data-action="toggleMode"]');
  if (!toggle || toggle.disabled) return false;
  toggle.click();
  return true;
}
