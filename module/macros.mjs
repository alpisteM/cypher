/**
 * Hotbar macros: dropping a character's usable ability, weapon, skill, cypher or artifact, or a
 * Pool roll button, on the hotbar makes a script macro that does what the sheet click does.
 * Every other drop keeps core's sheet toggle.
 */
import { CYPHER } from "./config.mjs";
import { abilityIsUsable } from "./helpers/display.mjs";
import { skipRollDialog } from "./keybindings.mjs";
import {
  POOL_DRAG_TYPE,
  POOL_MACRO_ICONS,
  findReusableMacro,
  itemMacroCommand,
  macroAction,
  poolMacroCommand
} from "./helpers/macros.mjs";

/**
 * What a macro does with this item (see `macroAction`).
 * @param {Item} item
 * @returns {"roll"|"use"|"useConfirm"|null}
 */
function actionFor(item) {
  const actor = item.actor;
  return macroAction({
    itemType: item.type,
    actorType: actor?.type,
    isToken: !!actor?.isToken,
    isOwner: !!actor?.isOwner,
    usable: item.type === "ability" && abilityIsUsable(item.system)
  });
}

/**
 * Show a localized warning and return null.
 * @param {string} key
 * @returns {null}
 */
function warn(key) {
  ui.notifications.warn(key, { localize: true });
  return null;
}

/**
 * Run an item macro: roll, or use a cypher (with confirmation) or an artifact.
 * @param {string} uuid  The item's UUID.
 * @returns {Promise<unknown|null>}
 */
export async function rollItem(uuid) {
  const item = await fromUuid(uuid);
  if (!(item instanceof Item) || item.actor?.type !== "character") return warn("CYPHER.Macro.ItemMissing");
  if (!item.actor.isOwner) return warn("CYPHER.Macro.NotOwner");
  switch (actionFor(item)) {
    case "roll":
      return item.roll({ dialog: !skipRollDialog() });
    case "useConfirm":
      return item.confirmUse();
    case "use":
      return item.use();
    default:
      return warn("CYPHER.Warning.notRollable");
  }
}

/**
 * Run a Pool macro: the task dialog on that Pool.
 * @param {string} actorUuid
 * @param {string} stat
 * @returns {Promise<unknown|null>}
 */
export async function rollPool(actorUuid, stat) {
  const actor = await fromUuid(actorUuid);
  if (!(actor instanceof Actor) || actor.type !== "character") return warn("CYPHER.Macro.ActorMissing");
  if (!actor.isOwner) return warn("CYPHER.Macro.NotOwner");
  if (!(stat in CYPHER.stats)) return warn("CYPHER.Warning.notRollable");
  return actor.rollTask({ stat, dialog: !skipRollDialog() });
}

/**
 * Reuse the user's macro with the same command or create one, then put it in the slot.
 * @param {{name: string, img: string, command: string}} data
 * @param {string} slot
 */
async function assignMacro({ name, img, command }, slot) {
  try {
    const macro =
      findReusableMacro(game.macros, { command, authorId: game.user.id }) ??
      (await CONFIG.Macro.documentClass.create({ name, type: "script", img, command }));
    if (macro) await game.user.assignHotbarMacro(macro, slot);
  } catch (error) {
    ui.notifications.warn("CYPHER.Macro.CreateFailed", { localize: true });
    console.error(error);
  }
}

/**
 * The macro for a drop, or null to leave it to core. Synchronous, since the hook must return
 * false before core handles the drop.
 * @param {object} data  Drag data.
 * @returns {{name: string, img: string, command: string}|null}
 */
function macroForDrop(data) {
  if (data?.type === POOL_DRAG_TYPE) {
    const actor = fromUuidSync(data.actorUuid);
    if (!(actor instanceof Actor) || actor.type !== "character" || actor.isToken || !actor.isOwner)
      return null;
    if (!(data.stat in CYPHER.stats)) return null;
    return {
      name: game.i18n.format("CYPHER.Macro.Name", {
        actor: actor.name,
        label: game.i18n.localize(CYPHER.stats[data.stat])
      }),
      img: POOL_MACRO_ICONS[data.stat],
      command: poolMacroCommand(actor.uuid, data.stat)
    };
  }
  if (data?.type === "Item" && data.uuid) {
    const item = fromUuidSync(data.uuid);
    if (!(item instanceof Item) || !actionFor(item)) return null;
    return {
      name: game.i18n.format("CYPHER.Macro.Name", { actor: item.actor.name, label: item.name }),
      img: item.img,
      command: itemMacroCommand(item.uuid)
    };
  }
  return null;
}

/**
 * The `hotbarDrop` hook.
 * @param {Hotbar} _hotbar
 * @param {object} data
 * @param {string} slot
 * @returns {false|void}
 */
function onHotbarDrop(_hotbar, data, slot) {
  const macro = macroForDrop(data);
  if (!macro) return;
  void assignMacro(macro, slot);
  return false;
}

/** Register the hotbar hook. */
export function registerMacros() {
  Hooks.on("hotbarDrop", onHotbarDrop);
}
