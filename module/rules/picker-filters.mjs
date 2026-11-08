/**
 * Filters of the compendium browser: groups of buttons that narrow the list by a value each entry
 * carries (its "facets"), such as a cypher's kind or a weapon's weight. A facet may be a list (an
 * ability's cost Pools, a weapon's families); a list matches a value it includes. Pure logic, no
 * Foundry globals.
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
const FACET_FIELDS = [
  "kind",
  "powerLevel",
  "powerBoost",
  "nonstandard",
  "weight",
  "origin",
  "activation",
  "price"
];

/** Numeric system fields copied as strings, so they match the values of filter buttons. */
const NUMBER_FIELDS = ["tier", "level"];

/** Item types whose facets carry an item type for the Equipment filter (a shield is its own value). */
const PHYSICAL_TYPES = ["weapon", "armor", "equipment"];

/**
 * A list field (array or Set) as an array of strings; null when it is empty or absent.
 * @param {Iterable<string>|undefined} value
 * @returns {string[]|null}
 */
function listFacet(value) {
  if (!value || typeof value === "string" || typeof value[Symbol.iterator] !== "function") return null;
  const list = [...value].map(String);
  return list.length ? list : null;
}

/**
 * The facets of an Item or compendium index entry.
 * @param {{type: string, system?: object}} entry
 * @param {string} source  Where the entry comes from ("world" or a compendium id).
 * @returns {Record<string, string|boolean|string[]>}
 */
export function entryFacets(entry, source) {
  const facets = { type: entry.type, source };
  const system = entry.system ?? {};
  for (const key of FACET_FIELDS) {
    const value = system[key];
    if (value !== undefined && value !== null && value !== "") facets[key] = value;
  }
  for (const key of NUMBER_FIELDS) {
    if (Number.isFinite(system[key])) facets[key] = String(system[key]);
  }
  const pools = listFacet(system.cost?.pools);
  if (pools) facets.pools = pools;
  const families = listFacet(system.families);
  if (families) facets.families = families;
  if (PHYSICAL_TYPES.includes(entry.type)) facets.itemType = system.shield ? "shield" : entry.type;
  return facets;
}

/**
 * Whether a facet holds a value: equal to it or, for a list, including it.
 * @param {string|boolean|string[]|undefined} facet
 * @param {string|boolean} value
 * @returns {boolean}
 */
const facetHas = (facet, value) => (Array.isArray(facet) ? facet.includes(value) : facet === value);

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
    return filter.mode === "toggle" ? facets[filter.key] === true : facetHas(facets[filter.key], want);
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
  const has = (key, value) => entries.some(entry => facetHas(entry.facets?.[key], value));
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

/**
 * The distinct values entries hold for a facet, as filter options: in numeric order when every value
 * is a number, otherwise in alphabetical order.
 * @param {{facets?: Record<string, string|boolean|string[]>}[]} entries
 * @param {string} key
 * @param {(value: string) => string} [label]  Option label for a value (the value itself by default).
 * @returns {{value: string, label: string}[]}
 */
export function valueOptions(entries, key, label = value => value) {
  const values = new Set();
  for (const entry of entries) {
    const facet = entry.facets?.[key];
    if (facet === undefined || facet === null || facet === "") continue;
    for (const value of [facet].flat()) values.add(String(value));
  }
  const list = [...values];
  const numeric = list.every(value => value.trim() !== "" && Number.isFinite(Number(value)));
  list.sort(numeric ? (a, b) => Number(a) - Number(b) : (a, b) => a.localeCompare(b));
  return list.map(value => ({ value, label: label(value) }));
}
