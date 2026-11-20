/**
 * Cards for the rolls that aren't tasks but can be rerolled with XP (p. 314): recovery and artifact
 * depletion. The dice live in the card's flag, and a reroll keeps the best of them. The message's
 * roll holds the same dice, for dice modules and the roll tooltip.
 */
import RecoveryDialog from "./applications/recovery-dialog.mjs";
import {
  CHAT_TEMPLATES,
  cardActor,
  owns,
  queueCardWrite,
  registerCardActions,
  rerollPayer,
  runAction,
  woundLabel
} from "./chat.mjs";
import { animateRoll, rollWithReroll } from "./dice.mjs";
import { diceLine } from "./helpers/display.mjs";
import { rerollDepletion } from "./rules/artifact.mjs";
import { canRerollRecovery, placeRecovery, recoveryFormula, rerollRecovery } from "./rules/recovery.mjs";
import { spendXP } from "./rules/xp.mjs";
import { SYSTEM_ID } from "./settings.mjs";

const { renderTemplate } = foundry.applications.handlebars;

/**
 * @typedef {object} RecoveryCard  The `recovery` flag.
 * @property {string} key                       Which recovery.
 * @property {number} tier
 * @property {number} bonus
 * @property {number[]} dice                    Every d6 rolled.
 * @property {number} points                    What the best die gives.
 * @property {number} pending                   Points still to place.
 * @property {number} lost                      Points no Pool had room for.
 * @property {Record<string, number>} restored  Points placed, by Pool.
 * @property {Record<string, number>} removed   Wounds the rest removed, by severity.
 * @property {{die: number, by: string}[]} rerolls
 * @property {boolean} [applyPending]          Apply recovery results off: nothing placed or removed yet.
 * @property {Record<string, number>} [preview] Wounds the rest would remove, when rolled.
 * @property {boolean} [majorSuccess]          A ten-hour rest's Might task succeeded.
 * @property {string|null} [choice]            Which wounds a one- or ten-hour rest removes.
 * @property {Record<string, number>|null} [allocation]  Points per Pool chosen before the roll.
 * @property {{names: string[], pending: boolean}|null} [effects]  The Active Effects the recovery ends;
 *   pending with End effects off, until the card's button ends them.
 */

/**
 * @typedef {object} DepletionCard  The `depletion` flag.
 * @property {string} item      The artifact's UUID.
 * @property {string} [die]     The depletion die, like "1d6"; none when `automatic`.
 * @property {number} [min]
 * @property {number} [max]
 * @property {boolean} [automatic]  Depleted by this use, with no roll (GM's Guide p. 130).
 * @property {number[]} dice    Every roll so far.
 * @property {boolean} depleted
 * @property {{die: number, by: string}[]} rerolls
 * @property {boolean} [pending]  Roll artifact depletion off: not rolled yet, waiting for its button.
 */

/**
 * Register the cards' actions. Called during init, after registerChat.
 */
export function registerRerollCards() {
  registerCardActions(ACTIONS);
}

/** Display name of a recovery. */
const recoveryName = key => game.i18n.localize(CONFIG.CYPHER.recoveries[key]);

/**
 * Content of a recovery card from its flag.
 * @param {RecoveryCard} card
 * @returns {Promise<string>}
 */
export function renderRecoveryCard(card) {
  const list = entries => entries.filter(([, amount]) => amount > 0);
  const restored = list(Object.entries(card.restored))
    .map(([stat, amount]) => `${game.i18n.localize(CONFIG.CYPHER.stats[stat])} +${amount}`)
    .join(", ");
  const wounds = values =>
    list(Object.entries(values))
      .map(([severity, amount]) => `${amount} ${woundLabel(severity)}`)
      .join(", ");
  const removed = wounds(card.removed);
  const preview = card.applyPending ? wounds(card.preview ?? {}) : "";
  return renderTemplate(CHAT_TEMPLATES.recovery, {
    title: game.i18n.format("CYPHER.RecoveryCard.Title", { recovery: recoveryName(card.key) }),
    // The points are the card's number; the formula and the dice open on a click, like a task's d20.
    points: card.points,
    roll: game.i18n.format("CYPHER.RecoveryCard.Dice", {
      formula: recoveryFormula(card.tier, card.bonus),
      dice: diceLine(card.dice, die => game.i18n.format("CYPHER.RecoveryCard.Keeps", { die }))
    }),
    majorStays: !!card.majorTried && !card.majorSuccess,
    rerolls: card.rerolls,
    restored,
    removed: removed && game.i18n.format("CYPHER.RecoveryCard.Removed", { wounds: removed }),
    applyPending: !!card.applyPending,
    // The points waiting for the click are on its button; the wounds the rest removes, in its tooltip.
    applyLabel:
      card.applyPending && game.i18n.format("CYPHER.RecoveryCard.ApplyPoints", { points: card.points }),
    applyHint:
      card.applyPending && preview
        ? game.i18n.format("CYPHER.RecoveryCard.WoundsHint", { wounds: preview })
        : "",
    pending: card.pending,
    lost: card.lost,
    effectsEnded:
      card.effects?.names.length && !card.effects.pending
        ? game.i18n.format("CYPHER.RecoveryCard.EffectsEnded", { effects: card.effects.names.join(", ") })
        : null,
    endEffects:
      card.effects?.names.length && card.effects.pending
        ? game.i18n.format("CYPHER.Card.Apply.EndEffects", { effects: card.effects.names.join(", ") })
        : null,
    // Superheroics (p. 130): a fixed line of rank points into its Pool, apart from the roll.
    superheroics: card.superheroics
      ? game.i18n.format(
          card.applyPending
            ? "CYPHER.RecoveryCard.SuperheroicsPending"
            : card.superheroics.lost
              ? "CYPHER.RecoveryCard.SuperheroicsLost"
              : "CYPHER.RecoveryCard.Superheroics",
          {
            points: card.superheroics.points,
            restored: card.superheroics.restored,
            lost: card.superheroics.lost,
            pool: game.i18n.localize(CONFIG.CYPHER.stats[card.superheroics.stat])
          }
        )
      : null,
    canReroll: canRerollRecovery(card.dice)
  });
}

/**
 * Content of an artifact card. With no depletion roll, the artifact never depletes.
 * @param {Item} item
 * @param {DepletionCard|null} card
 * @returns {Promise<string>}
 */
export async function renderArtifactCard(item, card) {
  const details = [];
  if (item.system.level) details.push(game.i18n.format("CYPHER.Card.Level", { level: item.system.level }));
  if (card?.automatic) details.push(game.i18n.localize("CYPHER.Card.DepletionAutomatic"));
  else if (card?.pending) details.push(game.i18n.format("CYPHER.Card.DepletionDie", { die: card.die }));
  else if (card) {
    const { die } = rerollDepletion(card.dice, card);
    details.push(game.i18n.format("CYPHER.Card.DepletionRoll", { die: card.die, total: die }));
  }
  return renderTemplate(CHAT_TEMPLATES.item, {
    item,
    action: "CYPHER.Card.UsedArtifact",
    details,
    rerolls: card?.rerolls ?? [],
    rollDepletion: !!card?.pending,
    rollDepletionLabel: card?.automatic
      ? "CYPHER.Card.Apply.MarkDepleted"
      : "CYPHER.Card.Apply.RollDepletion",
    notDepleted: !!card && !card.pending && !card.depleted,
    lastUse: !!card?.depleted,
    // An automatic depletion has no die to reroll.
    canReroll: !!card?.depleted && !card.automatic,
    description: await foundry.applications.ux.TextEditor.implementation.enrichHTML(item.system.description, {
      relativeTo: item,
      secrets: false
    })
  });
}

/**
 * Ask the player where a card's pending points go, and place them. On a failure the points stay
 * pending, and Distribute on the card can try again.
 * @param {ChatMessage} message
 * @returns {Promise<void>}
 */
export async function distributeFromCard(message) {
  try {
    const data = await ACTIONS.distributeRecovery.collect(null, message);
    if (data) await runAction("distributeRecovery", message, data);
  } catch (error) {
    ui.notifications.error(error.message, { localize: true });
  }
}

/**
 * Pay for a reroll from the payer's XP.
 * @param {string} payerUuid
 * @returns {Promise<Actor>}  The payer.
 */
async function payForReroll(payerUuid) {
  const payer = await fromUuid(payerUuid);
  const spent = spendXP(payer.system.xp, CONFIG.CYPHER.xp.reroll);
  if (!spent.ok) throw new Error(`CYPHER.Warning.${spent.reason}`);
  await payer.update({ "system.xp": spent.xp });
  return payer;
}

/**
 * Write what a placement changed: the Pools, then the card.
 * @param {ChatMessage} message
 * @param {Actor} actor
 * @param {RecoveryCard} card
 * @param {ReturnType<typeof placeRecovery>} placed
 * @param {object} [extra]  More message changes, like its rolls.
 * @returns {Promise<RecoveryCard>}  The new card.
 */
async function writeRecovery(message, actor, card, placed, extra = {}) {
  const updates = Object.entries(placed.restored)
    .filter(([, amount]) => amount > 0)
    .map(([stat]) => [`system.pools.${stat}.value`, placed.pools[stat].value]);
  if (updates.length) await actor.update(Object.fromEntries(updates));
  const next = {
    ...card,
    pending: placed.pending,
    lost: card.lost + placed.lost,
    restored: Object.fromEntries(
      Object.entries(card.restored).map(([stat, amount]) => [stat, amount + (placed.restored[stat] ?? 0)])
    )
  };
  await message.update({
    ...extra,
    content: await renderRecoveryCard(next),
    [`flags.${SYSTEM_ID}.recovery`]: next
  });
  return next;
}

/** @type {Record<string, import("./chat.mjs").CardAction>} */
const ACTIONS = {
  /** The player places a recovery's pending points. */
  distributeRecovery: {
    async collect(_button, message) {
      const card = message.getFlag(SYSTEM_ID, "recovery");
      const allocation = await RecoveryDialog.prompt(
        cardActor(message),
        recoveryName(card.key),
        card.pending
      );
      return allocation === undefined ? null : { allocation };
    },
    allowed(message, user) {
      return message.getFlag(SYSTEM_ID, "recovery")?.pending > 0 && owns(cardActor(message), user);
    },
    local: (message, user) => message.isOwner && owns(cardActor(message), user),
    run(message, { allocation }) {
      return queueCardWrite(message, async () => {
        const card = message.getFlag(SYSTEM_ID, "recovery");
        const actor = cardActor(message);
        await writeRecovery(
          message,
          actor,
          card,
          placeRecovery(actor.system.pools, card.pending, allocation)
        );
      });
    }
  },

  /**
   * Apply a recovery left pending (Apply recovery results off): its points and wounds, against the
   * character now. Points no Pool can take right away wait for Distribute, as after a roll.
   */
  applyRecovery: {
    once: true,
    // On the active GM only: every click on any client goes through one queue, so it writes once.
    activeGMOnly: true,
    collect: () => ({}),
    allowed(message, user) {
      return !!message.getFlag(SYSTEM_ID, "recovery")?.applyPending && owns(cardActor(message), user);
    },
    local: (message, user) => message.isOwner && owns(cardActor(message), user),
    run(message) {
      return queueCardWrite(message, async () => {
        const card = message.getFlag(SYSTEM_ID, "recovery");
        if (!card?.applyPending) throw new Error("CYPHER.Warning.notAllowed");
        const applied = await cardActor(message).applyRecoveryCard(card);
        const next = { ...card, ...applied, applyPending: false };
        await message.update({
          content: await renderRecoveryCard(next),
          [`flags.${SYSTEM_ID}.recovery`]: next
        });
        return { messageId: message.id, ask: next.pending > 0 };
      });
    },
    notify({ messageId, ask }) {
      const message = game.messages.get(messageId);
      if (ask && cardActor(message)?.isOwner) distributeFromCard(message);
    }
  },

  /**
   * End the effects a recovery ends (End effects off): worked out against the character now, since
   * effects may have come or gone since the roll.
   */
  endEffects: {
    once: true,
    // On the active GM only: every click on any client goes through one queue, so it writes once.
    activeGMOnly: true,
    collect: () => ({}),
    allowed(message, user) {
      return !!message.getFlag(SYSTEM_ID, "recovery")?.effects?.pending && owns(cardActor(message), user);
    },
    local: (message, user) => message.isOwner && owns(cardActor(message), user),
    run(message) {
      return queueCardWrite(message, async () => {
        const card = message.getFlag(SYSTEM_ID, "recovery");
        if (!card?.effects?.pending) throw new Error("CYPHER.Warning.notAllowed");
        const names = await cardActor(message).endEffects(card.key);
        const next = { ...card, effects: { names, pending: false } };
        await message.update({
          content: await renderRecoveryCard(next),
          [`flags.${SYSTEM_ID}.recovery`]: next
        });
      });
    }
  },

  /** Reroll a recovery for 1 XP. A better die adds the difference to the points still to place. */
  rerollRecovery: {
    collect: (_button, message) => rerollPayer(message),
    allowed(message, user, { payer }) {
      const card = message.getFlag(SYSTEM_ID, "recovery");
      return !!card && canRerollRecovery(card.dice) && owns(fromUuidSync(payer), user);
    },
    local: (message, user) => message.isOwner && owns(cardActor(message), user),
    run(message, { payer: payerUuid }) {
      return queueCardWrite(message, async () => {
        const card = message.getFlag(SYSTEM_ID, "recovery");
        if (!canRerollRecovery(card.dice)) throw new Error("CYPHER.Warning.notAllowed");
        const payer = await payForReroll(payerUuid);
        const roll = await new Roll("1d6").evaluate();
        const dice = [...card.dice, roll.total];
        const best = rerollRecovery({ dice, tier: card.tier, bonus: card.bonus, points: card.points });
        const rerolls = [...card.rerolls, { die: roll.total, by: payer.name }];
        const total = best.die + card.tier + card.bonus;
        const kept = rollWithReroll(message, roll, dice.indexOf(best.die), total);
        const rolls = kept ? { rolls: [kept] } : {};
        animateRoll(roll, message);
        // Nothing placed yet: the better points wait for Apply recovery.
        if (card.applyPending) {
          const next = { ...card, dice, points: best.points, rerolls };
          await message.update({
            ...rolls,
            content: await renderRecoveryCard(next),
            [`flags.${SYSTEM_ID}.recovery`]: next
          });
          return { die: roll.total, kept: best.die, messageId: message.id, ask: false };
        }
        const actor = cardActor(message);
        const next = await writeRecovery(
          message,
          actor,
          {
            ...card,
            dice,
            points: best.points,
            rerolls
          },
          placeRecovery(actor.system.pools, card.pending + best.extra),
          rolls
        );
        return {
          die: roll.total,
          kept: best.die,
          messageId: message.id,
          ask: best.extra > 0 && next.pending > 0
        };
      });
    },
    notify({ die, kept, messageId, ask }) {
      ui.notifications.info(game.i18n.format("CYPHER.Notify.Rerolled", { die, kept }));
      const message = game.messages.get(messageId);
      if (ask && cardActor(message)?.isOwner) distributeFromCard(message);
    }
  },

  /** Roll a depletion left to its button (Roll artifact depletion off). */
  rollDepletion: {
    once: true,
    // On the active GM only: every click on any client goes through one queue, so it writes once.
    activeGMOnly: true,
    collect: () => ({}),
    allowed(message, user) {
      const card = message.getFlag(SYSTEM_ID, "depletion");
      return !!card?.pending && (user.isGM || owns(cardActor(message), user));
    },
    local: (message, user) => message.isOwner && owns(cardActor(message), user),
    run(message) {
      return queueCardWrite(message, async () => {
        const card = message.getFlag(SYSTEM_ID, "depletion");
        if (!card?.pending) throw new Error("CYPHER.Warning.notAllowed");
        const item = await fromUuid(card.item);
        if (!item) throw new Error("CYPHER.Warning.itemGone");
        const { card: next, roll } = await item.rollDepletion(card);
        if (roll) animateRoll(roll, message);
        await message.update({
          ...(roll ? { rolls: [roll] } : {}),
          content: await renderArtifactCard(item, next),
          [`flags.${SYSTEM_ID}.depletion`]: next
        });
      });
    }
  },

  /** Remove a used cypher (Remove used cyphers off). One already gone only marks the card. */
  removeCypher: {
    once: true,
    // On the active GM only: every click on any client goes through one queue, so it writes once.
    activeGMOnly: true,
    collect: () => ({}),
    allowed(message, user) {
      const used = message.getFlag(SYSTEM_ID, "used");
      return !!used && !used.removed && (user.isGM || owns(cardActor(message), user));
    },
    local: (message, user) => message.isOwner && owns(cardActor(message), user),
    run(message) {
      return queueCardWrite(message, async () => {
        const used = message.getFlag(SYSTEM_ID, "used");
        if (!used || used.removed) throw new Error("CYPHER.Warning.notAllowed");
        const item = await fromUuid(used.item);
        if (item) await item.removeUsed();
        await message.update({ [`flags.${SYSTEM_ID}.used.removed`]: true });
        return { gone: !item };
      });
    },
    notify({ gone }) {
      if (gone) ui.notifications.warn("CYPHER.Warning.cypherGone", { localize: true });
    }
  },

  /** Reroll a depletion roll that spent the artifact, for 1 XP. Any roll outside the range saves it. */
  rerollDepletion: {
    collect: (_button, message) => rerollPayer(message),
    allowed(message, user, { payer }) {
      const card = message.getFlag(SYSTEM_ID, "depletion");
      return (
        !!card?.depleted && !card.automatic && !!fromUuidSync(card.item) && owns(fromUuidSync(payer), user)
      );
    },
    local: (message, user) => message.isOwner && owns(cardActor(message), user),
    run(message, { payer: payerUuid }) {
      return queueCardWrite(message, async () => {
        const card = message.getFlag(SYSTEM_ID, "depletion");
        if (!card.depleted) throw new Error("CYPHER.Warning.notAllowed");
        const item = await fromUuid(card.item);
        if (!item) throw new Error("CYPHER.Warning.notAllowed");
        const payer = await payForReroll(payerUuid);
        const roll = await new Roll(card.die).evaluate();
        const dice = [...card.dice, roll.total];
        const { die, depleted } = rerollDepletion(dice, card);
        const next = {
          ...card,
          dice,
          depleted,
          rerolls: [...card.rerolls, { die: roll.total, by: payer.name }]
        };
        if (!depleted) await item.update({ "system.depleted": false });
        const kept = rollWithReroll(message, roll, dice.indexOf(die), die);
        animateRoll(roll, message);
        await message.update({
          ...(kept ? { rolls: [kept] } : {}),
          content: await renderArtifactCard(item, next),
          [`flags.${SYSTEM_ID}.depletion`]: next
        });
        return { die: roll.total, kept: die };
      });
    },
    notify({ die, kept }) {
      ui.notifications.info(game.i18n.format("CYPHER.Notify.Rerolled", { die, kept }));
    }
  }
};
