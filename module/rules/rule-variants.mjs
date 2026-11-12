/**
 * Pure helpers for the Rules menu: the optional rules registry, the genre presets and what the genre
 * add-ons open in the pickers. No Foundry globals: covered by unit tests.
 */
import { CYPHER } from "../config.mjs";

/** The optional rules, in the menu's order. Each one is a world setting with the same key. */
export const OPTIONAL_RULE_KEYS = Object.freeze(Object.keys(CYPHER.optionalRules));

/** Settings a genre preset never suggests: the genre itself and the GM's own view of the pickers. */
const NEVER_SUGGESTED = new Set(["genre", "showAllGenres"]);

/**
 * A rule's localization keys.
 * @param {string} key
 * @returns {{name: string, hint: string}}
 */
export function ruleLabel(key) {
  const name = `${key.charAt(0).toUpperCase()}${key.slice(1)}`;
  return { name: `CYPHER.Rules.${name}.Name`, hint: `CYPHER.Rules.${name}.Hint` };
}

/**
 * The menu's sections: each group with its rules, in registry order. Empty groups are left out.
 * @param {object} [rules]   CYPHER.optionalRules.
 * @param {string[]} [groups] CYPHER.ruleGroups.
 * @returns {{group: string, keys: string[]}[]}
 */
export function ruleSections(rules = CYPHER.optionalRules, groups = CYPHER.ruleGroups) {
  return groups
    .map(group => ({ group, keys: Object.keys(rules).filter(key => rules[key].group === group) }))
    .filter(section => section.keys.length);
}

/**
 * The rules a genre suggests that differ from their current values. A preset only suggests: the GM
 * applies the rows or keeps the current values.
 * @param {string} genreKey
 * @param {Record<string, unknown>} current  The rules' current values.
 * @param {object} [genres]  CYPHER.genres.
 * @returns {{key: string, current: unknown, suggested: unknown}[]}
 */
export function genrePreset(genreKey, current = {}, genres = CYPHER.genres) {
  const preset = genres[genreKey]?.rules ?? {};
  return Object.entries(preset)
    .filter(([key, suggested]) => !NEVER_SUGGESTED.has(key) && current[key] !== suggested)
    .map(([key, suggested]) => ({ key, current: current[key], suggested }));
}

/**
 * What the add-ons switched on open in the pickers, whatever the genre, merged without repeats.
 * @param {Record<string, boolean>} enabled  Add-on key → on.
 * @param {object} [table]  CYPHER.addOns.
 * @returns {{flagTags: string[], abilities: string[], artifactGenres: string[]}}
 */
export function addOnContent(enabled = {}, table = CYPHER.addOns) {
  const merged = { flagTags: new Set(), abilities: new Set(), artifactGenres: new Set() };
  for (const [key, addOn] of Object.entries(table)) {
    if (enabled[key] !== true) continue;
    for (const field of Object.keys(merged)) for (const value of addOn[field] ?? []) merged[field].add(value);
  }
  return Object.fromEntries(Object.entries(merged).map(([field, values]) => [field, [...values]]));
}

/**
 * The Horror Mode range after one of the GM's banner buttons (GM's Guide p. 127). 0 is off; Start sets 2;
 * +1 has no maximum (the book gives none); −1 never goes under 2 (End turns it off).
 * @param {number} range  The current range.
 * @param {"start"|"up"|"down"|"end"|"keep"} action  "keep" only cleans the value (a broken one reads as 0).
 * @returns {number}
 */
export function horrorStep(range, action) {
  const current = Number.isInteger(range) && range >= 2 ? range : 0;
  switch (action) {
    case "start":
      return 2;
    case "up":
      return current ? current + 1 : 2;
    case "down":
      return current ? Math.max(current - 1, 2) : 0;
    case "end":
      return 0;
    default:
      return current;
  }
}

/**
 * The Horror Mode range a task stores when it is rolled (INT-28): the range while the Horror add-on is on
 * and Horror Mode has started, else 0.
 * @param {boolean} enabled  Whether the Horror add-on is on.
 * @param {number} range     The `horrorRange` setting.
 * @returns {number}
 */
export function taskHorrorRange(enabled, range) {
  return enabled === true && Number.isInteger(range) && range >= 2 ? range : 0;
}
