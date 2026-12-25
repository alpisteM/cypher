import { AUTOMATION_KEYS, AUTOMATION_SECTIONS, automationLevel, levelPreset } from "../rules/automation.mjs";
import { SYSTEM_ID, automation } from "../settings.mjs";
import { SAVE_BUTTONS, WINDOW } from "./dialogs.mjs";

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;

/** The levels the menu offers. Custom is derived (the groups match neither) and is never picked. */
const LEVELS = ["manual", "assisted", "automated"];

/**
 * GM settings menu: which side effects the system writes on its own. A level (Manual, Assisted or Automated) sets
 * every group at once; the groups can then be changed one by one, which shows Custom. Save writes them.
 */
export default class AutomationConfig extends HandlebarsApplicationMixin(ApplicationV2) {
  /** @override */
  static DEFAULT_OPTIONS = {
    id: "cypher-automation",
    tag: "form",
    classes: [...WINDOW, "automation-config"],
    window: { title: "CYPHER.Setting.Automation.Name", icon: "fa-solid fa-gears" },
    position: { width: 460 },
    form: { handler: AutomationConfig.#onSubmit, closeOnSubmit: true }
  };

  /** @override */
  static PARTS = {
    form: {
      template: "systems/cypher/templates/apps/automation.hbs",
      // The level picker uses the shared choice buttons.
      templates: ["systems/cypher/templates/dialog/choice.hbs"],
      scrollable: [""]
    },
    footer: { template: "templates/generic/form-footer.hbs" }
  };

  /** @override */
  async _prepareContext(options) {
    const context = await super._prepareContext(options);
    const flags = Object.fromEntries(AUTOMATION_KEYS.map(key => [key, automation(key)]));
    const level = automationLevel(flags);
    const name = key => `${key.charAt(0).toUpperCase()}${key.slice(1)}`;
    return Object.assign(context, {
      levels: LEVELS.map(key => ({
        key,
        label: game.i18n.localize(`CYPHER.Setting.Automation.${name(key)}`),
        checked: level === key
      })),
      sections: Object.entries(AUTOMATION_SECTIONS).map(([section, keys]) => ({
        legend: `CYPHER.Setting.Automation.Section.${name(section)}`,
        groups: keys.map(key => ({
          key,
          label: CONFIG.CYPHER.automation[key].label,
          hint: CONFIG.CYPHER.automation[key].hint,
          enabled: flags[key]
        }))
      })),
      buttons: SAVE_BUTTONS
    });
  }

  /** @override */
  _onFirstRender(context, options) {
    super._onFirstRender(context, options);
    this.element.addEventListener("input", this.#onInput.bind(this));
    this.#lead();
  }

  /**
   * Picking a level sets every group from its preset; changing a group shows which level the groups now
   * make up (Custom when neither).
   * @param {InputEvent} event
   */
  #onInput(event) {
    const groups = [...this.element.querySelectorAll("input[data-group]")];
    if (event.target.name === "level") {
      const preset = levelPreset(event.target.value);
      for (const input of groups) input.checked = preset[input.dataset.group];
    }
    const level = automationLevel(
      Object.fromEntries(groups.map(input => [input.dataset.group, input.checked]))
    );
    for (const radio of this.element.querySelectorAll('input[name="level"]'))
      radio.checked = radio.value === level;
    this.#lead();
  }

  /** Say what the picked level does, or that the groups match none. */
  #lead() {
    const level = this.element.querySelector('input[name="level"]:checked')?.value;
    const key = level ? `${level.charAt(0).toUpperCase()}${level.slice(1)}Hint` : "Custom";
    this.element.querySelector(".automation-lead").textContent = game.i18n.localize(
      `CYPHER.Setting.Automation.${key}`
    );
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
