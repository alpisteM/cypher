/**
 * Small factories for fields shared by several data models.
 */
const { NumberField } = foundry.data.fields;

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
