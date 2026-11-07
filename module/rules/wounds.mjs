/**
 * Pure wound helpers. No Foundry globals: covered by unit tests.
 *
 * A wound track is `{ minor: {value, max}, moderate: {value, max}, major: {value, max} }`.
 */
import { CYPHER } from "../config.mjs";

/** Severities in roll-over order. */
export const SEVERITIES = Object.freeze(Object.keys(CYPHER.wounds));

/**
 * Severity of the wound produced by Pool damage that spilled past 0.
 * @param {number} amount
 * @returns {"minor"|"moderate"|"major"|null}
 */
export function woundFromPoolDamage(amount) {
  return CYPHER.poolDamageWounds.find(entry => amount >= entry.min)?.severity ?? null;
}

/**
 * Apply damage to a Pool. Damage beyond what the Pool holds converts to a wound.
 * @param {number} value   Current Pool value.
 * @param {number} damage
 * @returns {{value: number, excess: number, wound: string|null}}
 */
export function damagePool(value, damage) {
  const current = Math.max(value, 0);
  const amount = Math.max(damage, 0);
  const excess = Math.max(amount - current, 0);
  return { value: Math.max(current - amount, 0), excess, wound: woundFromPoolDamage(excess) };
}

/**
 * Take wounds of a severity. When a severity is full, further wounds roll over to the next one.
 * Returns a new track; the input is not modified.
 * @param {object} track
 * @param {string} severity
 * @param {number} [count=1]
 * @returns {object}
 */
export function takeWounds(track, severity, count = 1) {
  const result = cloneTrack(track);
  let index = SEVERITIES.indexOf(severity);
  if (index < 0) throw new Error(`Unknown wound severity: ${severity}`);
  let remaining = Math.max(Math.trunc(count), 0);
  while (remaining > 0 && index < SEVERITIES.length) {
    const box = result[SEVERITIES[index]];
    const taken = Math.min(Math.max(box.max - box.value, 0), remaining);
    box.value += taken;
    remaining -= taken;
    index++;
  }
  return result;
}

/**
 * Remove wounds of one severity (rallying, treatment, rest). Never rolls back.
 * @param {object} track
 * @param {string} severity
 * @param {number} [count=1]
 * @returns {object}
 */
export function healWounds(track, severity, count = 1) {
  const result = cloneTrack(track);
  const box = result[severity];
  if (!box) throw new Error(`Unknown wound severity: ${severity}`);
  box.value = Math.max(box.value - Math.max(Math.trunc(count), 0), 0);
  return result;
}

/**
 * Steps by which all actions are hindered: one when every moderate box is filled, one per major wound.
 * @param {object} track
 * @returns {number}
 */
export function woundHindrance(track) {
  const { moderate, major } = track;
  const moderateFull = moderate.max > 0 && moderate.value >= moderate.max ? 1 : 0;
  return moderateFull + Math.min(Math.max(major.value, 0), major.max);
}

/**
 * Whether a character's actions are desperate (optional Action rules, p. 35): at least two moderate
 * wounds or at least one major wound.
 * @param {object} track
 * @returns {boolean}
 */
export function desperateAction(track) {
  // A hand-edited value above its maximum counts as the maximum.
  const count = ({ value, max }) => Math.min(value, max);
  return count(track.moderate) >= 2 || count(track.major) >= 1;
}

/**
 * Whether the character has taken their last major wound.
 * @param {object} track
 * @returns {boolean}
 */
export function isDead(track) {
  return track.major.max > 0 && track.major.value >= track.major.max;
}

/**
 * @param {object} track
 * @returns {object}
 */
function cloneTrack(track) {
  return Object.fromEntries(SEVERITIES.map(s => [s, { value: track[s].value, max: track[s].max }]));
}
