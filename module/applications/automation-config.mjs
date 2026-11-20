import { AUTOMATION_KEYS, AUTOMATION_SECTIONS, automationLevel, levelPreset } from "../rules/automation.mjs";
import { SYSTEM_ID, automation } from "../settings.mjs";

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
    classes: ["cypher", "themed", "theme-dark", "automation-config"],
    window: { title: "CYPHER.Setting.Automation.Name", icon: "fa-solid fa-gears" },
    position: { width: 560 },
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
        hint: game.i18n.localize(`CYPHER.Setting.Automation.${name(key)}Hint`),
        checked: level === key
      })),
      custom: level === "custom",
      sections: Object.entries(AUTOMATION_SECTIONS).map(([section, keys]) => ({
        legend: `CYPHER.Setting.Automation.Section.${name(section)}`,
        groups: keys.map(key => ({
          key,
          label: CONFIG.CYPHER.automation[key].label,
          hint: CONFIG.CYPHER.automation[key].hint,
          enabled: flags[key]
        }))
      })),
      buttons: [{ type: "submit", icon: "fa-solid fa-floppy-disk", label: "SETTINGS.Save" }]
    });
  }

  /** @override */
  _onFirstRender(context, options) {
    super._onFirstRender(context, options);
    this.element.addEventListener("input", this.#onInput.bind(this));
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
    this.element.querySelector(".automation-custom").hidden = level !== "custom";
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
