/**
 * Pure Active Effect helpers: which effects a recovery ends, when an item's passive effect is not in
 * use, and a Pool against a maximum an effect lowered. No Foundry globals: covered by unit tests.
 */
import { CYPHER } from "../config.mjs";

/** The recoveries that end effects, shortest first. The one-action recovery ends none. */
const THRESHOLDS = Object.freeze(Object.keys(CYPHER.recoveryExpiry));

/**
 * The expiry events a recovery fires: its own and those of every shorter threshold, since an effect
 * lasts "until you use a ten-minute or longer recovery". The one-action recovery fires none.
 * @param {string} key  Key in `CYPHER.recoveries`.
 * @returns {string[]}
 */
export function recoveryExpiryEvents(key) {
  const index = THRESHOLDS.indexOf(key);
  return THRESHOLDS.slice(0, index + 1).map(threshold => CYPHER.recoveryExpiry[threshold].event);
}

/**
 * The effects a recovery ends: those whose end is one of its events. An effect that also has a duration
 * still running keeps going, as in core (the event only ends it once the duration is reached).
 * @template {{expiry?: string|null, remaining?: number|null}} T
 * @param {T[]} effects  Each with its `duration.expiry` and `duration.remaining`.
 * @param {string} key   The recovery used.
 * @returns {T[]}
 */
export function endedByRecovery(effects, key) {
  const events = recoveryExpiryEvents(key);
  return effects.filter(
    ({ expiry, remaining }) => events.includes(expiry) && !(Number.isFinite(remaining) && remaining > 0)
  );
}

/**
 * Why an item's passive effect does not reach its owner: the item is not equipped (only for types that
 * can be), a shield is broken, or an artifact is depleted. Everything else is always in use.
 * @param {{type: string, system: object}} item
 * @returns {"unequipped"|"broken"|"depleted"|null}
 */
export function suppressionReason({ type, system = {} }) {
  if (system.equipped === false) return "unequipped";
  if (type === "equipment" && system.shield && system.broken) return "broken";
  if (type === "artifact" && system.depleted) return "depleted";
  return null;
}

/**
 * A Pool's current value against a maximum an effect lowered (INT-34): never above that maximum while
 * it is lowered. With the maximum as stored or raised, the value is left alone: raising it adds no
 * points, and a stored value above its maximum (Perfected Form, p. 227) stays.
 * @param {object} pool
 * @param {number} pool.value      The stored value.
 * @param {number} pool.max        The maximum after effects.
 * @param {number} pool.sourceMax  The stored maximum.
 * @returns {number}
 */
export function clampedPool({ value, max, sourceMax }) {
  return max < sourceMax ? Math.min(value, Math.max(max, 0)) : value;
}

/**
 * Where an effect is listed and why: Active, or Inactive with the reason. A reason from the item comes
 * first (the switch cannot bring the effect back), then an ended duration, then the switch.
 * @param {object} effect
 * @param {boolean} effect.disabled
 * @param {string|null} [effect.reason]   From `suppressionReason`.
 * @param {boolean} [effect.expired]
 * @returns {{active: boolean, reason: "unequipped"|"broken"|"depleted"|"expired"|"off"|null}}
 */
export function effectState({ disabled, reason = null, expired = false }) {
  const why = reason ?? (expired ? "expired" : disabled ? "off" : null);
  return { active: !why, reason: why };
}
