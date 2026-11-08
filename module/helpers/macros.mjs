/**
 * Pure helpers for hotbar macros: which drops become a system macro, the macro commands and the
 * Pool drag data. No Foundry globals, so the tests can import it.
 */

/** Drag data type of a Pool roll button. */
export const POOL_DRAG_TYPE = "CypherPool";

/** Core icons for the Pool macros, one per stat. */
export const POOL_MACRO_ICONS = Object.freeze({
  might: "icons/svg/sword.svg",
  speed: "icons/svg/wingfoot.svg",
  intellect: "icons/svg/book.svg"
});

/** What a macro does with each item type it handles. */
const ITEM_ACTIONS = Object.freeze({
  skill: "roll",
  weapon: "roll",
  ability: "roll",
  cypher: "useConfirm",
  artifact: "use"
});

/**
 * What a hotbar macro does with a dropped item, or null to leave the drop to core (sheet toggle).
 * Only items on a character the user owns, not on a token actor, get a system macro.
 * @param {object} item
 * @param {string} item.itemType     The item's type.
 * @param {string} [item.actorType]  Its parent actor's type, if any.
 * @param {boolean} [item.isToken]   Whether the parent is a synthetic token actor.
 * @param {boolean} [item.isOwner]   Whether the user owns the parent.
 * @param {boolean} [item.usable]    For an ability: whether it can be used (see `abilityIsUsable`).
 * @returns {"roll"|"use"|"useConfirm"|null}
 */
export function macroAction({ itemType, actorType, isToken, isOwner, usable }) {
  if (actorType !== "character" || isToken || !isOwner) return null;
  if (itemType === "ability" && !usable) return null;
  return ITEM_ACTIONS[itemType] ?? null;
}

/**
 * The command of an item macro.
 * @param {string} uuid
 * @returns {string}
 */
export function itemMacroCommand(uuid) {
  return `await cypher.macros.rollItem(${JSON.stringify(uuid)});`;
}

/**
 * The command of a Pool macro.
 * @param {string} actorUuid
 * @param {string} stat
 * @returns {string}
 */
export function poolMacroCommand(actorUuid, stat) {
  return `await cypher.macros.rollPool(${JSON.stringify(actorUuid)}, ${JSON.stringify(stat)});`;
}

/**
 * The drag data of a Pool roll button.
 * @param {string} actorUuid
 * @param {string} stat
 * @returns {{type: string, actorUuid: string, stat: string}}
 */
export function poolDragData(actorUuid, stat) {
  return { type: POOL_DRAG_TYPE, actorUuid, stat };
}

/**
 * An existing script macro by the same author with the same command, to reuse instead of a new one.
 * @param {Iterable<{command: string, type: string, author: object|string}>} macros
 * @param {object} options
 * @param {string} options.command
 * @param {string} options.authorId
 * @returns {object|undefined}
 */
export function findReusableMacro(macros, { command, authorId }) {
  for (const macro of macros) {
    const author = macro.author?.id ?? macro.author;
    if (macro.type === "script" && macro.command === command && author === authorId) return macro;
  }
  return undefined;
}
