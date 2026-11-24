/**
 * Pure helpers for creature abilities and the follow-ups of NPC attacks: what an ability's defense
 * puts on the attack card, and what a defender's row on that card still offers. No Foundry globals:
 * covered by unit tests.
 */
import { hitLanded } from "./automation.mjs";

/** The fields of an NPC attack that an ability's defense fills in. */
const HAZARD_KEYS = ["wound", "count", "onDodge", "ignoreArmor", "level", "area", "stat"];

/**
 * An ability's defense as the attack the card is built from.
 * @param {{name: string, id: string, defense: object}} ability
 * @returns {object}
 */
export function abilityHazard({ id, name, defense }) {
  const hazard = { id, name };
  for (const key of HAZARD_KEYS) hazard[key] = defense[key];
  hazard.onDodge = defense.onDodge || null;
  hazard.poolDamage = { stat: defense.poolDamage?.stat ?? "", amount: defense.poolDamage?.amount ?? 0 };
  return hazard;
}

/**
 * Whether an ability can follow an attack: an action that calls for a defense.
 * @param {{kind: string, defense: {roll: boolean}}} system
 * @returns {boolean}
 */
export function canFollow(system) {
  return system?.kind === "action" && !!system.defense?.roll;
}

/**
 * The follow-ups an attack names that the NPC still has, in the attack's order.
 * @param {string[]} then  Item ids.
 * @param {Array<{id: string, name: string, system: object}>} abilities  The NPC's creature abilities.
 * @returns {{id: string, name: string}[]}
 */
export function followUpsOf(then = [], abilities = []) {
  const byId = new Map(abilities.map(item => [item.id, item]));
  return [...new Set(then)]
    .map(id => byId.get(id))
    .filter(item => item && canFollow(item.system))
    .map(({ id, name }) => ({ id, name }));
}

/**
 * Whether a row still waits on something: a defense being rolled, a verdict, or a row whose hit went to
 * someone else or was given back.
 * @param {object} result  The row as it stands now (`currentResult`).
 * @returns {boolean}
 */
function settled(result) {
  return (
    !!result && !result.pending && !result.awaiting && !result.takenBy && !result.undone && !!result.outcome
  );
}

/**
 * Whether the defender failed the defense: the hazard got through in full (INT-37).
 * @param {object} result  The row as it stands now (`currentResult`).
 * @returns {boolean}
 */
export function defenseFailed(result) {
  return settled(result) && result.outcome === "taken";
}

/**
 * Whether an attack's follow-ups start on this row. `damage`: the attack hurt the defender (a wound or
 * Pool damage is on the sheet). `touch`: also when it was blocked rather than dodged, since a touch
 * attack's extra effects still apply on a successful block (p. 306; INT-37).
 * @param {object} result  The row as it stands now (`currentResult`).
 * @param {"damage"|"touch"} thenOn
 * @returns {boolean}
 */
export function followUpReady(result, thenOn = "damage") {
  if (!settled(result)) return false;
  if (hitLanded(result.hit)) return true;
  if (thenOn !== "touch") return false;
  return result.outcome === "taken" || ["block", "shield"].includes(result.defense);
}

/**
 * What a defender's row on an attack card still offers: the ability's effects (after a failed defense)
 * and the attack's follow-ups (once their trigger is met), leaving out those already done.
 * @param {object} result  The row as it stands now (`currentResult`), with `effectsApplied` and `followed`.
 * @param {{effects?: object[], then?: {id: string, name: string}[], thenOn?: string}} card
 * @returns {{effects: boolean, followUps: {id: string, name: string}[]}}
 */
export function rowExtras(result, card) {
  const effects = !!card.effects?.length && !result?.effectsApplied && defenseFailed(result);
  const followed = new Set(result?.followed ?? []);
  const followUps =
    card.then?.length && followUpReady(result, card.thenOn)
      ? card.then.filter(entry => !followed.has(entry.id))
      : [];
  return { effects, followUps };
}
