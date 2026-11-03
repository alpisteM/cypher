import { CYPHER } from "../../config.mjs";
import { cypherKindLabel } from "../../helpers/display.mjs";
import { cypherLevel } from "../../rules/cypher.mjs";
import ItemBaseData from "./base.mjs";

const { BooleanField, StringField } = foundry.data.fields;

/**
 * A one-use cypher. Counts against the character's cypher limit, nonphysical ("subtle") or manifest.
 * Its level is fixed by its kind, so it is derived and never stored.
 */
export default class CypherData extends ItemBaseData {
  /** @override */
  static LOCALIZATION_PREFIXES = [...super.LOCALIZATION_PREFIXES, "CYPHER.Item.Cypher"];

  /** @override */
  static defineSchema() {
    return {
      ...super.defineSchema(),
      kind: new StringField({ required: true, choices: CYPHER.cypherKinds, initial: "subtle" }),
      // Manifest cyphers only: the power level table they come from (p. 268).
      powerLevel: new StringField({ required: true, blank: true, choices: CYPHER.cypherPowerLevels }),
      // Optional superhero cyphers that boost one of the character's abilities (pp. 283–284).
      powerBoost: new BooleanField(),
      // Marked by the book for breaking the normal cypher rules (p. 252).
      nonstandard: new BooleanField()
    };
  }

  /**
   * Only the GM puts cyphers on a character (p. 253): this covers every route, from dragging one
   * onto the sheet to moving it from another character.
   * @override
   */
  async _preCreate(data, options, user) {
    if ((await super._preCreate(data, options, user)) === false) return false;
    if (this.parent.parent?.type !== "character" || user.isGM) return;
    ui.notifications.warn(game.i18n.localize("CYPHER.Warning.gmOnly"));
    return false;
  }

  /** @override */
  prepareDerivedData() {
    super.prepareDerivedData();
    if (!(this.kind in CYPHER.cypherLevels)) {
      console.warn(`Cypher | Unknown cypher kind "${this.kind}" on ${this.parent?.name}; using level 4.`);
    }
    this.level = cypherLevel(this.kind);
    this.kindLabel = cypherKindLabel(this);
  }
}
