import { difficultyParts } from "../../helpers/display.mjs";
import { ModeSwitchMixin } from "../../helpers/mode-toggle.mjs";
import BaseVehicleSheet from "./base/vehicle-sheet.mjs";
import { ACTOR_WINDOW, CLASSES, LOOK, TEMPLATES } from "./classic.mjs";

const FOLDER = `${TEMPLATES}/actor/vehicle`;

/** The icon of each kind of part. */
const KIND_ICONS = {
  body: "cube",
  control: "dharmachakra",
  power: "bolt",
  computer: "microchip",
  weapon: "crosshairs",
  shields: "shield-halved"
};

/** One mark per level, lit up to a value. */
const marks = (value, max) => Array.from({ length: max }, (_, index) => index < value);

/**
 * Classic vehicle sheet: the picture, the level as a speedometer and Armor as a shield; then tabs: Parts
 * (each with its gauge and its own damage button), Driving (the difficulties), Description and Notes.
 */
export default class VehicleSheet extends ModeSwitchMixin(BaseVehicleSheet) {
  /** @override */
  static DEFAULT_OPTIONS = {
    classes: [...CLASSES, LOOK, "actor", "vehicle"],
    position: { width: 660, height: 620 },
    window: ACTOR_WINDOW
  };

  /** @override */
  static PARTS = {
    header: { template: `${FOLDER}/header.hbs` },
    tabs: { template: `${TEMPLATES}/actor/character/tabs.hbs` },
    parts: { template: `${FOLDER}/parts.hbs`, templates: [`${FOLDER}/stepper.hbs`], scrollable: [""] },
    driving: { template: `${FOLDER}/driving.hbs`, scrollable: [""] },
    description: { template: `${FOLDER}/description.hbs`, scrollable: [""] },
    notes: { template: `${TEMPLATES}/actor/npc/notes.hbs`, scrollable: [""] },
    limited: { template: `${FOLDER}/limited.hbs`, scrollable: [""] }
  };

  /** @override */
  static TABS = {
    primary: {
      tabs: [
        { id: "parts" },
        { id: "driving" },
        { id: "description" },
        { id: "notes", icon: "cy-icon notes" }
      ],
      initial: "parts",
      labelPrefix: "CYPHER.Vehicle.Tab"
    }
  };

  /** @override */
  async _prepareContext(options) {
    const context = await super._prepareContext(options);
    context.partRows = context.groups.flatMap(group =>
      group.rows.map(part => ({
        ...part,
        title: part.name || part.kindLabel,
        icon: KIND_ICONS[part.kind],
        levels: marks(part.current, part.originalLevel),
        damage: marks(part.excess, part.originalLevel)
      }))
    );
    context.reference = context.reference.map(({ label, value }) => ({ label, ...difficultyParts(value) }));
    return context;
  }
}
