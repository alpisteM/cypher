import { CYPHER } from "../../config.mjs";
import { attackItemData } from "../../rules/creature-ability.mjs";
import { hazardFields, integerField as integer } from "../fields.mjs";

const { ArrayField, HTMLField, SchemaField, StringField } = foundry.data.fields;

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
            initial: "speedDefense"
          }),
          level: integer(0, { max: CYPHER.limits.maxLevelSchema }),
          label: new StringField({ required: true, blank: true })
        })
      ),
      modifications: new StringField({ required: true, blank: true }),
      combat: new HTMLField(),
      // Deprecated: attacks are creature ability items of kind "attack" now. Kept only so the migration
      // (CypherActor.migrateNpcAttacks) can read old data; never shown or written. Remove in 0.3.
      attacks: new ArrayField(
        new SchemaField({
          id: new StringField({ required: true, blank: false, initial: () => foundry.utils.randomID() }),
          name: new StringField({ required: true, blank: true }),
          ...hazardFields(),
          // Creature abilities of this NPC that follow the attack on the defender, each its own card.
          then: new ArrayField(new StringField({ required: true, blank: false })),
          // When they follow: once the attack hurt the defender, or also when it only touched (p. 306; INT-37).
          thenOn: new StringField({
            required: true,
            choices: () => CYPHER.followUpTriggers,
            initial: "damage"
          })
        })
      ),
      description: new HTMLField(),
      interaction: new HTMLField(),
      use: new HTMLField(),
      loot: new HTMLField(),
      intrusion: new HTMLField(),
      notes: new HTMLField()
    };
  }

  /**
   * The generic "defense" modification task was replaced by one per stat; old rows become Speed defense.
   * @override
   */
  static migrateData(source) {
    for (const mod of source.modificationList ?? []) if (mod.task === "defense") mod.task = "speedDefense";
    return super.migrateData(source);
  }

  /**
   * Health defaults to the NPC's target number (level × 3) unless the creation data sets it. Attacks in
   * the old format (an NPC from an older compendium or file) arrive as attack items.
   * @override
   */
  async _preCreate(data, options, user) {
    if ((await super._preCreate(data, options, user)) === false) return false;
    const legacy = this._source.attacks ?? [];
    if (legacy.length) {
      const unnamed = game.i18n.localize("CYPHER.Sheet.UnnamedAttack");
      const existing = this.parent._source.items ?? [];
      const taken = new Set(existing.map(item => item._id));
      const converted = legacy.filter(a => !taken.has(a.id)).map((a, i) => attackItemData(a, i, unnamed));
      const items = [...existing, ...converted];
      this.parent.updateSource({ items, "system.attacks": [] });
    }
    if (foundry.utils.hasProperty(data, "system.health")) return;
    const health = this.level * 3;
    this.updateSource({ health: { value: health, max: health } });
  }
}
