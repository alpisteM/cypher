import { BROWSER_CATEGORIES, isMagicTagged, outOfGenre } from "../rules/browser-categories.mjs";
import { visibleSources } from "../rules/browser-narrow.mjs";
import { entryFacets } from "../rules/picker-filters.mjs";
import { activeAddOns, getSetting } from "../settings.mjs";

/**
 * @typedef {object} BrowserEntry
 * @property {string} uuid
 * @property {string} name
 * @property {string} [img]
 * @property {string} [hint]           Short text after the name (e.g. the tier).
 * @property {string} sourceLabel      Name of the world or compendium in the Source filter.
 * @property {string} sourceTooltip    Tooltip of the world or compendium icon after the name.
 * @property {boolean} outOfGenre      Outside the world's genre (hidden unless the GM shows every genre).
 * @property {string|null} magic       Tooltip of the Magic tag, for an entry tagged Magic; else null.
 * @property {Record<string, string|boolean|string[]>} facets  Values the filters read.
 * @property {object} raw              The index entry or world Item the entry was built from.
 */

/**
 * Index fields read from Item compendia, so lists can be filtered without loading documents.
 */
export const INDEX_FIELDS = [
  "system.tier",
  "system.origin",
  "system.activation",
  "system.cost.pools",
  "system.genreList",
  "system.genres",
  "system.weight",
  "system.families",
  "system.price",
  "system.level",
  "system.shield",
  "system.kind",
  "system.powerLevel",
  "system.powerBoost",
  "system.nonstandard",
  "flags.cypher.realWorldData",
  "flags.cypher.tags"
];

/**
 * The tooltip of an entry's Magic tag: the GM's veto for a genre ability, the add-on for anything else.
 * Null for an entry with no magic tag.
 * @param {{type: string, flags?: object}} entry
 * @returns {string|null}
 */
function magicTag(entry) {
  if (!isMagicTagged(entry)) return null;
  return game.i18n.localize(
    entry.type === "ability" ? "CYPHER.Rules.Magic.AbilityHint" : "CYPHER.Rules.Magic.ItemHint"
  );
}

/** Whether an index entry or Item is the Real-World Character data document, not a real type. */
export const isRealWorldData = entry => !!foundry.utils.getProperty(entry, "flags.cypher.realWorldData");

/**
 * Item compendia that feed the browser: visible ones the GM has not switched off in the content
 * sources setting.
 * @returns {CompendiumCollection[]}
 */
export function contentPacks() {
  return visibleSources(game.packs, getSetting("disabledSources"));
}

/**
 * The Real-World Character data document (equipment bundle and backgrounds), from the enabled
 * compendia; null when no compendium holds it.
 * @returns {Promise<Item|null>}
 */
export async function realWorldData() {
  for (const pack of contentPacks()) {
    const index = await pack.getIndex({ fields: ["type", ...INDEX_FIELDS] });
    const entry = index.find(isRealWorldData);
    if (entry) return pack.getDocument(entry._id);
  }
  return null;
}

/**
 * Browser entries for Items named by UUID, wherever they are (a pack switched off in Content
 * Sources, for instance). Unresolved UUIDs are skipped.
 * @param {string[]} uuids
 * @returns {Promise<BrowserEntry[]>}
 */
export async function entriesFromUuids(uuids) {
  const genre = getSetting("genre");
  const addOns = activeAddOns();
  const items = await Promise.all(uuids.map(uuid => fromUuid(uuid).catch(() => null)));
  return items
    .filter(item => item instanceof Item)
    .map(item => {
      const label = item.pack
        ? (game.packs.get(item.pack)?.title ?? item.pack)
        : game.i18n.localize("CYPHER.Picker.WorldItems");
      return {
        uuid: item.uuid,
        name: item.name,
        img: item.img,
        sourceLabel: label,
        sourceTooltip: item.pack ? game.i18n.format("CYPHER.Picker.FromCompendium", { name: label }) : label,
        outOfGenre: outOfGenre(item, genre, CONFIG.CYPHER, addOns),
        magic: magicTag(item),
        facets: entryFacets(item, item.pack ?? "world"),
        raw: item
      };
    });
}

/**
 * Every entry of a browser category the user can see: world Items they have permission to see and
 * the index of the enabled compendia, without importing anything. Sorted by name.
 * @param {string} categoryKey
 * @returns {Promise<BrowserEntry[]>}
 */
export async function browserEntries(categoryKey) {
  const types = BROWSER_CATEGORIES.find(category => category.key === categoryKey)?.types ?? [];
  const genre = getSetting("genre");
  const addOns = activeAddOns();
  const { CYPHER } = CONFIG;
  const worldLabel = game.i18n.localize("CYPHER.Picker.WorldItems");
  const entries = game.items
    .filter(item => types.includes(item.type) && item.visible && !isRealWorldData(item))
    .map(item => ({
      uuid: item.uuid,
      name: item.name,
      img: item.img,
      sourceLabel: worldLabel,
      sourceTooltip: worldLabel,
      outOfGenre: outOfGenre(item, genre, CYPHER, addOns),
      magic: magicTag(item),
      facets: entryFacets(item, "world"),
      raw: item
    }));
  for (const pack of contentPacks()) {
    const index = await pack.getIndex({ fields: ["type", ...INDEX_FIELDS] });
    const tooltip = game.i18n.format("CYPHER.Picker.FromCompendium", { name: pack.title });
    for (const entry of index) {
      if (!types.includes(entry.type) || isRealWorldData(entry)) continue;
      entries.push({
        uuid: entry.uuid,
        name: entry.name,
        img: entry.img,
        sourceLabel: pack.title,
        sourceTooltip: tooltip,
        outOfGenre: outOfGenre(entry, genre, CYPHER, addOns),
        magic: magicTag(entry),
        facets: entryFacets(entry, pack.collection),
        raw: entry
      });
    }
  }
  return entries.sort((a, b) => a.name.localeCompare(b.name));
}
