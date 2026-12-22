import { SENTENCE_TYPES, grantedItems } from "../../documents/sentence.mjs";
import { bindKeyboardClicks } from "../../helpers/a11y.mjs";
import { stepValue } from "../../helpers/display.mjs";
import { skipRollDialog } from "../../keybindings.mjs";
import { currentLimits } from "../../settings.mjs";

const { HandlebarsApplicationMixin } = foundry.applications.api;
const { ActorSheetV2 } = foundry.applications.sheets;

/**
 * Behavior shared by the character and NPC sheets: embedded item controls and enriched text.
 * Game actions are delegated to CypherActor and CypherItem; the sheets hold no rules.
 */
export default class CypherActorSheet extends HandlebarsApplicationMixin(ActorSheetV2) {
  /** @override */
  static DEFAULT_OPTIONS = {
    // "themed" makes DocumentSheet skip its own theme class; "theme-dark" forces dark.
    classes: ["cypher", "themed", "theme-dark", "frameless", "actor"],
    form: { submitOnChange: true },
    window: {
      resizable: true,
      contentClasses: ["standard-form"],
      controls: [
        { icon: "fa-solid fa-palette", label: "CYPHER.Setting.SheetTheme.Name", action: "chooseTheme" }
      ]
    },
    actions: {
      chooseTheme: CypherActorSheet.#onChooseTheme,
      createItem: CypherActorSheet.#onCreateItem,
      editItem: CypherActorSheet.#onEditItem,
      deleteItem: CypherActorSheet.#onDeleteItem,
      rollItem: CypherActorSheet.#onRollItem,
      toggleEquipped: CypherActorSheet.#onToggleEquipped,
      step: CypherActorSheet.#onStep
    }
  };

  /** Folder with this system's templates. */
  static TEMPLATES = "systems/cypher/templates";

  /** @override */
  async _onRender(context, options) {
    await super._onRender(context, options);
    bindKeyboardClicks(this.element);
  }

  /** @override */
  async _prepareContext(options) {
    const context = await super._prepareContext(options);
    const { system } = this.actor;
    return Object.assign(context, {
      actor: this.actor,
      system,
      systemSource: this.actor._source.system,
      systemFields: system.schema.fields,
      config: CONFIG.CYPHER,
      // NPC and vehicle levels: up to 15 with really impossible tasks (p. 137).
      maxLevel: currentLimits().maxDifficulty
    });
  }

  /**
   * Enrich HTML stored on the actor for display.
   * @param {string} html
   * @returns {Promise<string>}
   */
  _enrich(html) {
    return foundry.applications.ux.TextEditor.implementation.enrichHTML(html, {
      secrets: this.actor.isOwner,
      relativeTo: this.actor
    });
  }

  /**
   * The embedded item an action targets, from the closest `data-item-id`.
   * @param {HTMLElement} target
   * @returns {Item|undefined}
   */
  _getItem(target) {
    return this.actor.items.get(target.closest("[data-item-id]")?.dataset.itemId);
  }

  /* -------------------------------------------- */
  /*  Actions                                     */
  /* -------------------------------------------- */

  /**
   * Pick the colour theme (the per-user `sheetTheme` setting) from the sheet's header menu: one button
   * per theme in CONFIG.CYPHER.sheetThemes, the current one marked.
   */
  static async #onChooseTheme() {
    const current = game.settings.get("cypher", "sheetTheme");
    const choice = await foundry.applications.api.DialogV2.wait({
      window: { title: "CYPHER.Setting.SheetTheme.Name", icon: "fa-solid fa-palette" },
      classes: ["cypher", "themed", "theme-dark"],
      content: "",
      rejectClose: false,
      buttons: Object.entries(CONFIG.CYPHER.sheetThemes).map(([key, { label }]) => ({
        action: key,
        label,
        default: key === current
      }))
    });
    if (choice && choice !== current) await game.settings.set("cypher", "sheetTheme", choice);
  }

  /**
   * Create an embedded item of the type in `data-type` and open its sheet.
   * @this {CypherActorSheet}
   * @param {PointerEvent} _event
   * @param {HTMLElement} target
   */
  static async #onCreateItem(_event, target) {
    const { type } = target.dataset;
    const cls = foundry.utils.getDocumentClass("Item");
    const item = await cls.create(
      { type, name: cls.defaultName({ type, parent: this.actor }) },
      { parent: this.actor }
    );
    item?.sheet.render({ force: true, editing: true });
  }

  /**
   * @this {CypherActorSheet}
   * @param {PointerEvent} _event
   * @param {HTMLElement} target
   */
  static #onEditItem(_event, target) {
    this._getItem(target)?.sheet.render({ force: true });
  }

  /**
   * @this {CypherActorSheet}
   * @param {PointerEvent} _event
   * @param {HTMLElement} target
   */
  static async #onDeleteItem(_event, target) {
    await this._deleteItem(this._getItem(target));
  }

  /**
   * Delete an embedded item after asking.
   * @param {Item} [item]
   */
  async _deleteItem(item) {
    if (!item) return;
    // Removing part of the character sentence also takes back what it gave.
    const sentence = this.actor.type === "character" && SENTENCE_TYPES.includes(item.type);
    if (!sentence) return item.deleteDialog();
    const granted = grantedItems(this.actor, item).map(i => `<li>${foundry.utils.escapeHTML(i.name)}</li>`);
    const confirmed = await foundry.applications.api.DialogV2.confirm({
      window: { title: "CYPHER.Sheet.RemoveSentence", icon: "fa-solid fa-trash" },
      classes: ["cypher", "themed", "theme-dark"],
      content: `<p>${game.i18n.format("CYPHER.Sheet.RemoveSentenceHint", { name: foundry.utils.escapeHTML(item.name) })}</p>
        <ul>${granted.join("")}</ul>`
    });
    if (confirmed) await this.actor.removeSentenceItem(item);
  }

  /**
   * Use a skill, ability or weapon for a task.
   * @this {CypherActorSheet}
   * @param {PointerEvent} event
   * @param {HTMLElement} target
   */
  static async #onRollItem(event, target) {
    await this._getItem(target)?.roll({ dialog: !skipRollDialog(event) });
  }

  /**
   * @this {CypherActorSheet}
   * @param {PointerEvent} _event
   * @param {HTMLElement} target
   */
  static async #onToggleEquipped(_event, target) {
    const item = this._getItem(target);
    await item?.update({ "system.equipped": !item.system.equipped });
  }

  /**
   * Nudge a number by one: `data-path` is the system path, `data-delta` 1 or -1, and the optional
   * `data-max-path` the path of its maximum. Going up stops at that maximum and going down at 0; a
   * value already above its maximum (Perfected Form, p. 227) goes down one at a time.
   * @this {CypherActorSheet}
   * @param {PointerEvent} _event
   * @param {HTMLElement} target
   */
  static async #onStep(_event, target) {
    const { path, delta, maxPath } = target.dataset;
    const step = Number(delta);
    // A value typed but not yet saved counts: read it from the input before the actor.
    const typed = this.element.querySelector(`input[name="${path}"]`)?.value;
    const parsed = typed === undefined || typed.trim() === "" ? NaN : Number(typed);
    const current = Number.isFinite(parsed) ? parsed : foundry.utils.getProperty(this.actor, path);
    const max = maxPath && step > 0 ? foundry.utils.getProperty(this.actor, maxPath) : Infinity;
    const next = stepValue(current, step, { min: 0, max });
    // A typed value already past a bound is left alone rather than pushed the other way.
    if (next === current || Math.sign(next - current) !== Math.sign(step)) return;
    await this.actor.update({ [path]: next });
  }
}
