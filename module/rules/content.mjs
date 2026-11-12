/**
 * Rules for offering content: which items fit the world's genre, which items a bundle choice
 * accepts. Pure: no Foundry globals.
 */
import { CYPHER } from "../config.mjs";

/**
 * Whether an item fits a genre. An item without genre tags fits every genre; a genre whose tags are
 * null (Standard) or unknown (e.g. registered later by a setting module without tags) takes every item.
 * @param {Iterable<string>} itemGenres   The item's system.genres.
 * @param {string} genreKey               A key of CYPHER.genres (the world setting).
 * @param {object} [genres]               CYPHER.genres.
 * @param {string[]} [extraTags]          Tags accepted on top of the genre's (an add-on's artifacts).
 * @returns {boolean}
 */
export function fitsGenre(itemGenres, genreKey, genres = CYPHER.genres, extraTags = []) {
  const tags = [...(itemGenres ?? [])];
  if (!tags.length) return true;
  if (tags.some(tag => extraTags.includes(tag))) return true;
  const genre = genres[genreKey];
  if (!genre || genre.tags === null) return true;
  const accepted = genre.tags ?? [genreKey];
  return tags.some(tag => accepted.includes(tag));
}

/**
 * Whether an item answers a bundle choice ("one weapon of your choice", "a light or medium weapon").
 * @param {{type: string, system?: object}} item   An Item or a compendium index entry.
 * @param {{type: string, weights?: Iterable<string>, families?: Iterable<string>}} choose
 * @returns {boolean}
 */
export function matchesChoice(item, choose) {
  if (item.type !== choose.type) return false;
  const weights = [...(choose.weights ?? [])];
  const families = [...(choose.families ?? [])];
  if (weights.length && !weights.includes(item.system?.weight)) return false;
  if (families.length && !families.some(family => [...(item.system?.families ?? [])].includes(family)))
    return false;
  return true;
}

/**
 * The cypher tables content modules name in their manifests (flags.cypher.cypherTable).
 * @param {Iterable<{active: boolean, flags?: object}>} modules   game.modules.
 * @returns {string[]}  The tables of the active modules that name one, in order.
 */
export function moduleCypherTables(modules) {
  const tables = [];
  for (const module of modules) {
    const table = module.active && module.flags?.cypher?.cypherTable;
    if (table) tables.push(table);
  }
  return tables;
}

/**
 * The table to draw cyphers from: the first candidate that still exists, in order (the setting, then
 * a content module's), so a setting that points at a deleted table doesn't hide the module's.
 * @param {Array<string|null|undefined>} candidates
 * @param {(uuid: string) => boolean} exists
 * @returns {string|null}
 */
export function pickCypherTable(candidates, exists) {
  return candidates.find(uuid => uuid && exists(uuid)) ?? null;
}

/**
 * The genre setting value after Phase 6: "fantasy" became Dungeon Fantasy (Swords & Sorcery is now
 * its own genre); unknown values fall back to Standard.
 * @param {string} value
 * @param {object} [genres]
 * @returns {string}
 */
export function migrateGenre(value, genres = CYPHER.genres) {
  if (value === "fantasy") return "dungeonFantasy";
  // The Action rules became world settings of their own; migrateGenreSetting turns them on.
  if (value === "realWorldAction") return "realWorld";
  return value in genres ? value : "standard";
}
