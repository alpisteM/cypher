import { CYPHER } from "../../config.mjs";
import { labelChoices } from "../fields.mjs";
import PhysicalItemData from "./physical.mjs";

const { BooleanField, NumberField, SetField, StringField } = foundry.data.fields;

/**
 * A weapon. Its weight sets the base damage unless a custom value is given.
 */
export default class WeaponData extends PhysicalItemData {
  /** @override */
  static LOCALIZATION_PREFIXES = [...super.LOCALIZATION_PREFIXES, "CYPHER.Item.Weapon"];

  /** @override */
  static defineSchema() {
    return {
      ...super.defineSchema(),
      weight: new StringField({
        required: true,
        choices: () => labelChoices(CYPHER.weaponWeights),
        initial: "light"
      }),
      damage: new NumberField({ required: true, nullable: true, integer: true, min: 0, initial: null }),
      range: new StringField({ required: true, choices: CYPHER.ranges, initial: "immediate" }),
      families: new SetField(new StringField({ choices: CYPHER.weaponFamilies })),
      equipped: new BooleanField(),
      // Real World (p. 39): the character may use this weapon without its inability hindering them.
      inabilityCancelled: new BooleanField()
    };
  }

  /** @override */
  prepareDerivedData() {
    /** Damage dealt on a hit: the custom value, or the weight's base damage. */
    this.effectiveDamage = this.damage ?? CYPHER.weaponWeights[this.weight].damage;
  }
}
