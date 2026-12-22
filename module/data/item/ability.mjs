import { CYPHER } from "../../config.mjs";
import { integerField } from "../fields.mjs";
import ItemBaseData from "./base.mjs";

const { BooleanField, NumberField, SchemaField, SetField, StringField } = foundry.data.fields;

/**
 * A special ability granted by a type, descriptor, focus, species or other source.
 */
export default class AbilityData extends ItemBaseData {
  /** @override */
  static LOCALIZATION_PREFIXES = [...super.LOCALIZATION_PREFIXES, "CYPHER.Item.Ability"];

  /** @override */
  static defineSchema() {
    return {
      ...super.defineSchema(),
      cost: new SchemaField({
        value: integerField(0),
        // "2 Speed or Intellect" allows paying from either Pool.
        pools: new SetField(new StringField({ choices: CYPHER.stats })),
        // A "+" after the cost means extra points can be spent for more effect.
        plus: new BooleanField()
      }),
      // Abilities that state no activation are perpetual (p. 46).
      activation: new StringField({
        required: true,
        choices: CYPHER.abilityActivations,
        initial: "perpetual"
      }),
      tier: integerField(CYPHER.tiers.min, { min: CYPHER.tiers.min }),
      origin: new StringField({ required: true, blank: true, choices: CYPHER.abilityOrigins }),
      // For genre abilities: which genre's list it comes from.
      genreList: new StringField({ required: true, blank: true, choices: CYPHER.genreLists }),
      // Using the ability is an attack. With no damage given it deals none, so no Effort or bonus on it.
      attack: new SchemaField({
        enabled: new BooleanField(),
        damage: new NumberField({ required: true, nullable: true, integer: true, min: 0, initial: null }),
        // Its text fills an area; a counted number of targets is not one (INT-41).
        area: new BooleanField(),
        ignoreArmor: new BooleanField()
      })
    };
  }
}
