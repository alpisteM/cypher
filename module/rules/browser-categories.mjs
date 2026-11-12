/**
 * The compendium browser's categories (its tabs), the filters of each and the genre test of an
 * entry. Pure: no Foundry globals; the config is passed in.
 */
import { fitsGenre } from "./content.mjs";
import { valueOptions } from "./picker-filters.mjs";

/**
 * @typedef {object} BrowserCategory
 * @property {string} key      Tab key (also the localization key under CYPHER.Browser.Category).
 * @property {string[]} types  Item types listed in the tab.
 * @property {string} icon     Font Awesome class of the tab.
 */

/** @type {BrowserCategory[]} */
export const BROWSER_CATEGORIES = [
  { key: "type", types: ["type"], icon: "fa-solid fa-user-shield" },
  { key: "descriptor", types: ["descriptor"], icon: "fa-solid fa-feather" },
  { key: "focus", types: ["focus"], icon: "fa-solid fa-bullseye" },
  { key: "species", types: ["species"], icon: "fa-solid fa-dna" },
  { key: "ability", types: ["ability"], icon: "fa-solid fa-bolt" },
  { key: "skill", types: ["skill"], icon: "fa-solid fa-graduation-cap" },
  { key: "cypher", types: ["cypher"], icon: "fa-solid fa-microchip" },
  { key: "artifact", types: ["artifact"], icon: "fa-solid fa-gem" },
  { key: "equipment", types: ["weapon", "armor", "equipment"], icon: "fa-solid fa-toolbox" }
];

/**
 * The category that lists an Item type.
 * @param {string} itemType
 * @returns {string|undefined}
 */
export function categoryFor(itemType) {
  return BROWSER_CATEGORIES.find(category => category.types.includes(itemType))?.key;
}

/**
 * Options from a config map whose values are labels or {label} objects.
 * @param {Record<string, string|{label: string}>} map
 * @returns {{value: string, label: string}[]}
 */
const configOptions = map =>
  Object.entries(map).map(([value, entry]) => ({ value, label: entry.label ?? entry }));

/**
 * The filters of a category, before they are reduced to those that can narrow its entries. The
 * source filter every tab has is added by the browser.
 * @param {string} key  Category key.
 * @param {object} CYPHER  The system config.
 * @param {{facets?: object}[]} entries  The category's entries (for filters whose options come from them).
 * @returns {import("./picker-filters.mjs").PickerFilter[]}
 */
export function categoryFilters(key, CYPHER, entries) {
  switch (key) {
    case "ability":
      return [
        {
          key: "tier",
          label: "CYPHER.Item.Ability.FIELDS.tier.label",
          options: valueOptions(entries, "tier")
        },
        {
          key: "origin",
          label: "CYPHER.Item.Ability.FIELDS.origin.label",
          options: configOptions(CYPHER.abilityOrigins)
        },
        { key: "pools", label: "CYPHER.Browser.Filter.CostPool", options: configOptions(CYPHER.stats) },
        {
          key: "activation",
          label: "CYPHER.Item.Ability.FIELDS.activation.label",
          options: configOptions(CYPHER.abilityActivations)
        }
      ];
    case "cypher": {
      const field = name => `CYPHER.Item.Cypher.FIELDS.${name}.label`;
      return [
        { key: "kind", label: field("kind"), options: configOptions(CYPHER.cypherKinds) },
        {
          key: "powerLevel",
          label: field("powerLevel"),
          when: { kind: "manifest" },
          options: configOptions(CYPHER.cypherPowerLevels)
        },
        { key: "nonstandard", label: field("nonstandard"), mode: "toggle" },
        { key: "powerBoost", label: field("powerBoost"), mode: "toggle" }
      ];
    }
    case "artifact":
      return [
        {
          key: "level",
          label: "CYPHER.Item.Artifact.FIELDS.level.label",
          options: valueOptions(entries, "level")
        }
      ];
    case "equipment":
      return [
        {
          key: "itemType",
          label: "CYPHER.Picker.ItemType",
          options: [
            { value: "weapon", label: "TYPES.Item.weapon" },
            { value: "armor", label: "TYPES.Item.armor" },
            { value: "shield", label: "CYPHER.Browser.Filter.Shield" },
            { value: "equipment", label: "TYPES.Item.equipment" }
          ]
        },
        {
          key: "weight",
          label: "CYPHER.Item.Weapon.FIELDS.weight.label",
          when: { itemType: ["weapon", "armor"] },
          options: configOptions(CYPHER.weaponWeights)
        },
        {
          key: "price",
          label: "CYPHER.Item.Physical.FIELDS.price.label",
          options: configOptions(CYPHER.prices)
        },
        {
          key: "families",
          label: "CYPHER.Item.Weapon.FIELDS.families.label",
          when: { itemType: "weapon" },
          options: configOptions(CYPHER.weaponFamilies)
        }
      ];
    default:
      return [];
  }
}

/**
 * Whether an entry carries the magic tag (`flags.cypher.tags`): a fantasy genre ability tagged Magic, or
 * a magic focus of the Magic add-on.
 * @param {{flags?: object}} entry  Index entry or Item.
 * @returns {boolean}
 */
export function isMagicTagged(entry) {
  return [...(entry.flags?.cypher?.tags ?? [])].includes("magic");
}

/**
 * Whether an entry falls outside the world's genre. A genre ability follows the genre's ability lists
 * (every list when the genre names none); any other item follows its genre tags. The add-ons switched on
 * (see `addOnContent`) open their tagged items, ability lists and artifacts in any genre.
 * @param {{type: string, system?: object, flags?: object}} entry  Index entry or Item.
 * @param {string} genreKey
 * @param {object} CYPHER  The system config.
 * @param {{flagTags?: string[], abilities?: string[], artifactGenres?: string[]}} [addOns]
 * @returns {boolean}
 */
export function outOfGenre(entry, genreKey, CYPHER, addOns = {}) {
  const system = entry.system ?? {};
  const flagTags = addOns.flagTags ?? [];
  if (flagTags.length && [...(entry.flags?.cypher?.tags ?? [])].some(tag => flagTags.includes(tag)))
    return false;
  if (entry.type === "ability" && system.origin === "genre") {
    const lists = CYPHER.genres[genreKey]?.abilities;
    // No list named means every list: an add-on never narrows that.
    if (!lists?.length) return false;
    return ![...lists, ...(addOns.abilities ?? [])].includes(system.genreList);
  }
  const extra = entry.type === "artifact" ? (addOns.artifactGenres ?? []) : [];
  return !fitsGenre(system.genres, genreKey, CYPHER.genres, extra);
}
