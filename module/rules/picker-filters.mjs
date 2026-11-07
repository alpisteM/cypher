/**
 * Filters of the item picker: groups of buttons that narrow the list by a value each entry carries
 * (its "facets"), such as a cypher's kind or a weapon's weight. Pure logic, no Foundry globals.
 */

/**
 * @typedef {object} PickerFilter
 * @property {string} key       Facet read from each entry.
 * @property {string} label     Group label (a localization key or plain text).
 * @property {"choice"|"select"|"toggle"} [mode="choice"]  Buttons, a drop-down, or one on/off button.
 * @property {{value: string, label: string}[]} [options]  Choice and select only.
 * @property {Record<string, string|string[]>} [when]  Shown only while these filters hold one of these
 *                                                       values (e.g. weight only for weapons and armor).
 */

/** System fields copied into an entry's facets when present. */
const FACET_FIELDS = ["kind", "powerLevel", "powerBoost", "nonstandard", "weight"];

/**
 * The facets of an Item or compendium index entry.
 * @param {{type: string, system?: object}} entry
 * @param {string} source  Where the entry comes from ("world" or a compendium id).
 * @returns {Record<string, string|boolean>}
 */
export function entryFacets(entry, source) {
  const facets = { type: entry.type, source };
  for (const key of FACET_FIELDS) {
    const value = entry.system?.[key];
    if (value !== undefined && value !== null && value !== "") facets[key] = value;
  }
  return facets;
}

/**
 * Whether a filter is shown under the current choices.
 * @param {PickerFilter} filter
 * @param {Record<string, string|boolean>} state
 * @returns {boolean}
 */
export function filterShown(filter, state) {
  return Object.entries(filter.when ?? {}).every(([key, values]) => [values].flat().includes(state[key]));
}

/**
 * Whether an entry passes every shown filter that has a value chosen.
 * @param {Record<string, string|boolean>} facets
 * @param {PickerFilter[]} filters
 * @param {Record<string, string|boolean>} state
 * @returns {boolean}
 */
export function passesFilters(facets = {}, filters, state) {
  return filters.every(filter => {
    const want = state[filter.key];
    if (!want || !filterShown(filter, state)) return true;
    return filter.mode === "toggle" ? facets[filter.key] === true : facets[filter.key] === want;
  });
}

/**
 * Set one filter, clearing the filters that it hides.
 * @param {PickerFilter[]} filters
 * @param {Record<string, string|boolean>} state
 * @param {string} key
 * @param {string|boolean} value  Empty or false clears it.
 * @returns {Record<string, string|boolean>}  A new state.
 */
export function setFilter(filters, state, key, value) {
  const next = { ...state, [key]: value };
  if (!value) delete next[key];
  for (const filter of filters) if (!filterShown(filter, next)) delete next[filter.key];
  return next;
}

/**
 * Only the filters that can narrow these entries: options no entry has are dropped, then choice
 * groups left with fewer than two options and toggles every entry (or none) has. A filter shown only
 * under a dropped one loses that condition.
 * @param {PickerFilter[]} filters
 * @param {{facets?: Record<string, string|boolean>}[]} entries
 * @returns {PickerFilter[]}
 */
export function usefulFilters(filters, entries) {
  const has = (key, value) => entries.some(entry => entry.facets?.[key] === value);
  const kept = [];
  for (const filter of filters) {
    if (filter.mode === "toggle") {
      if (has(filter.key, true) && entries.some(entry => entry.facets?.[filter.key] !== true))
        kept.push(filter);
      continue;
    }
    const options = (filter.options ?? []).filter(option => has(filter.key, option.value));
    if (options.length > 1) kept.push({ ...filter, options });
  }
  const keys = new Set(kept.map(filter => filter.key));
  return kept.map(filter => {
    if (!filter.when) return filter;
    const when = Object.fromEntries(Object.entries(filter.when).filter(([key]) => keys.has(key)));
    return { ...filter, when };
  });
}

/**
 * A drop-down of the places the entries come from: the world first, then each compendium (marked
 * `compendium`, so the drop-down can group them) in order of first appearance.
 * @param {{facets?: {source?: string}, sourceLabel?: string}[]} entries
 * @param {string} label
 * @returns {PickerFilter}
 */
export function sourceFilter(entries, label) {
  const options = new Map();
  for (const entry of entries) {
    const source = entry.facets?.source;
    if (source && !options.has(source)) options.set(source, entry.sourceLabel ?? source);
  }
  const list = [...options].map(([value, optionLabel]) => ({
    value,
    label: optionLabel,
    compendium: value !== "world"
  }));
  return {
    key: "source",
    label,
    mode: "select",
    options: [...list.filter(option => !option.compendium), ...list.filter(option => option.compendium)]
  };
}
