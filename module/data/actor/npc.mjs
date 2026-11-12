import { CYPHER } from "../../config.mjs";
import { integerField as integer, labelChoices } from "../fields.mjs";

const { ArrayField, BooleanField, HTMLField, SchemaField, StringField } = foundry.data.fields;

/**
 * Non-player character data. NPCs have a level instead of stat Pools.
 */
export default class NPCData extends foundry.abstract.TypeDataModel {
  /** @override */
  static LOCALIZATION_PREFIXES = ["CYPHER.Actor.NPC"];

  /** @override */
  static defineSchema() {
    return {
      level: integer(1, { max: CYPHER.limits.maxLevelSchema }),
      motive: new StringField({ required: true, blank: true }),
      environment: new StringField({ required: true, blank: true }),
      health: new SchemaField({ value: integer(3), max: integer(3) }),
      armor: integer(0),
      movement: new StringField({ required: true, choices: CYPHER.ranges, initial: "short" }),
      movementNotes: new StringField({ required: true, blank: true }),
      // Offered as unticked rows in a PC's task dialog when this NPC is the only target.
      modificationList: new ArrayField(
        new SchemaField({
          id: new StringField({ required: true, blank: false, initial: () => foundry.utils.randomID() }),
          task: new StringField({
            required: true,
            choices: () => CYPHER.npcModificationTasks,
            initial: "defense"
          }),
          level: integer(0, { max: CYPHER.limits.maxLevelSchema }),
          label: new StringField({ required: true, blank: true })
        })
      ),
      modifications: new StringField({ required: true, blank: true }),
      combat: new HTMLField(),
      attacks: new ArrayField(
        new SchemaField({
          id: new StringField({ required: true, blank: false, initial: () => foundry.utils.randomID() }),
          name: new StringField({ required: true, blank: true }),
          // Blank means the attack deals no wound, only its Pool damage (disease, poison, psychic).
          wound: new StringField({
            required: true,
            blank: true,
            choices: () => labelChoices(CYPHER.wounds),
            initial: "minor"
          }),
          // Wounds the attack inflicts; one defense covers them all (GM p. 156).
          count: integer(1, { min: 1, max: 5 }),
          // A wound taken even on a successful dodge, once (INT-24). Blank means none.
          onDodge: new StringField({
            required: true,
            blank: true,
            choices: () => labelChoices(CYPHER.wounds),
            initial: ""
          }),
          ignoreArmor: new BooleanField(),
          // The attack's own level; 0 means the NPC's level.
          level: integer(0, { max: CYPHER.limits.maxLevelSchema }),
          area: new BooleanField(),
          // Blank means the target defends with Block or Dodge instead of rolling a stat.
          stat: new StringField({ required: true, blank: true, choices: () => CYPHER.stats, initial: "" }),
          poolDamage: new SchemaField({
            stat: new StringField({ required: true, blank: true, choices: () => CYPHER.stats, initial: "" }),
            amount: integer(0)
          })
        })
      ),
      // Object mode: the level is both Armor and health; health and attacks are ignored (kept in the data).
      object: new BooleanField(),
      originalLevel: integer(1, { max: CYPHER.limits.maxLevelSchema }),
      excess: integer(0),
      description: new HTMLField(),
      interaction: new HTMLField(),
      use: new HTMLField(),
      loot: new HTMLField(),
      intrusion: new HTMLField(),
      notes: new HTMLField()
    };
  }

  /**
   * Health defaults to the NPC's target number (level × 3) unless the creation data sets it.
   * @override
   */
  async _preCreate(data, options, user) {
    if ((await super._preCreate(data, options, user)) === false) return false;
    if (foundry.utils.hasProperty(data, "system.health")) return;
    const health = this.level * 3;
    this.updateSource({ health: { value: health, max: health } });
  }

  /**
   * Turning object mode on remembers the current level as the original level (unless the update sets it).
   * Raising an object's level from 0 (a repair) clears its excess damage (unless the update sets it).
   * @override
   */
  async _preUpdate(changes, options, user) {
    if ((await super._preUpdate(changes, options, user)) === false) return false;
    const newLevel = foundry.utils.getProperty(changes, "system.level");
    if (this.level === 0 && newLevel > 0 && !foundry.utils.hasProperty(changes, "system.excess")) {
      foundry.utils.setProperty(changes, "system.excess", 0);
    }
    if (foundry.utils.getProperty(changes, "system.object") !== true || this.object) return;
    if (foundry.utils.hasProperty(changes, "system.originalLevel")) return;
    const level = foundry.utils.getProperty(changes, "system.level") ?? this.level;
    foundry.utils.setProperty(changes, "system.originalLevel", level);
  }
}
