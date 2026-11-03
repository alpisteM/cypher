import { CYPHER } from "../../config.mjs";
import { labelChoices } from "../fields.mjs";

const { HTMLField, SetField, StringField } = foundry.data.fields;

/**
 * Fields shared by every Item type.
 */
export default class ItemBaseData extends foundry.abstract.TypeDataModel {
  /** @override */
  static LOCALIZATION_PREFIXES = ["CYPHER.Item.Base"];

  /** @override */
  static defineSchema() {
    return {
      description: new HTMLField(),
      // Genres the item belongs to (keys of CYPHER.genres); none = every genre. Creation pickers
      // offer only items that fit the world's genre.
      genres: new SetField(new StringField({ choices: () => labelChoices(CYPHER.genres) }))
    };
  }
}
