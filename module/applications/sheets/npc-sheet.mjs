import { ModeToggleMixin } from "../../helpers/mode-toggle.mjs";
import BaseNPCSheet from "./base/npc-sheet.mjs";
import { ACTOR_WINDOW, CLASSES, TEMPLATES, animateFill } from "./classic.mjs";

const FOLDER = `${TEMPLATES}/actor/npc`;

/**
 * Classic NPC sheet, laid out as a creature card: a band with the name and "level (target number)", the
 * portrait beside health, Armor and Movement, then tabs: Combat (modifications, attacks, Combat, GM
 * intrusion), Description (the reading text), Effects and Notes.
 */
export default class NPCSheet extends ModeToggleMixin(BaseNPCSheet) {
  /** @override */
  static DEFAULT_OPTIONS = {
    classes: [...CLASSES, "actor", "npc"],
    position: { width: 520, height: 640 },
    window: ACTOR_WINDOW
  };

  /** @override */
  static PARTS = {
    header: { template: `${FOLDER}/header.hbs` },
    tabs: { template: "templates/generic/tab-navigation.hbs" },
    combat: {
      template: `${FOLDER}/combat.hbs`,
      templates: [`${FOLDER}/ability-row.hbs`],
      scrollable: [""]
    },
    description: { template: `${FOLDER}/description.hbs`, scrollable: [""] },
    effects: { template: `${FOLDER}/effects.hbs`, scrollable: [""] },
    notes: { template: `${FOLDER}/notes.hbs`, scrollable: [""] },
    limited: { template: `${FOLDER}/limited.hbs`, scrollable: [""] }
  };

  /** @override */
  static TABS = {
    primary: {
      tabs: [
        { id: "combat", icon: "fa-solid fa-hand-fist" },
        { id: "description", icon: "fa-solid fa-book-open" },
        { id: "effects", icon: "fa-solid fa-wand-magic-sparkles" },
        { id: "notes", icon: "fa-solid fa-book" }
      ],
      initial: "combat",
      labelPrefix: "CYPHER.Sheet.NpcTab"
    }
  };

  /** Health bar fill as last drawn, so a re-render can animate from it. */
  #healthFill = null;

  /** @override */
  async _onRender(context, options) {
    await super._onRender(context, options);
    const fill = this.element.querySelector(".health-bar i");
    if (fill) this.#healthFill = animateFill(fill, this.#healthFill);
  }
}
