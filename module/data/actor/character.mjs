import { CYPHER } from "../../config.mjs";
import { clampedPool } from "../../rules/effects.mjs";
import { isDead, woundHindrance } from "../../rules/wounds.mjs";
import { splitFoci } from "../../rules/sentence-change.mjs";
import { notesWithCurrencyText, splitCurrencyText } from "../../helpers/currency.mjs";
import { SYSTEM_ID } from "../../settings.mjs";
import { integerField as integer, labelChoices } from "../fields.mjs";

const { ArrayField, BooleanField, HTMLField, SchemaField, SetField, StringField } = foundry.data.fields;

/** Item types that make up the character sentence. */
const SENTENCE_TYPES = ["descriptor", "species", "type", "focus"];

/**
 * Player character data: Pools, wounds, recoveries and advancement.
 */
export default class CharacterData extends foundry.abstract.TypeDataModel {
  /** @override */
  static LOCALIZATION_PREFIXES = ["CYPHER.Actor.Character"];

  /** @override */
  static defineSchema() {
    const { coreCharacter, limits, tiers } = CYPHER;

    const pool = () =>
      new SchemaField({
        value: integer(coreCharacter.pool),
        max: integer(coreCharacter.pool),
        // Negative for a weakness (GM's Guide p. 49, INT-32).
        edge: integer(coreCharacter.edge, { min: null })
      });

    const wound = base => new SchemaField({ value: integer(0), max: integer(base) });

    return {
      tier: integer(tiers.min, { min: tiers.min }),
      xp: integer(0),
      effort: integer(coreCharacter.effort, { min: 1, max: limits.maxEffort }),
      cypherLimit: integer(coreCharacter.cypherLimit),
      resourcePoints: integer(0, { max: 99 }),
      pools: new SchemaField(Object.fromEntries(Object.keys(CYPHER.stats).map(stat => [stat, pool()]))),
      wounds: new SchemaField(
        Object.fromEntries(Object.entries(CYPHER.wounds).map(([key, { base }]) => [key, wound(base)]))
      ),
      recoveries: new SchemaField({
        ...Object.fromEntries(Object.keys(CYPHER.recoveries).map(key => [key, new BooleanField()])),
        bonus: integer(0, { min: null })
      }),
      advancements: new SchemaField({
        ...Object.fromEntries(Object.keys(CYPHER.advancements).map(key => [key, new BooleanField()])),
        otherChoice: new StringField({ required: true, blank: true, choices: CYPHER.advancementOthers })
      }),
      arcs: new ArrayField(
        new SchemaField({
          id: new StringField({ required: true, blank: false }),
          name: new StringField({ required: true, blank: true }),
          description: new StringField({ required: true, blank: true }),
          steps: integer(0),
          status: new StringField({ required: true, choices: CYPHER.arcStatuses, initial: "active" }),
          free: new BooleanField()
        })
      ),
      // Weapon and armor weights used freely, besides the core character's light weapons.
      proficiencies: new SchemaField({
        weapons: new SetField(new StringField({ choices: () => labelChoices(CYPHER.weaponWeights) })),
        armor: new SetField(new StringField({ choices: () => labelChoices(CYPHER.armorWeights) }))
      }),
      // Real World characters have a profession instead of a type and focus (p. 40).
      profession: new StringField({ required: true, blank: true }),
      creation: new SchemaField({
        // Action Wound boxes the wizard added last time, so a rerun replaces them instead of adding more.
        woundBonus: new SchemaField({ minor: integer(0), moderate: integer(0), major: integer(0) }),
        // The weakness trade the wizard applied last time (weak stat, stat that got +1 Edge); blank for none.
        weakness: new SchemaField({
          stat: new StringField({ required: true, blank: true }),
          edge: new StringField({ required: true, blank: true })
        }),
        extraPoints: new SchemaField(
          Object.fromEntries(Object.keys(CYPHER.stats).map(stat => [stat, integer(0)]))
        )
      }),
      // Superhero genre (p. 126–130): rank 0 is not a superhero. Written when a type with a rank is
      // applied or removed, and editable in Edit mode.
      superhero: new SchemaField({
        rank: integer(0, { max: CYPHER.superhero.maxRank }),
        pool: new StringField({ required: true, blank: true, choices: CYPHER.stats }),
        shifts: new SchemaField(
          Object.fromEntries(Object.keys(CYPHER.powerShifts).map(key => [key, integer(0, { max: 9 })]))
        ),
        targets: new SchemaField({
          singleAttack: new StringField({ required: true, blank: true }),
          savant: new ArrayField(new StringField({ required: true, blank: true }), {
            initial: ["", ""]
          }),
          power: new StringField({ required: true, blank: true })
        })
      }),
      // An amount; its name is the world setting "currencyName" (e.g. shins).
      currency: integer(0),
      showCurrency: new BooleanField(),
      biography: new HTMLField(),
      notes: new HTMLField()
    };
  }

  /** Id of an arc migrated from the old single arc text, the same on every client. */
  static LEGACY_ARC_ID = "legacyArc0000000";

  /** @override */
  async _preCreate(data, options, user) {
    if ((await super._preCreate(data, options, user)) === false) return false;
    // A character is one person: damage taken on a token must reach the actor, its sheet and the Party Sheet.
    if (foundry.utils.hasProperty(data, "prototypeToken.actorLink")) return;
    this.parent.updateSource({ "prototypeToken.actorLink": true });
  }

  /** @override */
  static migrateData(source) {
    // Phase 5: the single arc text became a list of arcs. Once the list has been saved, the old text is
    // ignored; CypherActor.persistMigratedArcs saves it.
    if (typeof source.arc === "string") {
      if (source.arc.trim() && source.arcs === undefined) {
        const name = source.arc.trim();
        source.arcs = [{ id: this.LEGACY_ARC_ID, name, steps: 0, status: "active", free: true }];
      }
      delete source.arc;
    }
    // The free-text currency became a number: its leading number is the amount and any other text goes
    // to the end of the notes. CypherActor.persistMigratedCurrency saves it.
    if (typeof source.currency === "string") {
      const { amount, rest } = splitCurrencyText(source.currency);
      const label =
        globalThis.game?.i18n?.localize("CYPHER.Actor.Character.FIELDS.currency.label") ?? "Currency";
      source.currency = amount;
      source.notes = notesWithCurrencyText(source.notes, rest, label);
    }
    return super.migrateData(source);
  }

  /** @override */
  prepareDerivedData() {
    for (const box of Object.values(this.wounds)) box.value = Math.min(box.value, box.max);
    // An effect that lowers a Pool's maximum caps the value while it lasts (INT-34). Derived only: the
    // stored value is untouched and comes back when the effect ends.
    for (const [stat, pool] of Object.entries(this.pools)) {
      pool.value = clampedPool({ ...pool, sourceMax: this._source.pools[stat].max });
    }

    /** Steps by which all actions are hindered because of wounds. */
    this.hindrance = woundHindrance(this.wounds);
    this.dead = isDead(this.wounds);

    /** The items that make up "I am a [descriptor] [species] [type] who [focus]". */
    this.sentence = Object.fromEntries(
      SENTENCE_TYPES.map(type => [type, this.parent.items.find(item => item.type === type) ?? null])
    );
    /**
     * Active foci (several after an additional focus) and foci left behind by a switch (GM's Guide
     * p. 42–43). `focus` is the first active one, so callers that know one focus keep working.
     */
    const foci = splitFoci(
      this.parent.items
        .filter(item => item.type === "focus")
        .map(item => ({ item, role: item.getFlag(SYSTEM_ID, "focusRole") ?? null }))
    );
    this.sentence.foci = foci.active.map(entry => entry.item);
    this.sentence.formerFoci = foci.former.map(entry => entry.item);
    this.sentence.focus = this.sentence.foci[0] ?? null;
    /** Human characters (and some sci-fi types) have two descriptors. */
    this.sentence.descriptors = this.parent.items.filter(item => item.type === "descriptor");
    this.sentence.profession = this.profession.trim();
    /** A Real World character: a profession and no type (p. 40). */
    this.sentence.realWorld = !!this.sentence.profession && !this.sentence.type;
    /** A character with no part of the sentence yet is offered the creation wizard. */
    this.needsCreation = !this.sentence.profession && SENTENCE_TYPES.every(type => !this.sentence[type]);
  }
}
