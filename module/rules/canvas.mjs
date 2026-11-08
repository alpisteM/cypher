/**
 * Pure helpers for what the canvas shows: the range category of a ruler distance, the Pool ring's
 * angles, a character's worst wound and the defeated transition. No Foundry globals: covered by unit tests.
 */
import { CYPHER } from "../config.mjs";

/** Range categories in order, nearest first. */
const RANGE_ORDER = ["immediate", "short", "long", "veryLong"];

/** The Pools on the ring, clockwise from the top, and the arc each one spans (degrees). */
const RING_STATS = ["might", "speed", "intellect"];
const SEGMENT_SPAN = 110;

/**
 * Which of the book's unit systems a scene's grid units are.
 * @param {string} units
 * @returns {"ft"|"m"|null}
 */
export function rangeUnitSystem(units) {
  if (typeof units !== "string") return null;
  const key = units.trim().toLowerCase().replace(/\.$/, "");
  for (const [system, names] of Object.entries(CYPHER.rangeUnits)) if (names.includes(key)) return system;
  return null;
}

/**
 * The range category of a measured distance (p. 296). Each limit is inclusive.
 * @param {number} distance
 * @param {string} units  The scene's grid units.
 * @returns {"immediate"|"short"|"long"|"veryLong"|"beyond"|null}  Null for other units or a bad distance.
 */
export function rangeCategory(distance, units) {
  const system = rangeUnitSystem(units);
  if (!system || !Number.isFinite(distance) || distance < 0) return null;
  const limits = CYPHER.rangeLimits[system];
  return RANGE_ORDER.find(category => distance <= limits[category]) ?? "beyond";
}

/**
 * The three Pool segments of the token ring, in degrees clockwise from 12 o'clock: Might on top, Speed
 * lower right, Intellect lower left. Each fills from its start in proportion to value / max.
 * @param {Record<string, {value: number, max: number}>} pools
 * @returns {{stat: string, start: number, end: number, fillEnd: number}[]}
 */
export function poolRingSegments(pools) {
  return RING_STATS.map((stat, index) => {
    const start = index * 120 - SEGMENT_SPAN / 2;
    const { value = 0, max = 0 } = pools?.[stat] ?? {};
    const ratio = max > 0 ? Math.min(Math.max(value / max, 0), 1) : 0;
    return { stat, start, end: start + SEGMENT_SPAN, fillEnd: start + SEGMENT_SPAN * ratio };
  });
}

/**
 * The most severe wound a character has taken.
 * @param {Record<string, {value: number}>} track
 * @returns {"major"|"moderate"|"minor"|null}
 */
export function worstWound(track) {
  return ["major", "moderate", "minor"].find(severity => track?.[severity]?.value > 0) ?? null;
}

/**
 * Store whether an actor was dead before an update. The options object is shared by every document of a
 * batch update, so the state is kept per actor id.
 * @param {object} options  The update options.
 * @param {string} id       The actor's id.
 * @param {boolean} dead
 * @returns {object}        The options.
 */
export function rememberDead(options, id, dead) {
  options.cypherWasDead ??= {};
  options.cypherWasDead[id] = !!dead;
  return options;
}

/**
 * What the defeated automation does after an update.
 * @param {boolean|undefined} wasDead  Before the update; anything but a boolean means unknown.
 * @param {boolean} isDead             After the update.
 * @returns {"mark"|"unmark"|null}
 */
export function defeatedChange(wasDead, isDead) {
  if (typeof wasDead !== "boolean" || wasDead === !!isDead) return null;
  return isDead ? "mark" : "unmark";
}
