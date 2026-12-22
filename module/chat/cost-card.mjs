/**
 * Costs on a card: spending one left pending, giving back one spent at the roll, and a Superheroics
 * push's wound.
 */
import { pendingCost, refundAmount } from "../rules/automation.mjs";
import { SYSTEM_ID } from "../settings.mjs";
import { owns, queueCardWrite, registerCardActions } from "./card-actions.mjs";
import { cardActor, messageTask, patchTask } from "./task-message.mjs";
import { CHAT_TEMPLATES } from "./templates.mjs";

const { renderTemplate } = foundry.applications.handlebars;

/** Register the card's actions. Called during init. */
export function registerCostCard() {
  registerCardActions(ACTIONS);
}

/**
 * Content of a cost card: a cost left to spend by hand (initiative Effort with Spend costs off).
 * @param {{stat: string, amount: number, label: string, pending: boolean}} cost  The `cost` flag.
 * @returns {Promise<string>}
 */
export function renderCostCard(cost) {
  return renderTemplate(CHAT_TEMPLATES.cost, {
    ...cost,
    statKey: cost.stat,
    stat: CONFIG.CYPHER.stats[cost.stat]
  });
}

/**
 * The cost a card's Spend button spends now: a task's pending cost (none once spent, or on a 20, even
 * after a reroll) or a cost card's.
 * @param {ChatMessage} message
 * @returns {{stat: string, amount: number}|null}
 */
export function messageCost(message) {
  const card = message.getFlag(SYSTEM_ID, "cost");
  if (card) return card.pending && card.amount > 0 ? { stat: card.stat, amount: card.amount } : null;
  const found = messageTask(message);
  if (!found) return null;
  const { task, outcome } = found;
  const amount = pendingCost({ cost: task.cost, pending: !!task.costPending, free: !!outcome?.free });
  return amount > 0 ? { stat: task.stat, amount } : null;
}

/**
 * What a task card's Refund button gives back now (see `refundAmount`). Only cards rolled with the Spend
 * from Pool box have one.
 * @param {ChatMessage} message
 * @returns {{stat: string, amount: number}|null}
 */
export function messageRefund(message) {
  const found = messageTask(message);
  if (!found || found.task.spend !== true) return null;
  const { task, outcome } = found;
  const amount = refundAmount({ ...task, pending: !!task.costPending, free: !!outcome?.free });
  return amount > 0 ? { stat: task.stat, amount } : null;
}

/** @type {Record<string, import("./card-actions.mjs").CardAction>} */
const ACTIONS = {
  /**
   * Spend a cost left pending on a card (Spend costs off). Recomputed from the card's current outcome,
   * so a reroll to a 20 leaves nothing to spend. Edge was already counted in the cost.
   */
  spendCost: {
    once: true,
    // On the active GM only: every click on any client goes through one queue, so it writes once.
    activeGMOnly: true,
    collect: () => ({}),
    allowed: (message, user) => !!messageCost(message) && (user.isGM || owns(cardActor(message), user)),
    local: (message, user) => message.isOwner && owns(cardActor(message), user),
    run: message =>
      queueCardWrite(message, async () => {
        const cost = messageCost(message);
        if (!cost) throw new Error("CYPHER.Warning.notAllowed");
        const actor = cardActor(message);
        const pool = actor.system.pools[cost.stat];
        if (cost.amount > pool.value) throw new Error("CYPHER.Warning.notEnoughPoints");
        await actor.update({ [`system.pools.${cost.stat}.value`]: pool.value - cost.amount });
        const card = message.getFlag(SYSTEM_ID, "cost");
        if (!card) {
          // A push wound waiting on the card is a cost too: spending takes it (p. 130).
          const pushed = messageTask(message)?.task.pushPending;
          if (pushed) await actor.takePushWound();
          return patchTask(message, { costPending: false, ...(pushed ? { pushPending: false } : {}) });
        }
        const spent = { ...card, pending: false };
        await message.update({ content: await renderCostCard(spent), [`flags.${SYSTEM_ID}.cost`]: spent });
      })
  },

  /**
   * Take a Superheroics push's moderate wound left on the card (costs not spent at the roll). A 20 does not
   * remove it (INT-29).
   */
  pushWound: {
    once: true,
    activeGMOnly: true,
    collect: () => ({}),
    allowed: (message, user) =>
      !!messageTask(message)?.task.pushPending && (user.isGM || owns(cardActor(message), user)),
    local: (message, user) => message.isOwner && owns(cardActor(message), user),
    run: message =>
      queueCardWrite(message, async () => {
        if (!messageTask(message)?.task.pushPending) throw new Error("CYPHER.Warning.notAllowed");
        await cardActor(message).takePushWound();
        await patchTask(message, { pushPending: false });
      })
  },

  /**
   * Give back a cost spent at the roll with Spend from Pool, once. Recomputed from the card's current
   * outcome, so a 20 (even after a reroll) that already refunded it leaves nothing to give back.
   */
  refundCost: {
    once: true,
    // On the active GM only: every click on any client goes through one queue, so it writes once.
    activeGMOnly: true,
    collect: () => ({}),
    allowed: (message, user) => !!messageRefund(message) && (user.isGM || owns(cardActor(message), user)),
    local: (message, user) => message.isOwner && owns(cardActor(message), user),
    run: message =>
      queueCardWrite(message, async () => {
        const refund = messageRefund(message);
        if (!refund) throw new Error("CYPHER.Warning.notAllowed");
        const actor = cardActor(message);
        const pool = actor.system.pools[refund.stat];
        await actor.update({
          [`system.pools.${refund.stat}.value`]: Math.min(pool.value + refund.amount, pool.max)
        });
        await patchTask(message, { costRefunded: true });
      })
  }
};
