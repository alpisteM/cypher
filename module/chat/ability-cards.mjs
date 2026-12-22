/**
 * What a creature ability and an attack's follow-ups add to an NPC attack card's rows: the ability's
 * effects for a defender who failed (Apply effect), and the abilities that follow the attack on a
 * defender it hurt or touched (a button per ability, which posts that ability's card at them). With
 * Effects on targets or Follow-ups on (read when the card was posted), they happen on their own once the
 * row's result is known, on the one client that wrote it.
 */
import { renderAttackCard } from "./attack-card.mjs";
import { owns, queueCardWrite, registerCardActions, runAction } from "./card-actions.mjs";
import { currentResult } from "./pending-defense.mjs";
import { putEffect } from "./effect-cards.mjs";
import { rowExtras } from "../rules/creature-ability.mjs";
import { getResult, resultKey } from "../rules/defense-card.mjs";
import { SYSTEM_ID } from "../settings.mjs";

/** The attack card's flag. */
const FLAG = "npcAttack";

/** Register the card actions and the row hook. Called during init, after registerChat. */
export function registerAbilityCards() {
  registerCardActions(ACTIONS);
  Hooks.on(`${SYSTEM_ID}.attackRow`, (message, actor) => autoExtras(message, actor).catch(console.error));
}

/**
 * The card, a defender's row as it stands now, and what the row still offers.
 * @param {ChatMessage} message
 * @param {string} actor  The defender's UUID.
 * @returns {{card: object, stored: object|null, extras: {effects: boolean, followUps: object[]}}|null}
 */
function rowState(message, actor) {
  const card = message.getFlag(SYSTEM_ID, FLAG);
  if (!card || typeof actor !== "string") return null;
  const stored = getResult(card.results, actor);
  return { card, stored, extras: rowExtras(currentResult(stored), card) };
}

/**
 * Whether a user acts for the attacking NPC: its owners and the GM.
 * @param {object} card
 * @param {User} user
 * @returns {boolean}
 */
function actsForNPC(card, user) {
  return user.isGM || owns(fromUuidSync(card.npc), user);
}

/**
 * Write a change to a defender's row. Called inside the card's write queue.
 * @param {ChatMessage} message
 * @param {object} card
 * @param {string} actor
 * @param {object} changes
 * @returns {Promise<void>}
 */
async function writeRow(message, card, actor, changes) {
  const key = resultKey(actor);
  const result = { ...getResult(card.results, actor), ...changes };
  await message.update({
    content: await renderAttackCard({ ...card, results: { ...card.results, [key]: result } }),
    [`flags.${SYSTEM_ID}.${FLAG}.results.${key}`]: result
  });
}

/**
 * Effects on targets and Follow-ups: what a row offers happens on its own, if the card says so.
 * @param {ChatMessage} message
 * @param {string} actor  The defender's UUID.
 * @returns {Promise<void>}
 */
async function autoExtras(message, actor) {
  const state = rowState(message, actor);
  if (!state?.card.auto) return;
  const { card, extras } = state;
  const steps = [];
  if (card.auto.effects && extras.effects) steps.push(["applyAbilityEffect", { actor }]);
  if (card.auto.followUps) {
    for (const entry of extras.followUps) steps.push(["followUp", { actor, ability: entry.id }]);
  }
  for (const [name, data] of steps) {
    try {
      await runAction(name, message, data);
    } catch (error) {
      // Done by an earlier run or a click meanwhile: nothing to say.
      if (error.message === "CYPHER.Warning.notAllowed") continue;
      // No GM to write to the defender: the button stays.
      ui.notifications.warn(error.message, { localize: true });
    }
  }
}

/** The card's actions. */
const ACTIONS = {
  /** Put the ability's effects for another creature on a defender who failed the defense. */
  applyAbilityEffect: {
    once: true,
    // On the active GM only: it writes to the defender, and every click goes through one queue.
    activeGMOnly: true,
    collect: button => ({ actor: button.dataset.actor }),
    allowed(message, user, { actor }) {
      const state = rowState(message, actor);
      return !!state?.extras.effects && actsForNPC(state.card, user);
    },
    run: (message, { actor }) =>
      queueCardWrite(message, async () => {
        const state = rowState(message, actor);
        if (!state?.extras.effects) throw new Error("CYPHER.Warning.notAllowed");
        const defender = fromUuidSync(actor);
        if (!defender) throw new Error("CYPHER.Warning.noTargets");
        for (const effect of state.card.effects) await putEffect(defender, effect.data);
        await writeRow(message, state.card, actor, { effectsApplied: true });
      })
  },

  /** Post a follow-up ability's card at the defender of this row. */
  followUp: {
    once: true,
    activeGMOnly: true,
    collect: button => ({ actor: button.dataset.actor, ability: button.dataset.ability }),
    allowed(message, user, { actor, ability }) {
      const state = rowState(message, actor);
      return !!state?.extras.followUps.some(entry => entry.id === ability) && actsForNPC(state.card, user);
    },
    run: (message, { actor, ability }) =>
      queueCardWrite(message, async () => {
        const state = rowState(message, actor);
        if (!state?.extras.followUps.some(entry => entry.id === ability)) {
          throw new Error("CYPHER.Warning.notAllowed");
        }
        const npc = fromUuidSync(state.card.npc);
        const item = npc?.items.get(ability);
        const defender = fromUuidSync(actor);
        if (!item || !defender) throw new Error("CYPHER.Warning.abilityNotUsable");
        // Marked first, so a second click or run finds it done.
        await writeRow(message, state.card, actor, { followed: [...(state.stored.followed ?? []), ability] });
        await npc.useAbility(item, { targets: [defender], chain: state.card.chain ?? [] });
      })
  }
};
