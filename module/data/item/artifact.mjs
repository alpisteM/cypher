import { CYPHER } from "../../config.mjs";
import { artifactWeapon } from "../../rules/attack.mjs";
import { labelChoices } from "../fields.mjs";
import PhysicalItemData from "./physical.mjs";

const { BooleanField, NumberField, SchemaField, SetField, StringField } = foundry.data.fields;

/**
 * A reusable device that may deplete after use.
 */
export default class ArtifactData extends PhysicalItemData {
  /** @override */
  static LOCALIZATION_PREFIXES = [...super.LOCALIZATION_PREFIXES, "CYPHER.Item.Artifact"];

  /** @override */
  static defineSchema() {
    return {
      ...super.defineSchema(),
      level: new NumberField({ required: true, nullable: true, integer: true, min: 1, initial: null }),
      // The level as the GM's Guide often gives it, e.g. "1d6 + 2": text, fixed into `level` by the GM.
      levelFormula: new StringField({ required: true, blank: true }),
      // What the artifact looks like, in one short line.
      form: new StringField({ required: true, blank: true }),
      // Depletion roll, e.g. "1 in 1d6".
      depletion: new StringField({ required: true, blank: true }),
      // Spent by a depletion roll; kept on the actor, and clearable by hand.
      depleted: new BooleanField({ initial: false }),
      // A weapon artifact attacks as a normal weapon of its kind (GM's Guide p. 135).
      weapon: new SchemaField({
        enabled: new BooleanField({ initial: false }),
        weight: new StringField({
          required: true,
          choices: () => labelChoices(CYPHER.weaponWeights),
          initial: "medium"
        }),
        damage: new NumberField({ required: true, nullable: true, integer: true, min: 0, initial: null }),
        range: new StringField({ required: true, choices: CYPHER.ranges, initial: "immediate" }),
        families: new SetField(new StringField({ choices: CYPHER.weaponFamilies }))
      })
    };
  }

  /** @override */
  prepareDerivedData() {
    super.prepareDerivedData?.();
    /** The weapon this artifact attacks as, shaped like a weapon's data, or null. */
    this.attack = artifactWeapon(this.weapon);
  }
}
