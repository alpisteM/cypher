/**
 * Pure helpers for experience points spent and earned at the table: GM intrusions,
 * player intrusions and rerolls. No Foundry globals: covered by unit tests.
 */
import { CYPHER } from "../config.mjs";
import { rollOutcome } from "./task.mjs";

/**
 * Spend XP, if the character has enough.
 * @param {number} xp            XP the character has.
 * @param {number} [cost=1]
 * @returns {{ok: boolean, xp: number, reason: string|null}}
 */
export function spendXP(xp, cost = CYPHER.xp.reroll) {
  const have = Math.max(Number(xp) || 0, 0);
  if (cost > have) return { ok: false, xp: have, reason: "notEnoughXP" };
  return { ok: true, xp: have - cost, reason: null };
}

/**
 * XP from a GM intrusion. The GM gives the player 2 XP and the player passes 1 to another player;
 * with nobody to pass it to, the player keeps both. A roll of 1 is a free intrusion that gives no XP.
 * @param {object} [options]
 * @param {boolean} [options.free=false]          Whether the intrusion came from a roll of 1.
 * @param {boolean} [options.hasRecipient=true]   Whether there is another player to share with.
 * @param {boolean} [options.group=false]        Whether the intrusion was on the whole group (1 XP each, GM p. 15).
 * @returns {{award: number, keep: number, share: number}}
 */
export function gmIntrusionXP({ free = false, hasRecipient = true, group = false } = {}) {
  if (free) return { award: 0, keep: 0, share: 0 };
  // An intrusion on the whole group: each character gets 1 XP and shares none (GM p. 15).
  if (group) return { award: CYPHER.xp.groupIntrusion, keep: CYPHER.xp.groupIntrusion, share: 0 };
  const award = CYPHER.xp.gmIntrusion;
  const share = hasRecipient ? CYPHER.xp.intrusionShare : 0;
  return { award, keep: award - share, share };
}

/**
 * Result of rerolling a task: the best of all the rolls counts. If the best roll is a 20 the action
 * becomes free, so points already spent come back.
 * @param {object} options
 * @param {number[]} options.dice       Every d20 rolled for the task so far, including the reroll.
 * @param {number|null} options.target  Target number of the task, if the difficulty was announced.
 * @param {number} [options.cost=0]     Pool points the task cost.
 * @param {boolean} [options.refunded=false]  Whether the points were already given back.
 * @returns {{die: number, index: number, outcome: ReturnType<typeof rollOutcome>, refund: boolean}}
 */
export function rerollTask({ dice, target, cost = 0, refunded = false }) {
  if (!dice?.length) throw new Error("A reroll needs at least one die");
  const die = Math.max(...dice);
  const index = dice.indexOf(die);
  const outcome = rollOutcome(die, target);
  return { die, index, outcome, refund: outcome.free && cost > 0 && !refunded };
}

/**
 * XP from a character arc.
 * @param {"step"|"climaxSuccess"|"climaxFailure"|"resolution"} event
 * @returns {number}
 */
export function arcReward(event) {
  return CYPHER.arcRewards[event] ?? 0;
}

/**
 * XP cost of taking a new character arc: the first one is free (INT-15: whenever it is taken).
 * @param {object} options
 * @param {boolean} options.first  Whether the character has never taken an arc.
 * @returns {number}
 */
export function newArcCost({ first }) {
  return first ? 0 : CYPHER.xp.newArc;
}
