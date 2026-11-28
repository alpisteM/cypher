/**
 * The Active Effects list the character, NPC and item sheets share: its rows, its actions and its row
 * menu, and the list of supported keys in the core effect editor.
 *
 * A sheet that shows the list spreads `EFFECT_ACTIONS` into its actions, calls `bindEffectMenu` on its
 * first render, puts `effectsContext(...)` in its context as `effects`, and exposes `effectsLocked`
 * (Play mode, or a user who cannot edit).
 */

import { RULE_CHANGE_TYPES, templateTarget } from "../rules/effects.mjs";

/** The shared list partial. */
export const EFFECTS_TEMPLATE = "systems/cypher/templates/effects/list.hbs";

/** An effect's row in the list. */
const EFFECT_ROW = "li.effect[data-effect-id]";

/**
 * Preload the list partial and give the core effect editor the supported keys. Called during init.
 */
export function registerEffects() {
  foundry.applications.handlebars.loadTemplates([EFFECTS_TEMPLATE]);
  Hooks.on("renderActiveEffectConfig", addKeyList);
  registerRuleChanges();
  registerStatuses();
}

/**
 * The rule change types (`cypher.ease`, `cypher.hinder`, `cypher.asset`, `cypher.damage`). Their handler
 * writes nothing: it collects the change into `actor.appliedRules`, which `CypherActor#rulesFor` turns
 * into task rows. Must run in init: core caches `ActiveEffect.CHANGE_TYPES` on its first read.
 */
function registerRuleChanges() {
  for (const type of RULE_CHANGE_TYPES) {
    CONFIG.ActiveEffect.changeTypes[`cypher.${type}`] = {
      label: `CYPHER.Effect.Change.${type}`,
      defaultPriority: 0,
      handler: collectRuleChange
    };
  }
}

/**
 * A rule change reaching an actor: kept for the task rows, with the effect's name and, for an item's
 * effect, the item (the `item` scope).
 * @param {Document} target
 * @param {object} change  The change, with `effect`.
 */
function collectRuleChange(target, change) {
  if (target.documentName !== "Actor") return;
  const { effect } = change;
  const parent = effect?.parent;
  target.appliedRules ??= [];
  target.appliedRules.push({
    type: change.type,
    key: change.key,
    value: change.value,
    name: effect?.name ?? "",
    effectId: effect?.id ?? null,
    itemId: parent?.documentName === "Item" ? parent.id : null
  });
}

/**
 * The special-damage conditions of the book on the token HUD. Core's stun, poison, disease and paralysis
 * take the book's names; dazed is added and hinders every task by one step (a row in the task dialog).
 * Core's dead stays as it is.
 */
function registerStatuses() {
  for (const { id, core, name, img, changes } of CONFIG.CYPHER.statusEffects) {
    if (core && CONFIG.statusEffects[core]) {
      CONFIG.statusEffects[core].name = name;
      continue;
    }
    CONFIG.statusEffects[id] = { id, name, img, ...(changes ? { system: { changes } } : {}) };
  }
}

/**
 * The effects of a document as the list shows them: Active and Inactive sections, leaving out an empty
 * one. An actor lists its own effects and the passive ones of its items; an item lists its own.
 * @param {Actor|Item} document
 * @param {object} options
 * @param {boolean} options.editable  Whether the user can change the document.
 * @param {boolean} options.locked    Play mode: the switch works, creating and deleting do not.
 * @returns {{sections: object[], empty: boolean, canCreate: boolean}}
 */
export function effectsContext(document, { editable, locked }) {
  const effects =
    document.documentName === "Actor" ? [...document.allApplicableEffects()] : [...document.effects];
  // An item's sheet says, per effect, whether it is passive or applied on use, and on whom.
  const modes = document.documentName === "Item" && editable && !locked;
  const rows = effects.map(effect => {
    const { active, reason } = effect.listState;
    const own = effect.parent === document;
    // On the item's own sheet the source is the sheet itself.
    const source = own && document.documentName === "Item" ? "" : effect.sourceLabel;
    // A turned-off effect needs no words where its switch already shows it.
    const switchShows = editable && reason === "off";
    const state = active
      ? effect.endLabel
      : switchShows
        ? ""
        : game.i18n.localize(`CYPHER.Effect.Reason.${reason}`);
    return {
      id: effect.id,
      parentId: own ? null : effect.parent.id,
      img: effect.img,
      name: effect.name,
      detail: [source, state].filter(Boolean).join(" · "),
      active,
      disabled: effect.disabled,
      // The switch cannot bring back an effect its item or its duration keeps off.
      canToggle: editable && (active || reason === "off"),
      mode: modes ? { use: !effect.transfer, other: templateTarget(effect.flags) === "other" } : null
    };
  });
  const byName = (a, b) => a.name.localeCompare(b.name, game.i18n.lang);
  const sections = [
    { label: "CYPHER.Effect.Active", rows: rows.filter(row => row.active).sort(byName) },
    { label: "CYPHER.Effect.Inactive", rows: rows.filter(row => !row.active).sort(byName) }
  ].filter(section => section.rows.length);
  return { sections, empty: !rows.length, canCreate: editable && !locked };
}

/**
 * The effect a row stands for: one of the sheet's document, or of one of its items.
 * @param {DocumentSheetV2} sheet
 * @param {HTMLElement} target  The row or an element inside it.
 * @returns {ActiveEffect|undefined}
 */
function rowEffect(sheet, target) {
  const row = target.closest(EFFECT_ROW);
  if (!row) return undefined;
  const { effectId, parentId } = row.dataset;
  const parent = parentId ? sheet.document.items?.get(parentId) : sheet.document;
  return parent?.effects.get(effectId);
}

/**
 * Create an effect on the sheet's document and open its editor. An item's effect is passive: it
 * reaches whoever holds the item.
 * @this {DocumentSheetV2}
 */
async function onCreateEffect() {
  if (this.effectsLocked) return;
  const parent = this.document;
  const cls = foundry.utils.getDocumentClass("ActiveEffect");
  const effect = await cls.create(
    {
      name: parent.documentName === "Item" ? parent.name : cls.defaultName({ parent }),
      img: parent.documentName === "Item" ? parent.img : "icons/svg/aura.svg"
    },
    { parent }
  );
  effect?.sheet.render({ force: true });
}

/**
 * Switch an effect on or off. Works in Play mode.
 * @this {DocumentSheetV2}
 * @param {PointerEvent} _event
 * @param {HTMLElement} target
 */
async function onToggleEffect(_event, target) {
  const effect = rowEffect(this, target);
  await effect?.update({ disabled: !effect.disabled });
}

/**
 * Open the row's context menu from its button, for the keyboard and touch screens.
 * @param {PointerEvent} event
 * @param {HTMLElement} target
 */
function onEffectMenu(event, target) {
  event.stopPropagation();
  const { right, bottom } = target.getBoundingClientRect();
  target
    .closest(EFFECT_ROW)
    ?.dispatchEvent(
      new PointerEvent("contextmenu", { bubbles: true, cancelable: true, clientX: right, clientY: bottom })
    );
}

/** The actions of the list, for a sheet's `DEFAULT_OPTIONS.actions`. */
export const EFFECT_ACTIONS = {
  createEffect: onCreateEffect,
  toggleEffect: onToggleEffect,
  effectMenu: onEffectMenu
};

/**
 * Give the sheet's effect rows their menu: Edit, Send to chat, Delete. The whole menu shows in Play mode
 * too; Edit and Delete only need the user to be able to edit the sheet. An effect that lives on an item
 * is edited on the item's sheet and deleted there. Call once, on the first render: the window element
 * outlives every re-render.
 * @param {DocumentSheetV2} sheet
 */
export function bindEffectMenu(sheet) {
  const effectOf = row => rowEffect(sheet, row);
  // An item effect's Applies and On selects.
  sheet.element.addEventListener("change", event => {
    const select = event.target.closest?.("select[data-effect-mode]");
    if (!select) return;
    event.stopPropagation();
    const effect = effectOf(select);
    if (!effect || !sheet.isEditable) return;
    if (select.dataset.effectMode === "applies") effect.update({ transfer: select.value === "passive" });
    else effect.setFlag("cypher", "target", select.value);
  });
  const canEdit = () => sheet.isEditable;
  new foundry.applications.ux.ContextMenu.implementation(
    sheet.element,
    EFFECT_ROW,
    [
      {
        label: "CYPHER.Effect.Edit",
        icon: '<i class="fa-solid fa-pen-to-square"></i>',
        visible: canEdit,
        onClick: (_event, row) => {
          const effect = effectOf(row);
          const own = effect?.parent === sheet.document;
          (own ? effect : effect?.parent)?.sheet.render({ force: true });
        }
      },
      {
        label: "CYPHER.Sheet.ItemToChat",
        icon: '<i class="fa-solid fa-comment"></i>',
        onClick: (_event, row) => effectOf(row)?.toChat()
      },
      {
        label: "CYPHER.Sheet.Delete",
        icon: '<i class="fa-solid fa-trash"></i>',
        visible: row => canEdit() && effectOf(row)?.parent === sheet.document,
        onClick: (_event, row) => effectOf(row)?.deleteDialog()
      }
    ],
    { jQuery: false, fixed: true }
  );
}

/**
 * The supported change keys of an effect, each with its readable name: the data paths of the actor it
 * reaches and, for a character, the rule change types' scopes.
 * @param {ActiveEffect} effect
 * @returns {{key: string, label: string}[]}
 */
export function effectKeyEntries(effect) {
  const { effectKeys } = CONFIG.CYPHER;
  const actor = effect.target?.documentName === "Actor" ? effect.target : (effect.parent?.actor ?? null);
  // An effect on an item nobody holds may end up on either kind of actor.
  const entries = actor ? [...(effectKeys[actor.type] ?? [])] : Object.values(effectKeys).flat();
  // The rule change types' scopes, for the character (NPCs roll no tasks) or an item nobody holds.
  if (!actor || actor.type === "character") {
    for (const scope of CONFIG.CYPHER.effectScopes) {
      entries.push({ key: scope, label: `CYPHER.Effect.Scope.${scope.replace(":", "-")}` });
    }
  }
  return entries.map(({ key, label, nameKey }) => ({
    key,
    label: game.i18n.format(label, { name: nameKey ? game.i18n.localize(nameKey) : "" })
  }));
}

/**
 * Offer the supported data paths on every change key of the effect editor. Any other key can still be
 * typed.
 * @param {ActiveEffectConfig} app
 * @param {HTMLElement} element
 */
function addKeyList(app, element) {
  const inputs = element.querySelectorAll('input[name$=".key"]');
  if (!inputs.length) return;
  const id = `${app.id}-cypher-effect-keys`;
  let list = element.querySelector(`datalist[id="${id}"]`);
  if (!list) {
    list = document.createElement("datalist");
    list.id = id;
    for (const { key, label } of effectKeyEntries(app.document)) {
      const option = document.createElement("option");
      option.value = key;
      option.label = label;
      list.append(option);
    }
    element.append(list);
  }
  for (const input of inputs) input.setAttribute("list", id);
}
