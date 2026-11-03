import { CYPHER } from "../../config.mjs";
import { labelChoices } from "../fields.mjs";
import PhysicalItemData from "./physical.mjs";

const { BooleanField, StringField } = foundry.data.fields;

/**
 * PC armor. Unlike NPC Armor it does not reduce damage: it eases block rolls and hinders dodge rolls.
 */
export default class ArmorData extends PhysicalItemData {
  /** @override */
  static LOCALIZATION_PREFIXES = [...super.LOCALIZATION_PREFIXES, "CYPHER.Item.Armor"];

  /** @override */
  static defineSchema() {
    return {
      ...super.defineSchema(),
      weight: new StringField({
        required: true,
        choices: () => labelChoices(CYPHER.armorWeights),
        initial: "light"
      }),
      equipped: new BooleanField()
    };
  }

  /** @override */
  prepareDerivedData() {
    /** Steps by which block rolls are eased and dodge rolls are hindered. */
    this.steps = CYPHER.armorWeights[this.weight].steps;
  }
}
