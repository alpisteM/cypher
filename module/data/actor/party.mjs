const { ArrayField, StringField } = foundry.data.fields;

/**
 * A party: the characters in it and who has finished claiming revealed items. Its embedded Items are the
 * awards, with their state in `flags.cypher.award`.
 */
export default class PartyData extends foundry.abstract.TypeDataModel {
  /** @override */
  static LOCALIZATION_PREFIXES = ["CYPHER.Actor.Party"];

  /** @override */
  static defineSchema() {
    return {
      members: new ArrayField(new StringField({ required: true, blank: false })),
      done: new ArrayField(new StringField({ required: true, blank: false }))
    };
  }
}
