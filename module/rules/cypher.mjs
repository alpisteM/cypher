import { CYPHER } from "../config.mjs";

/**
 * Pure helpers for cyphers. No Foundry globals: covered by unit tests.
 */

/**
 * How a character's cyphers compare with their cypher limit.
 * @param {number} count   Cyphers carried.
 * @param {number} limit   Cypher limit.
 * @returns {{count: number, limit: number, space: number, over: boolean}}
 */
export function cypherSpace(count, limit) {
  const carried = Math.max(Number(count) || 0, 0);
  const max = Math.max(Number(limit) || 0, 0);
  return { count: carried, limit: max, space: Math.max(max - carried, 0), over: carried > max };
}

/**
 * A cypher's level is fixed by its kind: nonphysical 4, manifest 6 (pp. 267-268). An unknown kind
 * counts as nonphysical; the caller logs the warning.
 * @param {string} kind
 * @returns {number}
 */
export function cypherLevel(kind) {
  return CYPHER.cypherLevels[kind] ?? CYPHER.cypherLevels.subtle;
}
