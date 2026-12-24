import BaseCharacterSheet from "./base/character-sheet.mjs";
import { groupRows } from "../../helpers/display.mjs";
import { SYSTEM_ID, getSetting } from "../../settings.mjs";
import { ACTOR_WINDOW, CLASSES, TEMPLATES, animateFill } from "./classic.mjs";

const FOLDER = `${TEMPLATES}/actor/character`;

/**
 * The lists a click on a column's title groups, by tab: the column (its label), the value each row has
 * there, and the groups in order with their names. Skills go from the best level down.
 */
const GROUPINGS = {
  abilities: {
    column: "CYPHER.Item.Ability.FIELDS.activation.label",
    keyOf: ({ item }) => item.system.activation,
    order: () => Object.keys(CONFIG.CYPHER.abilityActivations),
    label: key => CONFIG.CYPHER.abilityActivations[key]
  },
  skills: {
    column: "CYPHER.Item.Skill.FIELDS.level.label",
    keyOf: item => item.system.level,
    order: () => Object.keys(CONFIG.CYPHER.skillLevels).reverse(),
    label: key => CONFIG.CYPHER.skillLevels[key].label
  }
};

/**
 * Classic character sheet: the portrait, wounds and recoveries in a column always in view, the Pools as
 * dials over the tabs.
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
    tabs: { template: `${FOLDER}/tabs.hbs` },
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
    effects: {
      template: `${FOLDER}/effects.hbs`,
      templates: [`${FOLDER}/effect-add.hbs`],
      scrollable: [""]
    },
    status: { template: `${FOLDER}/status.hbs`, scrollable: [""] }
  };

  /** @override */
  static TABS = {
    primary: {
      tabs: [
        { id: "abilities" },
        { id: "skills" },
        { id: "cyphers" },
        { id: "equipment" },
        { id: "advancement" },
        // Drawn as icons, so the five lists keep their names in a narrow window.
        { id: "notes", icon: "cy-icon notes" },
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
    toggle.querySelector("i").className = `fa-solid ${editing ? "fa-pen" : "fa-lock"}`;
  }

  /** @override */
  async _prepareSection(section, context) {
    await super._prepareSection(section, context);
    if (section === "advancement") {
      // One mark per step, to draw them.
      for (const arc of context.arcs) arc.marks = Array.from({ length: arc.steps }, () => true);
    }
    const grouping = GROUPINGS[section];
    if (!grouping) return;
    const rows = context[section];
    const on = rows.length > 0 && getSetting("groupedLists")[section] === true;
    context.grouping = { section, on, column: grouping.column, available: rows.length > 0 };
    context.groups = on
      ? groupRows(rows, grouping.keyOf, grouping.order()).map(({ key, rows }) => ({
          label: grouping.label(key),
          rows
        }))
      : [{ label: null, rows }];
  }

  /** @override */
  async _onFirstRender(context, options) {
    await super._onFirstRender(context, options);
    // The window element outlives every re-render.
    this.element.addEventListener("click", event => {
      const button = event.target.closest("[data-group-by]");
      if (button) this.#toggleGrouping(button.dataset.groupBy);
    });
  }

  /**
   * Group a list by its column, or show it plain again. Each user's own choice, kept.
   * @param {string} section
   */
  async #toggleGrouping(section) {
    const grouped = getSetting("groupedLists");
    await game.settings.set(SYSTEM_ID, "groupedLists", { ...grouped, [section]: !grouped[section] });
    await this.render({ parts: [section] });
  }

  /** @override */
  async _onRender(context, options) {
    await super._onRender(context, options);
    this.#syncModeSwitch();
    for (const gauge of this.element.querySelectorAll(".dial-fill[data-stat]")) {
      const { stat } = gauge.dataset;
      this.#ringFill[stat] = animateFill(gauge, this.#ringFill[stat], "--cy-points");
    }
  }
}
