import { CYPHER } from "../../config.mjs";
import { integerField, labelChoices } from "../fields.mjs";
import ItemBaseData from "./base.mjs";

const { StringField } = foundry.data.fields;

/**
 * A skill (or inability) and the stat it is usually rolled with.
 */
export default class SkillData extends ItemBaseData {
  /** @override */
  static LOCALIZATION_PREFIXES = [...super.LOCALIZATION_PREFIXES, "CYPHER.Item.Skill"];

  /** @override */
  static defineSchema() {
    return {
      ...super.defineSchema(),
      level: new StringField({
        required: true,
        choices: () => labelChoices(CYPHER.skillLevels),
        initial: "trained"
      }),
      stat: new StringField({ required: true, blank: true, choices: CYPHER.stats }),
      // The kind of defense this skill covers: one per training (p. 23), starts chosen on that defense.
      defense: new StringField({
        required: true,
        blank: true,
        choices: () => ({ ...labelChoices(CYPHER.defenses), ...CYPHER.statDefenses })
      }),
      // Assets the character always has on this skill (INT-21), not the ones of a single roll.
      assets: integerField(0, { max: CYPHER.limits.maxAssetSteps })
    };
  }

  /** @override */
  prepareDerivedData() {
    /** Steps the skill eases a task by (negative for an inability). */
    this.steps = CYPHER.skillLevels[this.level].steps;
  }
}
