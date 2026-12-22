/**
 * The task card's own buttons: reroll, the GM's verdict, an intrusion on the task, and the wound a
 * treatment heals. Its damage and costs are in damage.mjs and cost-card.mjs.
 */
import { animateRoll } from "../dice.mjs";
import TaskRoll from "../rolls/task-roll.mjs";
import { healChoice } from "../rules/recovery.mjs";
import { rerollOpen } from "../rules/roll-request.mjs";
import { rerollTask, spendXP } from "../rules/xp.mjs";
import { owns, queueCardWrite, queueWrite, registerCardActions } from "./card-actions.mjs";
import { applyKnownDamage, notifyDamage } from "./damage.mjs";
import { cardActor, messageTask, patchTask } from "./task-message.mjs";

/** Register the card's actions. Called during init. */
export function registerTaskCard() {
  registerCardActions(ACTIONS);
}

/** What the GM can rule on a task with no announced difficulty; null clears the ruling. */
const VERDICTS = ["success", "failure", null];

/**
 * Who pays for a reroll clicked on a card: the card's character if this user owns them, otherwise
 * this user's own character.
 * @param {ChatMessage} message
 * @returns {{payer: string}|null}  Null, after a warning, with nobody to pay.
 */
export function rerollPayer(message) {
  const actor = cardActor(message);
  const payer = actor?.isOwner && actor.type === "character" ? actor : game.user.character;
  if (!payer) {
    ui.notifications.warn("CYPHER.Warning.noCharacter", { localize: true });
    return null;
  }
  return { payer: payer.uuid };
}

/**
 * Pay for a reroll from the payer's XP. One payment at a time per character, so two cards rerolled at once
 * can't both spend the same XP.
 * @param {string} payerUuid
 * @returns {Promise<Actor>}  The payer.
 */
export function payForReroll(payerUuid) {
  return queueWrite(payerUuid, async () => {
    const payer = await fromUuid(payerUuid);
    const spent = spendXP(payer.system.xp, CONFIG.CYPHER.xp.reroll);
    if (!spent.ok) throw new Error(`CYPHER.Warning.${spent.reason}`);
    await payer.update({ "system.xp": spent.xp });
    return payer;
  });
}

/**
 * Mark a task card as intruded on, so the GM can't award the same intrusion twice.
 * @param {ChatMessage} message
 * @returns {Promise<ChatMessage>}
 */
function markIntruded(message) {
  return patchTask(message, { intruded: true });
}

/**
 * Whether a card holds a task the GM hasn't intruded on yet.
 * @param {ChatMessage} message
 * @returns {boolean}
 */
function canIntrude(message) {
  const found = messageTask(message);
  return !!found && !found.task.intruded;
}

/**
 * Pay for a reroll and write it on the card. Called inside the card's write queue.
 * @param {ChatMessage} message
 * @param {string} payerUuid
 * @returns {Promise<{die: number, kept: number}>}
 */
async function rerollCard(message, payerUuid) {
  // Closed by a reveal while it waited: nothing is paid.
  if (!rerollOpen(messageTask(message).task.request)) throw new Error("CYPHER.Warning.notAllowed");
  const payer = await payForReroll(payerUuid);
  const { roll, task } = messageTask(message);
  const reroll = await new Roll("1d20").evaluate();
  const data = roll.toJSON();
  const results = [...data.terms[0].results, { result: reroll.total, active: true }];
  const best = rerollTask({
    dice: results.map(r => r.result),
    target: task.target,
    // A cost left pending was never spent: a 20 only hides its Spend button.
    cost: task.costPending ? 0 : task.cost,
    // A cost the Refund button gave back is not given back again by a 20.
    refunded: task.refunded || !!task.costRefunded
  });
  data.terms[0].results = results.map((r, index) => ({
    result: r.result,
    active: index === best.index,
    discarded: index !== best.index
  }));
  data.total = best.die;
  data.options.task = {
    ...task,
    refunded: task.refunded || best.refund,
    // A verdict judged the old die: with no announced difficulty, the GM judges the new one.
    verdict: null,
    rerolls: [...(task.rerolls ?? []), { die: reroll.total, by: payer.name }]
  };

  // A 20 makes the action free: the points the task cost come back.
  if (best.refund) {
    const actor = cardActor(message);
    const pool = actor.system.pools[task.stat];
    await actor.update({
      [`system.pools.${task.stat}.value`]: Math.min(pool.value + task.cost, pool.max)
    });
  }
  animateRoll(reroll, message);
  await message.update({ rolls: [TaskRoll.fromData(data)] });
  return { die: reroll.total, kept: best.die };
}

/** @type {Record<string, import("./card-actions.mjs").CardAction>} */
const ACTIONS = {
  /**
   * Reroll the d20 for 1 XP, keeping the best roll. Anyone may pay for anyone's reroll:
   * the clicking user's own character pays, or the card's actor if they own it.
   */
  reroll: {
    activeGMOnly: true,
    collect: (_button, message) => rerollPayer(message),
    allowed(message, user, { payer }) {
      const task = messageTask(message);
      return !!task?.roll && rerollOpen(task.task.request) && owns(fromUuidSync(payer), user);
    },
    local: (message, user) => message.isOwner && owns(cardActor(message), user),
    async run(message, { payer }) {
      const result = await queueCardWrite(message, () => rerollCard(message, payer));
      // A reroll that turns a miss into a hit applies the damage, once per card. After the queued write: it
      // queues its own.
      return { ...result, damage: await applyKnownDamage(message) };
    },
    notify({ die, kept, damage }) {
      ui.notifications.info(game.i18n.format("CYPHER.Notify.Rerolled", { die, kept }));
      notifyDamage(damage);
    }
  },

  /**
   * Heal the wound a successful treatment earned (Apply treatment results off). Recomputed from the
   * card's current outcome, so a reroll shows or hides the button.
   */
  healTreatment: {
    once: true,
    activeGMOnly: true,
    collect: () => ({}),
    allowed(message, user) {
      const found = messageTask(message);
      const open = found && healChoice(found.task, found.outcome.success);
      return !!open && (user.isGM || owns(cardActor(message), user));
    },
    local: (message, user) => message.isOwner && owns(cardActor(message), user),
    run: message =>
      queueCardWrite(message, async () => {
        const { task, outcome } = messageTask(message);
        const pending = task.treatPending;
        if (!pending || outcome.success !== true) throw new Error("CYPHER.Warning.notAllowed");
        const patient = await fromUuid(pending.patient);
        const healed = !!patient?.system.wounds?.[pending.severity]?.value;
        if (healed) await patient.healWound(pending.severity);
        await patchTask(message, {
          treatPending: null,
          treated: { patientName: pending.patientName, severity: pending.severity }
        });
        return { healed };
      }),
    notify({ healed }) {
      if (!healed) ui.notifications.warn("CYPHER.Warning.noWound", { localize: true });
    }
  },

  /**
   * The GM rules on a task with no announced difficulty, or clears the ruling to change it. Damage
   * already applied stays: it is fixed on the sheet.
   */
  taskVerdict: {
    activeGMOnly: true,
    collect: button => ({ verdict: button.dataset.verdict ?? null }),
    allowed(message, user, { verdict }) {
      const task = messageTask(message);
      return user.isGM && !!task?.roll && task.task.target === null && VERDICTS.includes(verdict);
    },
    async run(message, { verdict }) {
      await queueCardWrite(message, () => patchTask(message, { verdict }));
      // Damage on hit waits for this verdict when the difficulty wasn't announced. After the queued write:
      // it queues its own.
      return { damage: verdict === "success" ? await applyKnownDamage(message) : [] };
    },
    notify: ({ damage }) => notifyDamage(damage)
  },

  /** The GM intrudes on a task (2 XP), marking the card. */
  gmIntrusion: {
    activeGMOnly: true,
    collect: () => ({}),
    allowed: (message, user) => user.isGM && canIntrude(message),
    run: message =>
      queueCardWrite(message, async () => {
        if (!canIntrude(message)) throw new Error("CYPHER.Warning.notAllowed");
        const actor = cardActor(message);
        if (actor?.type !== "character") throw new Error("CYPHER.Warning.characterOnly");
        await markIntruded(message);
        await actor.gmIntrusion();
      })
  }
};
