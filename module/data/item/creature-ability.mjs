import { CYPHER } from "../../config.mjs";
import { hazardFields } from "../fields.mjs";
import ItemBaseData from "./base.mjs";

const { ArrayField, BooleanField, SchemaField, StringField } = foundry.data.fields;

/**
 * A creature's attack or special ability (GM's Guide p. 156: the Damage Inflicted line and the abilities
 * of a stat block's Combat entry), held by an NPC. An attack and an action are used from the NPC sheet (or
 * a link in its text); a passive one is only read. Its defense, when on (always for an attack), is a roll
 * each target makes, with what a failure costs; its effects are the item's own Active Effects; its
 * follow-ups are sibling items that go on at a defender it hurt or touched (INT-37).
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
      defense: new SchemaField({ roll: new BooleanField(), ...hazardFields({ wound: "" }) }),
      // Sibling items of the same NPC that follow this one on a defender, each with its own card.
      then: new ArrayField(new StringField({ required: true, blank: false })),
      // When they follow: once it hurt the defender, or also when it only touched (p. 306; INT-37).
      thenOn: new StringField({ required: true, choices: () => CYPHER.followUpTriggers, initial: "damage" })
    };
  }

  /** @override */
  prepareDerivedData() {
    super.prepareDerivedData?.();
    // An attack always calls for a defense.
    if (this.kind === "attack") this.defense.roll = true;
  }

  /** Whether the NPC sheet offers a Use button: an attack or an action. */
  get usable() {
    return this.kind !== "passive";
  }
}
