import { CYPHER } from "../../config.mjs";
import { integerField } from "../fields.mjs";
import ItemBaseData from "./base.mjs";

const { StringField } = foundry.data.fields;

/**
 * Fields shared by items that are physical objects you carry and buy.
 */
export default class PhysicalItemData extends ItemBaseData {
  /** @override */
  static LOCALIZATION_PREFIXES = [...super.LOCALIZATION_PREFIXES, "CYPHER.Item.Physical"];

  /** @override */
  static defineSchema() {
    return {
      ...super.defineSchema(),
      quantity: integerField(1),
      price: new StringField({ required: true, blank: true, choices: CYPHER.prices })
    };
  }
}
