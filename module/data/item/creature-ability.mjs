import { CYPHER } from "../../config.mjs";
import { hazardFields } from "../fields.mjs";
import ItemBaseData from "./base.mjs";

const { BooleanField, SchemaField, StringField } = foundry.data.fields;

/**
 * A creature's special ability (GM's Guide p. 156: the abilities of a stat block's Combat entry), held by
 * an NPC. An action is used from the NPC sheet; a passive one is only read. Its defense, when on, is a
 * roll each target makes, with what a failure costs; its effects are the item's own Active Effects.
 */
export default class CreatureAbilityData extends ItemBaseData {
  /** @override */
  static LOCALIZATION_PREFIXES = [...super.LOCALIZATION_PREFIXES, "CYPHER.Item.CreatureAbility"];

  /** @override */
  static defineSchema() {
    return {
      ...super.defineSchema(),
      kind: new StringField({
        required: true,
        choices: () => CYPHER.creatureAbilityKinds,
        initial: "action"
      }),
      defense: new SchemaField({ roll: new BooleanField(), ...hazardFields({ wound: "" }) })
    };
  }

  /** Whether the NPC sheet offers a Use button: an action. */
  get usable() {
    return this.kind === "action";
  }
}
