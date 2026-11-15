import { effectKeyEntries } from "../../helpers/effects.mjs";

const { ActiveEffectConfig } = foundry.applications.sheets;

/** The change row template. */
const CHANGE_TEMPLATE = "systems/cypher/templates/effects/change.hbs";

/**
 * The effect editor: core's, with the changes laid out as cards (key on its own line with its readable
 * name, then type, value and priority) so every field shows at any window width.
 */
export default class CypherActiveEffectConfig extends ActiveEffectConfig {
  /** @override */
  static DEFAULT_OPTIONS = {
    classes: ["cypher", "themed", "theme-dark", "cypher-effect-config"]
  };

  /** @override */
  static PARTS = {
    ...super.PARTS,
    changes: {
      template: "systems/cypher/templates/effects/changes.hbs",
      templates: [CHANGE_TEMPLATE],
      scrollable: ["ol[data-changes]"]
    }
  };

  /**
   * The readable name of each supported key, built on the changes part's render.
   * @type {Map<string, string>}
   */
  #keyNames = new Map();

  /** @inheritDoc */
  async _preparePartContext(partId, context, options) {
    if (partId === "changes") {
      this.#keyNames = new Map(effectKeyEntries(this.document).map(({ key, label }) => [key, label]));
    }
    return super._preparePartContext(partId, context, options);
  }

  /** @override */
  async _renderChange(context) {
    const { ActiveEffect } = foundry.documents;
    const custom = ActiveEffect.CHANGE_TYPES[context.change.type]?.render;
    if (custom) return super._renderChange(context);
    // Core's preparation (paths, value as text) without its template.
    const { change, index } = context;
    if ("value" in change && typeof change.value !== "string") change.value = JSON.stringify(change.value);
    for (const field of ["key", "type", "value", "phase", "priority"]) {
      if (field in change) change[`${field}Path`] = `system.changes.${index}.${field}`;
    }
    context.changeType = ActiveEffect.CHANGE_TYPES[change.type];
    context.keyName = this.#keyNames.get(change.key) ?? "";
    context.rowId = `${this.id}-change-${index}`;
    return foundry.applications.handlebars.renderTemplate(CHANGE_TEMPLATE, context);
  }

  /** @inheritDoc */
  _onChangeForm(formConfig, event) {
    super._onChangeForm(formConfig, event);
    // The key's readable name follows what is typed or picked.
    const input = event.target;
    if (input instanceof HTMLInputElement && input.name.endsWith(".key")) {
      const name = input.closest("li")?.querySelector("[data-key-name]");
      if (name) name.textContent = this.#keyNames.get(input.value) ?? "";
    }
  }
}
