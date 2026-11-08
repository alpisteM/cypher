/**
 * Rolls on cards that are rerolled in place: the new dice join the message's roll, and a dice
 * animation module, when one is active, shows the new dice (it only animates new messages itself).
 */
import { keptResults } from "./rules/dice.mjs";

/**
 * The message's roll with a reroll added to its first term: the kept roll's dice stay active and
 * the others are discarded, as on a task card.
 * @param {ChatMessage} message
 * @param {Roll} reroll  The new roll, of the same dice.
 * @param {number} kept  Index of the kept roll among every roll so far.
 * @param {number} total The roll's total with the kept dice.
 * @returns {Roll|null}  Null for a card that has no roll (posted before cards carried one).
 */
export function rollWithReroll(message, reroll, kept, total) {
  const [roll] = message.rolls;
  if (!roll) return null;
  const data = roll.toJSON();
  const term = data.terms[0];
  const added = reroll.dice[0];
  const values = [...term.results.map(r => r.result), ...added.results.map(r => r.result)];
  term.results = keptResults(values, added.number, kept);
  data.total = total;
  return Roll.fromData(data);
}

/**
 * Show a reroll's dice through a dice animation module (Dice So Nice's `game.dice3d`), to every
 * user who sees the message. Nothing happens without one; the animation is never awaited.
 * @param {Roll} roll
 * @param {ChatMessage} message
 */
export function animateRoll(roll, message) {
  const dice3d = game.dice3d;
  if (typeof dice3d?.showForRoll !== "function") return;
  const whisper = message.whisper.length ? message.whisper : null;
  Promise.resolve(
    dice3d.showForRoll(roll, game.user, true, whisper, message.blind, null, message.speaker)
  ).catch(error => console.error(error));
}
