import { CYPHER } from "../../config.mjs";
import { integerField as integer } from "../fields.mjs";
import { partState, vehicleStatus } from "../../rules/vehicle.mjs";

const { ArrayField, HTMLField, NumberField, SchemaField, StringField } = foundry.data.fields;

/**
 * Vehicle data: a level, an optional Armor and a list of parts, each part an object (level = Armor and health).
 */
export default class VehicleData extends foundry.abstract.TypeDataModel {
  /** @override */
  static LOCALIZATION_PREFIXES = ["CYPHER.Actor.Vehicle"];

  /** @override */
  static defineSchema() {
    return {
      level: integer(1, { min: 1, max: CYPHER.limits.maxLevelSchema }),
      armor: integer(0),
      parts: new ArrayField(
        new SchemaField({
          id: new StringField({ required: true, blank: false, initial: () => foundry.utils.randomID() }),
          kind: new StringField({ required: true, choices: () => CYPHER.vehicleParts, initial: "body" }),
          name: new StringField({ required: true, blank: true }),
          // Null means the vehicle's level.
          level: new NumberField({ required: true, nullable: true, integer: true, min: 1, initial: null }),
          lost: integer(0),
          excess: integer(0)
        })
      ),
      description: new HTMLField(),
      notes: new HTMLField()
    };
  }

  /**
   * A new vehicle starts with one Body part unless the creation data has parts.
   * @override
   */
  async _preCreate(data, options, user) {
    if ((await super._preCreate(data, options, user)) === false) return false;
    if (foundry.utils.hasProperty(data, "system.parts")) return;
    const name = game.i18n.localize(CYPHER.vehicleParts.body);
    this.updateSource({ parts: [{ id: foundry.utils.randomID(), kind: "body", name, level: null }] });
  }

  /**
   * A part whose current level ends above 0 (a repair) has its excess damage cleared.
   * @override
   */
  async _preUpdate(changes, options, user) {
    if ((await super._preUpdate(changes, options, user)) === false) return false;
    const parts = foundry.utils.getProperty(changes, "system.parts");
    if (!Array.isArray(parts)) return;
    const level = foundry.utils.getProperty(changes, "system.level") ?? this.level;
    for (const part of parts) {
      if (!part.excess) continue;
      const { current } = partState({ originalLevel: part.level ?? level, lost: part.lost ?? 0 });
      if (current > 0) part.excess = 0;
    }
  }

  /** @override */
  prepareDerivedData() {
    super.prepareDerivedData();
    for (const part of this.parts) {
      part.originalLevel = part.level ?? this.level;
      Object.assign(part, partState(part));
    }
    this.status = vehicleStatus(this.parts);
    this.destroyed = this.status.includes("destroyed");
  }
}
