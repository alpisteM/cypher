import { CYPHER } from "../../config.mjs";
import { integerField, labelChoices } from "../fields.mjs";
import ItemBaseData from "./base.mjs";

const { ArrayField, BooleanField, DocumentUUIDField, NumberField, SchemaField, SetField, StringField } =
  foundry.data.fields;

/**
 * An item given with a bundle: a fixed Item (in a compendium or the world), or, without a UUID, a
 * choice the player makes at creation ("one weapon of your choice") described by a filter.
 */
const itemGrant = () =>
  new SchemaField({
    uuid: new DocumentUUIDField({ type: "Item" }),
    quantity: integerField(1, { min: 1 }),
    choose: new SchemaField({
      type: new StringField({ required: true, blank: true, choices: ["weapon", "armor", "equipment"] }),
      weights: new SetField(new StringField({ choices: () => labelChoices(CYPHER.weaponWeights) })),
      families: new SetField(new StringField({ choices: CYPHER.weaponFamilies }))
    })
  });

/**
 * The benefits shared by every part of the character sentence (descriptor, species, type, focus):
 * fixed Pool bonuses, Edge of the player's choice, extra wounds, skill training and abilities by tier.
 * Applied to the character once, when the item is added; see CypherActor#applySentenceItem.
 */
export class SentenceItemData extends ItemBaseData {
  /** @override */
  static LOCALIZATION_PREFIXES = [...super.LOCALIZATION_PREFIXES, "CYPHER.Item.Sentence"];

  /** @override */
  static defineSchema() {
    const stats = () => Object.fromEntries(Object.keys(CYPHER.stats).map(stat => [stat, integerField(0)]));
    return {
      ...super.defineSchema(),
      pools: new SchemaField(stats()),
      // "+2 to your Speed or Might Pool": points the player puts in one of the Pools offered.
      poolChoices: new ArrayField(
        new SchemaField({
          points: integerField(2, { min: 1 }),
          stats: new SetField(new StringField({ choices: CYPHER.stats })),
          // Superhero types: these points go to the Pool chosen for Superheroics (p. 130).
          superheroics: new BooleanField()
        })
      ),
      // "+1 to the Edge of your choice": how many such points; the player picks the stat.
      edge: integerField(0),
      wounds: new SchemaField(
        Object.fromEntries(Object.keys(CYPHER.wounds).map(key => [key, integerField(0)]))
      ),
      // Each entry trains one skill; with several choices the player picks one of them.
      skills: new ArrayField(
        new SchemaField({ choices: new ArrayField(new StringField({ required: true, blank: false })) })
      ),
      abilities: new ArrayField(new SchemaField(this.abilityFields()))
    };
  }

  /**
   * The fields of one ability entry.
   * @returns {Record<string, foundry.data.fields.DataField>}
   */
  static abilityFields() {
    return {
      uuid: new DocumentUUIDField({ type: "Item" }),
      tier: integerField(CYPHER.tiers.min, { min: CYPHER.tiers.min })
    };
  }
}

/** A descriptor: usually +2 to one Pool and training in one skill. */
export class DescriptorData extends SentenceItemData {}

/**
 * A type: Pool points split in a fixed way, +1 Edge, extra wounds, weapons and armor used freely,
 * tier 1 abilities, an equipment bundle and background options.
 */
export class TypeData extends SentenceItemData {
  /** @override */
  static LOCALIZATION_PREFIXES = [...super.LOCALIZATION_PREFIXES, "CYPHER.Item.Type"];

  /** @override */
  static defineSchema() {
    const weights = () =>
      new SetField(new StringField({ choices: () => labelChoices(CYPHER.weaponWeights) }));
    return {
      ...super.defineSchema(),
      weapons: weights(),
      // Weapon families used freely whatever their weight ("Freely use all axes").
      weaponFamilies: new SetField(new StringField({ choices: CYPHER.weaponFamilies })),
      armor: weights(),
      // "Gain one weapon of your choice (or accept the equipment bundle weapons)": a type benefit,
      // kept out of the bundle because it applies on either equipment route.
      weaponChoices: integerField(0, { min: 0 }),
      bundleWeapons: new ArrayField(itemGrant()),
      bundle: new ArrayField(itemGrant()),
      bundleNotes: new StringField({ required: true, blank: true }),
      backgrounds: new ArrayField(new StringField({ required: true, blank: false })),
      // Superhero rank (p. 126); 0 for a type that is not a superhero type.
      rank: integerField(0, { min: 0, max: CYPHER.superhero.maxRank })
    };
  }
}

/** A focus: abilities from tier 1 to 6 (two tier 1 picks at creation) and maybe extra equipment. */
export class FocusData extends SentenceItemData {
  /** @override */
  static LOCALIZATION_PREFIXES = [...super.LOCALIZATION_PREFIXES, "CYPHER.Item.Focus"];

  /** @override */
  static defineSchema() {
    return { ...super.defineSchema(), equipment: new ArrayField(itemGrant()) };
  }

  /**
   * A focus's flowchart (p. 315): the lines from each ability to lower-tier (or same-tier) ones, the
   * abilities it also requires, its slot in the row and the "genre restricted" marker. See
   * module/rules/focus-flowchart.mjs.
   * @override
   */
  static abilityFields() {
    const uuids = () => new ArrayField(new DocumentUUIDField({ type: "Item" }));
    return {
      ...super.abilityFields(),
      links: uuids(),
      requires: uuids(),
      column: new NumberField({ integer: true, min: 0, max: 4, nullable: true, initial: null }),
      genreRestricted: new BooleanField()
    };
  }
}

/** A species: a package like a descriptor's. Humans take a second descriptor instead. */
export class SpeciesData extends SentenceItemData {
  /** @override */
  static LOCALIZATION_PREFIXES = [...super.LOCALIZATION_PREFIXES, "CYPHER.Item.Species"];

  /** @override */
  static defineSchema() {
    return { ...super.defineSchema(), secondDescriptor: new BooleanField() };
  }
}
