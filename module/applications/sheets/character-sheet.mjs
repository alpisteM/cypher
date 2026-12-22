import BaseCharacterSheet from "./base/character-sheet.mjs";
import { ACTOR_WINDOW, CLASSES, TEMPLATES, animateFill } from "./classic.mjs";

const FOLDER = `${TEMPLATES}/actor/character`;

/**
 * Classic character sheet: Pools, wounds and recoveries always in view, items in tabs.
 */
export default class CharacterSheet extends BaseCharacterSheet {
  /** @override */
  static DEFAULT_OPTIONS = {
    classes: [...CLASSES, "actor", "character"],
    position: { width: 800, height: 860 },
    window: ACTOR_WINDOW
  };

  /** @override */
  static PARTS = {
    header: { template: `${FOLDER}/header.hbs`, templates: [`${FOLDER}/sentence-word.hbs`] },
    tabs: { template: `${FOLDER}/tab-rail.hbs` },
    abilities: {
      template: `${FOLDER}/abilities.hbs`,
      templates: [
        "item-icon",
        "item-name",
        "item-description",
        "item-controls",
        "item-list-header",
        "free-use",
        "equip-toggle"
      ].map(name => `${FOLDER}/${name}.hbs`),
      scrollable: [""]
    },
    skills: { template: `${FOLDER}/skills.hbs`, scrollable: [""] },
    cyphers: { template: `${FOLDER}/cyphers.hbs`, scrollable: [""] },
    equipment: { template: `${FOLDER}/equipment.hbs`, scrollable: [""] },
    advancement: { template: `${FOLDER}/advancement.hbs`, scrollable: [""] },
    notes: { template: `${FOLDER}/notes.hbs`, scrollable: [""] },
    effects: { template: `${FOLDER}/effects.hbs`, scrollable: [""] },
    status: { template: `${FOLDER}/status.hbs`, scrollable: [""] }
  };

  /** @override */
  static TABS = {
    primary: {
      tabs: [
        { id: "abilities", icon: "fa-solid fa-bolt" },
        { id: "skills", icon: "fa-solid fa-screwdriver-wrench" },
        { id: "cyphers", icon: "fa-solid fa-gem" },
        { id: "equipment", icon: "fa-solid fa-suitcase" },
        { id: "advancement", icon: "fa-solid fa-arrow-trend-up" },
        { id: "notes", icon: "fa-solid fa-book" },
        { id: "effects", icon: "fa-solid fa-wand-magic-sparkles" }
      ],
      initial: "abilities",
      labelPrefix: "CYPHER.Sheet.Tab"
    }
  };

  /** Ring fill of each Pool as last drawn, so a re-render can animate from it. */
  #ringFill = {};

  /**
   * The Play / Edit switch sits among the window controls, which a render never replaces.
   * @override
   */
  async _renderFrame(options) {
    const frame = await super._renderFrame(options);
    if (this.canToggleMode) {
      const toggle = document.createElement("button");
      toggle.type = "button";
      toggle.className = "mode-switch";
      toggle.dataset.action = "toggleMode";
      toggle.innerHTML = '<span class="mode-switch-knob"><i class="fa-solid fa-lock" inert></i></span>';
      this.window.controls.before(toggle);
    }
    return frame;
  }

  /** Show the current mode on the window's Play / Edit switch. */
  #syncModeSwitch() {
    const toggle = this.window.header?.querySelector(".mode-switch");
    if (!toggle) return;
    const editing = !this.locked;
    const label = game.i18n.localize(editing ? "CYPHER.Sheet.EditMode" : "CYPHER.Sheet.PlayMode");
    toggle.classList.toggle("editing", editing);
    toggle.setAttribute("aria-pressed", String(editing));
    toggle.setAttribute("aria-label", label);
    toggle.dataset.tooltip = label;
    toggle.querySelector("i").className = `fa-solid ${editing ? "fa-lock-open" : "fa-lock"}`;
  }

  /** @override */
  async _onRender(context, options) {
    await super._onRender(context, options);
    this.#syncModeSwitch();
    for (const gauge of this.element.querySelectorAll(".ring-gauge[data-stat]")) {
      const { stat } = gauge.dataset;
      this.#ringFill[stat] = animateFill(gauge, this.#ringFill[stat]);
    }
  }
}
