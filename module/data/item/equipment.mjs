import { CYPHER } from "../../config.mjs";
import { canShieldBlock } from "../../rules/combat.mjs";
import { integerField } from "../fields.mjs";
import PhysicalItemData from "./physical.mjs";

const { BooleanField, SchemaField } = foundry.data.fields;

/**
 * Ordinary gear. A shield additionally keeps its own wound track: it can absorb wounds for its bearer
 * and breaks when its last major box is filled. The track is edited by hand; nothing is enforced.
 */
export default class EquipmentData extends PhysicalItemData {
  /** @override */
  static LOCALIZATION_PREFIXES = [...super.LOCALIZATION_PREFIXES, "CYPHER.Item.Equipment"];

  /** @override */
  static defineSchema() {
    const wound = max => new SchemaField({ value: integerField(0), max: integerField(max) });
    return {
      ...super.defineSchema(),
      shield: new BooleanField(),
      equipped: new BooleanField(),
      wounds: new SchemaField(
        Object.fromEntries(
          Object.entries(CYPHER.shieldWounds).map(([severity, max]) => [severity, wound(max)])
        )
      )
    };
  }

  /** @override */
  prepareDerivedData() {
    super.prepareDerivedData?.();
    for (const box of Object.values(this.wounds)) box.value = Math.min(box.value, box.max);
    /** Whether a shield has taken its last major wound. */
    this.broken = this.shield && !canShieldBlock(this.wounds);
  }
}
