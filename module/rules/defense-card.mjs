/**
 * Pure bookkeeping for NPC attack cards: one defense result per character per card.
 * No Foundry globals: covered by unit tests.
 */
import { woundAfterDefense } from "./combat.mjs";
import { SEVERITIES } from "./wounds.mjs";

/**
 * @typedef {object} DefenseResult
 * @property {string} actor              The defending actor's UUID.
 * @property {boolean} [pending]         The defense was claimed and is being rolled.
 * @property {string} [user]             The user who claimed or made the defense.
 * @property {"block"|"dodge"|"shield"|"stat"|"none"} [defense]
 * @property {"avoided"|"reduced"|"taken"} [outcome]
 * @property {string|null} [wound]       Severity actually taken.
 * @property {boolean} [shield]          Whether a shield took the wound.
 * @property {{wounds: Record<string, number>, pool: number}|null} [hit]  What the hit changed.
 * @property {string} [takenBy]           The character who took the attack instead.
 */

/**
 * The key a result is stored under. Flag updates expand dotted keys, and actor UUIDs have dots.
 * @param {string} actorUuid
 * @returns {string}
 */
export function resultKey(actorUuid) {
  return String(actorUuid).replaceAll(".", "_");
}

/**
 * An actor's result on a card.
 * @param {Record<string, DefenseResult>} results
 * @param {string} actorUuid
 * @returns {DefenseResult|null}
 */
export function getResult(results, actorUuid) {
  return results?.[resultKey(actorUuid)] ?? null;
}

/**
 * Record an actor's result. An actor has at most one: a second one is refused, except that the user
 * who claimed a defense (a pending result) may settle it with the final result.
 * @param {Record<string, DefenseResult>} results
 * @param {string} actorUuid
 * @param {object} result
 * @returns {{ok: boolean, results: Record<string, DefenseResult>}}  The given results when refused.
 */
export function recordResult(results = {}, actorUuid, result) {
  const existing = getResult(results, actorUuid);
  const settles = existing?.pending && !result.pending && existing.user === result.user;
  if (existing && !settles) return { ok: false, results };
  // pending:false is explicit so a merge into stored flags overwrites a claimed (pending) result.
  return {
    ok: true,
    results: { ...results, [resultKey(actorUuid)]: { pending: false, ...result, actor: actorUuid } }
  };
}

/**
 * Remove an actor's result (the GM resets it, or a claimed defense is cancelled).
 * @param {Record<string, DefenseResult>} results
 * @param {string} actorUuid
 * @returns {Record<string, DefenseResult>}
 */
export function resetResult(results = {}, actorUuid) {
  const key = resultKey(actorUuid);
  return Object.fromEntries(Object.entries(results).filter(([k]) => k !== key));
}

/**
 * Whether a character can take an attack that hit another (p. 308). Only a hit in full: a block that
 * reduced the wound stays by hand, and a hit given back with Undo leaves nothing to take.
 * @param {DefenseResult|null} result  The character who was hit.
 * @param {string} [takerUuid]         Who steps in, if known yet.
 * @returns {boolean}
 */
export function canTakeAttack(result, takerUuid) {
  return (
    !!result &&
    !result.pending &&
    !result.undone &&
    result.outcome === "taken" &&
    !result.takenBy &&
    result.actor !== takerUuid
  );
}

/**
 * What a hit changed on a character, so it can be given back if someone else takes the attack. Measured
 * rather than worked out, since wounds roll over and Pool damage can become a wound.
 * @param {{wounds: object, pool: number}} before
 * @param {{wounds: object, pool: number}} after
 * @returns {{wounds: Record<string, number>, pool: number}}
 */
export function hitTaken(before, after) {
  return {
    wounds: Object.fromEntries(
      SEVERITIES.map(severity => [severity, after.wounds[severity].value - before.wounds[severity].value])
    ),
    pool: before.pool - after.pool
  };
}

/**
 * Give back a hit, keeping whatever happened to the character since.
 * @param {{wounds: object, pool: {value: number, max: number}}} current
 * @param {{wounds: Record<string, number>, pool: number}|null} [hit]  Null on a card with none recorded.
 * @returns {{wounds: Record<string, number>, pool: number, clean: boolean}}
 *   `clean` is false when it couldn't all be given back: the rest is fixed by hand.
 */
export function undoHit({ wounds, pool }, hit) {
  const values = Object.fromEntries(
    SEVERITIES.map(severity => [severity, Math.max(wounds[severity].value - (hit?.wounds[severity] ?? 0), 0)])
  );
  const clean = !!hit && SEVERITIES.every(severity => wounds[severity].value >= hit.wounds[severity]);
  const restored = Math.min(pool.value + (hit?.pool ?? 0), pool.max);
  return { wounds: values, pool: Math.max(restored, pool.value), clean };
}

/**
 * The defenses a card offers against an attack: a stat attack is defended with that stat only;
 * otherwise Block, Dodge and, with a usable shield, Shield. Not defending is always possible.
 * @param {{stat?: string}} attack
 * @param {object} [options]
 * @param {boolean} [options.shield=false]  Whether the defender has an equipped, unbroken shield.
 * @returns {Array<"block"|"dodge"|"shield"|"stat"|"none">}
 */
export function defenseChoices(attack, { shield = false } = {}) {
  if (attack?.stat) return ["stat", "none"];
  return ["block", "dodge", ...(shield && shieldAllowed(attack?.count ?? 1) ? ["shield"] : []), "none"];
}

/**
 * Two parts of a hit together, as `hitTaken` measures them: a pending defense applies its wound and its
 * Pool damage with separate buttons, and Take the attack gives back the sum.
 * @param {{wounds: Record<string, number>, pool: number}|null} a  Null when nothing was applied yet.
 * @param {{wounds: Record<string, number>, pool: number}} b
 * @returns {{wounds: Record<string, number>, pool: number}}
 */
export function addHits(a, b) {
  return {
    wounds: Object.fromEntries(
      SEVERITIES.map(severity => [severity, (a?.wounds[severity] ?? 0) + (b?.wounds[severity] ?? 0)])
    ),
    pool: (a?.pool ?? 0) + (b?.pool ?? 0)
  };
}

/**
 * The wounds a defender takes from an NPC attack, in order (GM p. 156). Each of `count` wounds is lowered
 * one step by a successful block (a shield counts as a block); a successful dodge or stat defense avoids
 * them all, but an `onDodge` wound is still taken once on a successful dodge (INT-24).
 * @param {{wound?: string, count?: number, onDodge?: string|null}} attack
 * @param {{defense: "block"|"dodge"|"shield"|"stat"|"none", success: boolean}} result
 * @returns {string[]}
 */
export function attackWounds({ wound, count = 1, onDodge = null }, { defense, success }) {
  if (defense === "dodge" && success) return onDodge ? [onDodge] : [];
  if (!wound) return [];
  const kind = defense === "shield" ? "block" : defense;
  const passes =
    defense === "none" ? wound : woundAfterDefense(wound, kind === "stat" ? "dodge" : kind, success);
  return passes ? Array(Math.max(count, 1)).fill(passes) : [];
}

/**
 * Whether an attack's Pool damage lands. Normally whenever the attack was not avoided (INT-20); Pool
 * damage that ignores Armor cannot be dodged or blocked, only a successful stat defense resists it
 * (GM p. 156).
 * @param {{outcome: string, ignoreArmor?: boolean, defense: string, success: boolean}} options
 * @returns {boolean}
 */
export function poolDamageLands({ outcome, ignoreArmor = false, defense, success }) {
  if (!ignoreArmor) return outcome !== "avoided";
  return !(defense === "stat" && success);
}

/**
 * Whether a shield may be used: only against a single wound. With several, the book says nothing, so the
 * reduced wounds are taken as usual.
 * @param {number} count
 * @returns {boolean}
 */
export function shieldAllowed(count) {
  return count === 1;
}
