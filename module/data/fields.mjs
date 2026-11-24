/**
 * Small factories for fields shared by several data models.
 */
import { CYPHER } from "../config.mjs";

const { BooleanField, NumberField, SchemaField, StringField } = foundry.data.fields;

/**
 * A required, non-negative integer.
 * @param {number} initial
 * @param {object} [options]  Extra NumberField options (e.g. `max`, or `min: null` to allow negatives).
 * @returns {NumberField}
 */
export function integerField(initial, options = {}) {
  return new NumberField({ required: true, nullable: false, integer: true, min: 0, initial, ...options });
}

/**
 * Turn a config table whose entries are `{label, ...}` into choices for a StringField.
 * @param {Record<string, {label: string}>} table
 * @returns {Record<string, string>}
 */
export function labelChoices(table) {
  return Object.fromEntries(Object.entries(table).map(([key, { label }]) => [key, label]));
}

/**
 * What a creature's attack or ability costs a character who fails to defend: the fields an NPC attack
 * and a creature ability's defense share, so the attack card reads either one the same way.
 * @param {object} [options]
 * @param {string} [options.wound]  The initial wound ("" for none).
 * @returns {Record<string, DataField>}
 */
export function hazardFields({ wound = "minor" } = {}) {
  return {
    // Blank means the hazard deals no wound, only its Pool damage (disease, poison, psychic).
    wound: new StringField({
      required: true,
      blank: true,
      choices: () => labelChoices(CYPHER.wounds),
      initial: wound
    }),
    // Wounds the attack inflicts; one defense covers them all (GM p. 156).
    count: integerField(1, { min: 1, max: 5 }),
    // A wound taken even on a successful dodge, once (INT-24). Blank means none.
    onDodge: new StringField({
      required: true,
      blank: true,
      choices: () => labelChoices(CYPHER.wounds),
      initial: ""
    }),
    ignoreArmor: new BooleanField(),
    // The hazard's own level; 0 means the NPC's level.
    level: integerField(0, { max: CYPHER.limits.maxLevelSchema }),
    area: new BooleanField(),
    // Blank means the target defends with Block or Dodge instead of rolling a stat.
    stat: new StringField({ required: true, blank: true, choices: () => CYPHER.stats, initial: "" }),
    poolDamage: new SchemaField({
      stat: new StringField({ required: true, blank: true, choices: () => CYPHER.stats, initial: "" }),
      amount: integerField(0)
    })
  };
}
