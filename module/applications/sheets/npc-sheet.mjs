import { ModeSwitchMixin } from "../../helpers/mode-toggle.mjs";
import BaseNPCSheet from "./base/npc-sheet.mjs";
import { ACTOR_WINDOW, CLASSES, LOOK, TEMPLATES, animateFill } from "./classic.mjs";

const FOLDER = `${TEMPLATES}/actor/npc`;
const CHARACTER = `${TEMPLATES}/actor/character`;

/**
 * Classic NPC sheet: the level with its target number, the name and Movement, Armor in front of health;
 * beside them the picture, over the modifications. Then tabs: Combat (attacks, abilities, Combat, GM
 * intrusion), Description (the reading text), Effects and Notes.
 */
export default class NPCSheet extends ModeSwitchMixin(BaseNPCSheet) {
  /** @override */
  static DEFAULT_OPTIONS = {
    classes: [...CLASSES, LOOK, "actor", "npc"],
    position: { width: 720, height: 720 },
    window: ACTOR_WINDOW
  };

  /** @override */
  static PARTS = {
    header: { template: `${FOLDER}/header.hbs` },
    tabs: { template: `${CHARACTER}/tabs.hbs` },
    combat: {
      template: `${FOLDER}/combat.hbs`,
      templates: [`${FOLDER}/ability-row.hbs`, `${CHARACTER}/item-controls.hbs`],
      scrollable: [""]
    },
    description: { template: `${FOLDER}/description.hbs`, scrollable: [""] },
    effects: {
      template: `${CHARACTER}/effects.hbs`,
      templates: [`${CHARACTER}/effect-add.hbs`],
      scrollable: [""]
    },
    notes: { template: `${FOLDER}/notes.hbs`, scrollable: [""] },
    side: { template: `${FOLDER}/side.hbs`, scrollable: [""] },
    limited: { template: `${FOLDER}/limited.hbs`, scrollable: [""] }
  };

  /** @override */
  static TABS = {
    primary: {
      tabs: [{ id: "combat" }, { id: "description" }, { id: "effects" }, { id: "notes" }],
      initial: "combat",
      labelPrefix: "CYPHER.Sheet.NpcTab"
    }
  };

  /** Health as last drawn, so a re-render can animate from it. */
  #healthFill = null;

  /** @override */
  async _onRender(context, options) {
    await super._onRender(context, options);
    const fill = this.element.querySelector(".health-track i");
    if (fill) this.#healthFill = animateFill(fill, this.#healthFill, "--cy-points");
  }
}
