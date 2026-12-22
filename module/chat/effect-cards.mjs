/**
 * The effects an item puts on creatures when it is used: its templates (effects with `transfer: false`).
 * Using the item posts a card that holds a copy of each template, so it still works once a used cypher
 * is gone. A template for yourself is applied at the use (Apply effects on use) or by its button; one for
 * another creature waits for its Apply effect button, or reaches the stored targets on its own once the
 * task's success is known (Effects on targets).
 */
import { owns, queueCardWrite, registerCardActions, runAction } from "./card-actions.mjs";
import { messageTask } from "./task-message.mjs";
import { CHAT_TEMPLATES } from "./templates.mjs";
import { autoEffectTargets, replacedCopies, templateCopy, templateTarget } from "../rules/effects.mjs";
import { SYSTEM_ID, automation } from "../settings.mjs";

const { renderTemplate } = foundry.applications.handlebars;

/** The card's flag. */
const FLAG = "itemEffects";

/**
 * @typedef {object} EffectsCard  The `itemEffects` flag.
 * @property {string} actor           The user's actor.
 * @property {string} item            The item's UUID (dead once a used cypher is removed).
 * @property {string} itemName
 * @property {string} img
 * @property {string|null} task       The use's task card, if it rolled one.
 * @property {string[]} targets       Targets when used, for templates for another creature.
 * @property {boolean} auto           Effects on targets, read at the use.
 * @property {{id: string, name: string, target: "self"|"other", data: object, applied: boolean,
 *   appliedTo: string[]}[]} templates
 */

/** Register the card's action and its chaining. Called during init. */
export function registerEffectCards() {
  registerCardActions(ACTIONS);
  Hooks.on(`${SYSTEM_ID}.taskKnown`, message => autoApplyLinked(message).catch(console.error));
}

/**
 * Post the card of an item's templates after it was used, applying what applies on its own. Does
 * nothing for an item with none. Called before a used cypher is removed.
 * @param {Item} item
 * @param {object} [options]
 * @param {string|null} [options.messageId]  The use's task card.
 * @param {"self"|"other"} [options.target]  Only the templates for this target (a creature ability's
 *   templates for another creature ride on its attack card instead).
 * @returns {Promise<ChatMessage|null>}
 */
export async function postItemEffects(item, { messageId = null, target = null } = {}) {
  const actor = item.actor;
  const templates = item.effects.filter(
    effect => !effect.transfer && (!target || templateTarget(effect.flags) === target)
  );
  if (!actor || !templates.length) return null;
  const source = { uuid: item.uuid, name: item.name };
  /** @type {EffectsCard} */
  let card = {
    actor: actor.uuid,
    item: item.uuid,
    itemName: item.name,
    img: item.img,
    task: messageId,
    targets: [...game.user.targets].map(token => token.document.uuid),
    auto: automation("effectsOnTargets"),
    templates: templates.map(effect => ({
      id: effect.id,
      name: effect.name,
      target: templateTarget(effect.flags),
      data: templateCopy(effect.toObject(), source),
      applied: false,
      appliedTo: []
    }))
  };
  // Apply effects on use: your own effects reach your sheet at the click.
  if (automation("applyEffects")) {
    for (const entry of card.templates.filter(e => e.target === "self")) {
      await putEffect(actor, entry.data);
      card = markApplied(card, entry.id, [actor.name]);
    }
  }
  const message = await ChatMessage.implementation.create({
    speaker: ChatMessage.implementation.getSpeaker({ actor }),
    content: await renderEffectsCard(card),
    flags: { [SYSTEM_ID]: { [FLAG]: card } }
  });
  await autoApply(message);
  return message;
}

/**
 * Put a template's copy on an actor, replacing an earlier copy of the same template.
 * @param {Actor} actor
 * @param {object} data  From `templateCopy`.
 * @returns {Promise<void>}
 */
export async function putEffect(actor, data) {
  const effects = actor.effects.map(effect => ({
    id: effect.id,
    origin: effect.origin,
    template: effect.getFlag(SYSTEM_ID, "template") ?? null
  }));
  const old = replacedCopies(effects, { origin: data.origin, template: data.flags.cypher.template });
  if (old.length) await actor.deleteEmbeddedDocuments("ActiveEffect", old);
  await actor.createEmbeddedDocuments("ActiveEffect", [data]);
}

/**
 * @param {EffectsCard} card
 * @param {string} id
 * @param {string[]} names
 * @returns {EffectsCard}
 */
function markApplied(card, id, names) {
  return {
    ...card,
    templates: card.templates.map(entry =>
      entry.id === id ? { ...entry, applied: true, appliedTo: [...entry.appliedTo, ...names] } : entry
    )
  };
}

/**
 * The card's content.
 * @param {EffectsCard} card
 * @returns {Promise<string>}
 */
export function renderEffectsCard(card) {
  const list = items => new Intl.ListFormat(game.i18n.lang, { type: "conjunction" }).format(items);
  return renderTemplate(CHAT_TEMPLATES.itemEffects, {
    img: card.img,
    itemName: card.itemName,
    rows: card.templates.map(entry => ({
      id: entry.id,
      applied: entry.applied,
      line: entry.applied
        ? game.i18n.format(
            entry.target === "self" ? "CYPHER.EffectCard.AppliedSelf" : "CYPHER.EffectCard.Applied",
            { effect: entry.name, targets: list(entry.appliedTo) }
          )
        : null,
      button: game.i18n.format("CYPHER.EffectCard.Apply", { effect: entry.name }),
      hint: entry.target === "other" ? game.i18n.localize("CYPHER.EffectCard.OnTargets") : null
    }))
  });
}

/**
 * Effects on targets: a card's templates for another creature reach its stored targets once its task's
 * success is known. Runs on the one client that wrote the task card or posted this one.
 * @param {ChatMessage} message  The effects card.
 * @returns {Promise<void>}
 */
async function autoApply(message) {
  const card = message.getFlag(SYSTEM_ID, FLAG);
  if (!card?.auto) return;
  // A deleted task card leaves the success unknown: the Apply effect button stays.
  const rolled = card.task ? game.messages.get(card.task) : null;
  const task = rolled ? messageTask(rolled) : null;
  for (const entry of card.templates.filter(e => e.target === "other")) {
    const targets = autoEffectTargets({
      enabled: true,
      success: task?.outcome.success ?? null,
      rolled: !!card.task,
      applied: entry.applied,
      targets: card.targets
    });
    if (!targets.length) continue;
    try {
      await runAction("applyEffect", message, { template: entry.id, targets });
    } catch (error) {
      // Already applied by an earlier run (a reroll after the verdict): nothing to say.
      if (error.message === "CYPHER.Warning.notAllowed") continue;
      // No GM to write to the targets: the Apply effect button stays.
      ui.notifications.warn(error.message, { localize: true });
    }
  }
}

/**
 * A task card whose success is now known (a verdict, a reroll): the effects card that followed it.
 * @param {ChatMessage} message  The task card.
 * @returns {Promise<void>}
 */
async function autoApplyLinked(message) {
  const linked = game.messages.contents.findLast(m => m.getFlag(SYSTEM_ID, FLAG)?.task === message.id);
  if (linked) await autoApply(linked);
}

/** The card's action. */
const ACTIONS = {
  /**
   * Apply one template: to the card's actor, or for another creature to the targets stored at the use
   * (else the tokens targeted now). Without permission over them it goes through the active GM.
   */
  applyEffect: {
    once: true,
    activeGMOnly: true,
    collect(button, message) {
      const card = message.getFlag(SYSTEM_ID, FLAG);
      const entry = card?.templates.find(e => e.id === button.dataset.template);
      if (entry?.target !== "other") return { template: button.dataset.template };
      const targets = card.targets.length
        ? card.targets
        : [...game.user.targets].map(token => token.document.uuid);
      if (!targets.length) throw new Error("CYPHER.Warning.noTargets");
      return { template: entry.id, targets };
    },
    allowed(message, user, { template }) {
      const card = message.getFlag(SYSTEM_ID, FLAG);
      const entry = card?.templates.find(e => e.id === template);
      return !!entry && !entry.applied && (user.isGM || owns(fromUuidSync(card.actor), user));
    },
    local(message, user, { template, targets = [] }) {
      const card = message.getFlag(SYSTEM_ID, FLAG);
      const entry = card?.templates.find(e => e.id === template);
      if (!message.isOwner || !entry) return false;
      if (entry.target === "self") return owns(fromUuidSync(card.actor), user);
      return targets.every(uuid => owns(fromUuidSync(uuid)?.actor, user));
    },
    run(message, { template, targets = [] }) {
      return queueCardWrite(message, async () => {
        let card = message.getFlag(SYSTEM_ID, FLAG);
        const entry = card?.templates.find(e => e.id === template);
        if (!entry || entry.applied) throw new Error("CYPHER.Warning.notAllowed");
        const actors =
          entry.target === "self"
            ? [fromUuidSync(card.actor)]
            : targets.map(uuid => fromUuidSync(uuid)?.actor ?? null);
        const names = [];
        for (const actor of actors.filter(Boolean)) {
          await putEffect(actor, entry.data);
          names.push(actor.name);
        }
        if (!names.length) throw new Error("CYPHER.Warning.noTargets");
        card = markApplied(card, entry.id, names);
        await message.update({
          content: await renderEffectsCard(card),
          [`flags.${SYSTEM_ID}.${FLAG}`]: card
        });
      });
    }
  }
};
