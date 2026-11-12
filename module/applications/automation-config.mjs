import { AUTOMATION_KEYS, levelPreset } from "../rules/automation.mjs";
import { SYSTEM_ID, automation } from "../settings.mjs";

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;

/**
 * GM settings menu: which side effects the system writes on its own. With a group off, the card or the
 * sheet shows the result and a button that applies it. Turn all on / off only set the checkboxes; Save
 * writes them.
 */
export default class AutomationConfig extends HandlebarsApplicationMixin(ApplicationV2) {
  /** @override */
  static DEFAULT_OPTIONS = {
    id: "cypher-automation",
    tag: "form",
    classes: ["cypher", "themed", "theme-dark", "automation-config"],
    window: { title: "CYPHER.Setting.Automation.Name", icon: "fa-solid fa-gears" },
    position: { width: 520 },
    form: { handler: AutomationConfig.#onSubmit, closeOnSubmit: true },
    actions: {
      allOn: AutomationConfig.#onAll,
      allOff: AutomationConfig.#onAll
    }
  };

  /** @override */
  static PARTS = {
    form: { template: "systems/cypher/templates/apps/automation.hbs" },
    footer: { template: "templates/generic/form-footer.hbs" }
  };

  /** @override */
  async _prepareContext(options) {
    const context = await super._prepareContext(options);
    return Object.assign(context, {
      groups: AUTOMATION_KEYS.map(key => ({
        key,
        label: CONFIG.CYPHER.automation[key].label,
        hint: CONFIG.CYPHER.automation[key].hint,
        enabled: automation(key)
      })),
      buttons: [{ type: "submit", icon: "fa-solid fa-floppy-disk", label: "SETTINGS.Save" }]
    });
  }

  /**
   * Set every checkbox on or off.
   * @this {AutomationConfig}
   * @param {PointerEvent} _event
   * @param {HTMLElement} target
   */
  static #onAll(_event, target) {
    const values = levelPreset(target.dataset.action === "allOn" ? "automated" : "assisted");
    for (const input of this.element.querySelectorAll("input[data-group]")) {
      input.checked = values[input.dataset.group];
    }
  }

  /**
   * Store the ticked groups.
   * @this {AutomationConfig}
   * @param {SubmitEvent} _event
   * @param {HTMLFormElement} form
   */
  static async #onSubmit(_event, form) {
    for (const input of form.querySelectorAll("input[data-group]")) {
      const key = input.dataset.group;
      if (automation(key) !== input.checked) {
        await game.settings.set(SYSTEM_ID, `automation.${key}`, input.checked);
      }
    }
  }
}
