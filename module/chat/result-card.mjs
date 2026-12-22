/**
 * Cards with one result per character (NPC attack, roll request): their writers, and the apply buttons
 * of a pending defense, on a row or on a defense roll's own card.
 */
import { defenseApplication, defenseDone } from "../rules/automation.mjs";
import { addHits, getResult, recordResult, resetResult, resultKey } from "../rules/defense-card.mjs";
import { SYSTEM_ID } from "../settings.mjs";
import { owns, queueCardWrite, registerCardActions } from "./card-actions.mjs";
import { DEFENSE_CHOICES, applySuccess, defenseButtons, resultApplyButtons } from "./pending-defense.mjs";
import { cardActor, messageTask, patchTask } from "./task-message.mjs";

/** Register the apply button. Called during init. */
export function registerResultCards() {
  registerCardActions(ACTIONS);
}

/**
 * How the card writers reach a card with one result per character.
 * @typedef {object} ResultCard
 * @property {string} flag                                The message flag holding the card.
 * @property {(card: object) => Promise<string>} render   Renders the card's content from the flag.
 * @property {string} takenKey                            The warning when the character has a result.
 */

/** Cards with one result per character that can hold a pending defense (`apply`). */
const RESULT_CARDS = [];

/**
 * Let a card module's result rows use the apply buttons of a pending defense.
 * @param {ResultCard} card
 */
export function registerResultCard(card) {
  RESULT_CARDS.push(card);
}

/**
 * The result card a message holds, if any.
 * @param {ChatMessage} message
 * @returns {ResultCard|null}
 */
function resultCardOf(message) {
  return RESULT_CARDS.find(card => message.getFlag(SYSTEM_ID, card.flag)) ?? null;
}

/**
 * Apply one choice of a defense left pending on a result card's row. The row keeps the hit, so Take
 * the attack can give it back, and the choices done.
 * @param {ChatMessage} message
 * @param {{actor: string, choice: string}} data
 * @returns {Promise<true>}
 */
function applyResultDefense(message, { actor, choice }) {
  return queueCardWrite(message, async () => {
    const target = resultCardOf(message);
    const card = message.getFlag(SYSTEM_ID, target.flag);
    const result = getResult(card.results, actor);
    if (!resultApplyButtons(result).some(button => button.choice === choice)) {
      throw new Error("CYPHER.Warning.notAllowed");
    }
    const success = applySuccess(result.apply);
    const hit = await fromUuidSync(actor).applyDefenseChoice(result.apply, success, choice);
    const now = defenseApplication({ ...result.apply, success });
    const shield = choice === "shield";
    const changed = {
      ...result,
      outcome: shield ? "avoided" : now.outcome,
      wound: shield ? null : now.wound,
      wounds: shield ? [] : now.wounds,
      shield: shield || !!result.shield,
      hit: addHits(result.hit, hit),
      apply: { ...result.apply, done: defenseDone(result.apply.done, choice) }
    };
    const key = resultKey(actor);
    await message.update({
      content: await target.render({ ...card, results: { ...card.results, [key]: changed } }),
      [`flags.${SYSTEM_ID}.${target.flag}.results.${key}`]: changed
    });
    // The row's ability effects and follow-ups, if they go on their own: not awaited, so their writes
    // queue behind this one.
    if (target.flag === "npcAttack") Hooks.callAll(`${SYSTEM_ID}.attackRow`, message, actor);
    return true;
  });
}

/** Results being written on this client (the GM's, for queries), keyed by message and actor. */
const writing = new Set();

/**
 * Record a character's result on a card, re-reading the flag first. Refuses an actor that already has
 * a result, including one written at the same moment by another request.
 * @param {ChatMessage} message
 * @param {ResultCard} target
 * @param {string} actorUuid
 * @param {object} result
 * @returns {Promise<true>}  Returned through the GM query, so not the message itself.
 */
export async function writeCardResult(message, { flag, render, takenKey }, actorUuid, result) {
  const lock = `${message.id}.${resultKey(actorUuid)}`;
  if (writing.has(lock)) throw new Error(takenKey);
  writing.add(lock);
  try {
    return await queueCardWrite(message, async () => {
      const card = message.getFlag(SYSTEM_ID, flag);
      const name = fromUuidSync(actorUuid)?.name ?? "?";
      const recorded = recordResult(card.results, actorUuid, { ...result, name });
      if (!recorded.ok) throw new Error(takenKey);
      const key = resultKey(actorUuid);
      await message.update({
        content: await render({ ...card, results: recorded.results }),
        [`flags.${SYSTEM_ID}.${flag}.results.${key}`]: recorded.results[key]
      });
      return true;
    });
  } finally {
    writing.delete(lock);
  }
}

/**
 * Change fields of a character's result on a card.
 * @param {ChatMessage} message
 * @param {ResultCard} target
 * @param {string} actorUuid
 * @param {object} changes
 * @returns {Promise<true>}
 */
export function patchCardResult(message, { flag, render }, actorUuid, changes) {
  return queueCardWrite(message, async () => {
    const card = message.getFlag(SYSTEM_ID, flag);
    const key = resultKey(actorUuid);
    const result = { ...getResult(card.results, actorUuid), ...changes };
    await message.update({
      content: await render({ ...card, results: { ...card.results, [key]: result } }),
      [`flags.${SYSTEM_ID}.${flag}.results.${key}`]: result
    });
    return true;
  });
}

/**
 * Remove a character's result from a card. A wound already taken stays: it is fixed by hand.
 * @param {ChatMessage} message
 * @param {ResultCard} target
 * @param {string} actorUuid
 * @returns {Promise<true>}
 */
export function removeCardResult(message, { flag, render }, actorUuid) {
  return queueCardWrite(message, async () => {
    const card = message.getFlag(SYSTEM_ID, flag);
    const results = resetResult(card.results, actorUuid);
    await message.update({
      content: await render({ ...card, results }),
      [`flags.${SYSTEM_ID}.${flag}.results.${resultKey(actorUuid)}`]:
        new foundry.data.operators.ForcedDeletion()
    });
    return true;
  });
}

/** @type {Record<string, import("./card-actions.mjs").CardAction>} */
const ACTIONS = {
  /**
   * Apply one choice of a defense left pending on a defense roll's card (Apply defense results off).
   * Recomputed from the card's current success, so a reroll shows and applies the new result.
   */
  applyDefense: {
    once: true,
    // On the active GM only: every click on any client goes through one queue, so it writes once.
    activeGMOnly: true,
    collect: button => ({ choice: button.dataset.choice, actor: button.dataset.actor }),
    allowed(message, user, { choice, actor }) {
      if (!DEFENSE_CHOICES.includes(choice)) return false;
      // A row of a result card (NPC attack, roll request): the defender's owners.
      if (actor !== undefined) {
        const target = typeof actor === "string" ? resultCardOf(message) : null;
        const result = target && getResult(message.getFlag(SYSTEM_ID, target.flag).results, actor);
        return !!result?.apply && !result.takenBy && (user.isGM || owns(fromUuidSync(actor), user));
      }
      return !!messageTask(message)?.task.defensePending && (user.isGM || owns(cardActor(message), user));
    },
    local: (message, user, { actor }) =>
      message.isOwner && owns(actor === undefined ? cardActor(message) : fromUuidSync(actor), user),
    run: (message, { choice, actor }) =>
      actor !== undefined
        ? applyResultDefense(message, { actor, choice })
        : queueCardWrite(message, async () => {
            const { task, outcome } = messageTask(message);
            const pending = task.defensePending;
            const actor = cardActor(message);
            const open = defenseButtons(pending, outcome.success, actor).some(
              button => button.choice === choice
            );
            if (!open) throw new Error("CYPHER.Warning.notAllowed");
            await actor.applyDefenseChoice(pending, outcome.success, choice);
            await patchTask(message, {
              defensePending: { ...pending, done: defenseDone(pending.done, choice) }
            });
          })
  }
};
