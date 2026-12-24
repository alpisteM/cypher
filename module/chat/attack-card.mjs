/**
 * The NPC attack card: one defense per character, taking the attack for another, and Prompt for defense.
 */
import { chooseDefense } from "../applications/defense-chooser.mjs";
import { hitLanded, promptUserId } from "../rules/automation.mjs";
import { defenseOutcome } from "../rules/combat.mjs";
import { rowExtras } from "../rules/creature-ability.mjs";
import { attackWounds, canTakeAttack, defenseChoices, getResult, resultKey } from "../rules/defense-card.mjs";
import { SYSTEM_ID, automation } from "../settings.mjs";
import { owns, queueCardWrite, registerCardActions, runAction } from "./card-actions.mjs";
import { DEFENSE_ICONS, defenseLabel, resultText, usableShield, woundLabel } from "./defense-text.mjs";
import {
  attackPoolDamage,
  currentResult,
  pendingApply,
  pendingResultText,
  resultApplyButtons
} from "./pending-defense.mjs";
import { registerResultCard, removeCardResult, writeCardResult } from "./result-card.mjs";
import { CHAT_TEMPLATES } from "./templates.mjs";
import { addUndo } from "./undo-card.mjs";

const { renderTemplate } = foundry.applications.handlebars;

/** Register the card's actions and its hook. Called during init. */
export function registerAttackCard() {
  registerCardActions(ACTIONS);
  registerResultCard(ATTACK_CARD);
  Hooks.on("createChatMessage", onCreateAttack);
}

/**
 * Names joined as running text ("A, B and C").
 * @param {string[]} names
 * @returns {string}
 */
function listFormat(names) {
  return new Intl.ListFormat(game.i18n.lang, { type: "conjunction" }).format(names);
}

/**
 * Content of an NPC attack card from its flag. A card for a target hides the defense buttons once
 * the target has a result; an untargeted card keeps them for the other characters.
 * @param {object} card  The `npcAttack` flag.
 * @returns {Promise<string>}
 */
export function renderAttackCard(card) {
  const { attack } = card;
  const target = card.target ? fromUuidSync(card.target) : null;
  const title = game.i18n.format(
    card.target ? "CYPHER.NPCAttack.Title" : "CYPHER.NPCAttack.TitleUntargeted",
    {
      npc: card.npcName,
      level: card.difficulty,
      target: card.targetName
    }
  );
  const wound = attack.wound
    ? attack.count > 1
      ? game.i18n.format("CYPHER.NPCAttack.WoundCount", {
          count: attack.count,
          wound: woundLabel(attack.wound)
        })
      : game.i18n.format("CYPHER.NPCAttack.Wound", { wound: woundLabel(attack.wound) })
    : game.i18n.localize("CYPHER.NPCAttack.NoWound");
  const details = [
    attack.name || game.i18n.localize("CYPHER.Sheet.UnnamedAttack"),
    { text: wound, wound: attack.wound },
    game.i18n.format("CYPHER.NPCAttack.Difficulty", { difficulty: card.difficulty })
  ];
  if (attack.onDodge) {
    details.push(game.i18n.format("CYPHER.NPCAttack.OnDodge", { wound: woundLabel(attack.onDodge) }));
  }
  if (attack.area) details.push(game.i18n.localize("CYPHER.NPCAttack.Area"));
  if (attack.poolDamage?.stat && attack.poolDamage.amount > 0) {
    details.push(
      game.i18n.format("CYPHER.NPCAttack.PoolDamage", {
        amount: attack.poolDamage.amount,
        stat: game.i18n.localize(CONFIG.CYPHER.stats[attack.poolDamage.stat])
      })
    );
    if (attack.ignoreArmor) details.push(game.i18n.localize("CYPHER.NPCAttack.IgnoresArmor"));
  }
  const done = card.target && getResult(card.results, card.target);
  // An untargeted card can't know who defends: Shield is offered and checked on the click.
  const shield = !card.target || !!usableShield(target);
  const buttons = done
    ? []
    : defenseChoices(attack, { shield }).map(key => ({
        key,
        icon: DEFENSE_ICONS[key],
        label: defenseLabel(key, attack)
      }));
  if (card.effects?.length) {
    details.push(
      game.i18n.format("CYPHER.CreatureAbility.Card.Effects", {
        effects: listFormat(card.effects.map(effect => effect.name))
      })
    );
  }
  const followNames = new Map((card.then ?? []).map(entry => [entry.id, entry.name]));
  const results = Object.values(card.results ?? {}).map(stored => {
    const result = currentResult(stored);
    const apply = resultApplyButtons(stored);
    const extras = rowExtras(result, card);
    // What the row's ability effects and follow-ups did, in the past tense.
    const lines = [];
    if (stored.effectsApplied) {
      lines.push(
        game.i18n.format("CYPHER.CreatureAbility.Card.EffectsApplied", {
          effects: listFormat(card.effects.map(effect => effect.name))
        })
      );
    }
    for (const id of stored.followed ?? []) {
      lines.push(
        game.i18n.format("CYPHER.CreatureAbility.Card.Followed", { name: followNames.get(id) ?? "?" })
      );
    }
    return {
      actor: result.actor,
      text: pendingResultText(resultText(result, attack), apply, stored.apply),
      lines,
      takeable: canTakeAttack(result),
      apply,
      effectButton: extras.effects
        ? game.i18n.format("CYPHER.EffectCard.Apply", {
            effect: listFormat(card.effects.map(effect => effect.name))
          })
        : null,
      followUps: extras.followUps
    };
  });
  return renderTemplate(CHAT_TEMPLATES.npcAttack, {
    title,
    details: details.map(detail => (typeof detail === "string" ? { text: detail } : detail)),
    text: card.text || "",
    buttons,
    results,
    untargeted: !card.target
  });
}

/**
 * The actor the current user defends with on an attack card: the target, or for an untargeted
 * card their own character (or, failing that, a character token they control).
 * @param {object} card  The `npcAttack` flag.
 * @returns {Actor|null}
 */
export function attackDefender(card) {
  if (card.target) return fromUuidSync(card.target);
  const controlled = canvas?.tokens?.controlled.map(token => token.actor) ?? [];
  return (
    game.user.character ?? controlled.find(actor => actor?.type === "character" && actor.isOwner) ?? null
  );
}

/**
 * Show the defense buttons of an NPC attack card only to who can defend: the target's owners (and
 * the GM), or on an untargeted card anyone with a character. Disabled once that actor has a result.
 * @param {ChatMessage} message
 * @param {HTMLElement} html
 * @param {object} card  The `npcAttack` flag.
 */
export function wireDefenseButtons(message, html, card) {
  const buttons = html.querySelectorAll("[data-defense]");
  if (!buttons.length) return;
  const defender = attackDefender(card);
  const visible = card.target ? !!defender?.isOwner : game.user.isGM || !!defender;
  const done = !!defender && !!getResult(card.results, defender.uuid);
  for (const button of buttons) {
    if (!visible) {
      button.remove();
      continue;
    }
    button.disabled = done || defending.has(defenseLock(message, defender));
    button.addEventListener("click", event => onDefend(event, message));
  }
}

/**
 * The one user who rolls on their own for a character (see `promptUserId`).
 * @param {Actor} actor
 * @returns {string|null}
 */
export function promptUser(actor) {
  return promptUserId({
    actorId: actor.id,
    owners: game.users.filter(user => owns(actor, user)).map(user => user.id),
    users: game.users.map(user => ({
      id: user.id,
      active: user.active,
      isGM: user.isGM,
      characterId: user.character?.id ?? null
    }))
  });
}

/** The defense choosers of this client, one after another. */
let defensePrompts = Promise.resolve();

/**
 * Prompt for defense (Automated): an NPC attack card with a targeted character opens the defense choice
 * on one client, its player's. Closing it leaves the card's buttons.
 * @param {ChatMessage} message
 */
function onCreateAttack(message) {
  const card = message.getFlag(SYSTEM_ID, "npcAttack");
  if (!card?.prompt || !card.target) return;
  const defender = fromUuidSync(card.target);
  if (defender?.type !== "character" || promptUser(defender) !== game.user.id) return;
  // One chooser at a time: an attack on several of this player's characters asks for each in turn.
  const next = () => promptDefense(message, card, defender).catch(console.error);
  defensePrompts = defensePrompts.then(next, next);
}

/**
 * Open the defense choice for one prompted attack, then defend with what the player picked.
 * @param {ChatMessage} message
 * @param {object} card        The `npcAttack` flag.
 * @param {Actor} defender
 * @returns {Promise<void>}
 */
async function promptDefense(message, card, defender) {
  // Defended with the card's buttons while an earlier chooser was open.
  if (getResult(message.getFlag(SYSTEM_ID, "npcAttack")?.results, defender.uuid)) return;
  const choices = defenseChoices(card.attack, { shield: !!usableShield(defender) }).map(key => ({
    key,
    icon: DEFENSE_ICONS[key],
    label: defenseLabel(key, card.attack)
  }));
  const title = game.i18n.format("CYPHER.Defense.PromptTitle", {
    npc: card.npcName,
    attack: card.attack.name
  });
  const content = game.i18n.format("CYPHER.Defense.Prompt", { name: defender.name });
  const choice = await chooseDefense(choices, title, content);
  if (choice) await defend(message, choice);
}

/** Defenses being rolled on this client, so a double click can't defend twice. */
const defending = new Set();

/**
 * @param {ChatMessage} message
 * @param {Actor|null} actor
 * @returns {string}
 */
function defenseLock(message, actor) {
  return `${message.id}.${actor?.uuid}`;
}

/**
 * A defense button: claim the defense on the card (one per character, checked by the GM), roll it
 * here with the attack pre-filled, then record what happened. The wound is applied by the roll, so
 * the claim comes first: a second click, here or on another client, is refused before any roll.
 * @param {PointerEvent} event
 * @param {ChatMessage} message
 */
function onDefend(event, message) {
  event.preventDefault();
  const buttons = [
    ...(event.currentTarget.closest(".cypher-card")?.querySelectorAll("[data-defense]") ?? [])
  ];
  return defend(message, event.currentTarget.dataset.defense, buttons);
}

/**
 * Defend against an NPC attack card: claim the defense on the card (one per character, checked by the
 * GM), roll it here with the attack pre-filled, then record what happened. Shared by the card's buttons
 * and Prompt for defense.
 * @param {ChatMessage} message
 * @param {string} defense
 * @param {HTMLButtonElement[]} [buttons]  The card's defense buttons, disabled while it rolls.
 * @returns {Promise<void>}
 */
export async function defend(message, defense, buttons = []) {
  const card = message.getFlag(SYSTEM_ID, "npcAttack");
  const defender = attackDefender(card);
  const warn = key => ui.notifications.warn(key, { localize: true });
  if (!defender) return warn(card.target ? "CYPHER.Warning.notAllowed" : "CYPHER.Warning.noDefender");
  if (!defender.isOwner || defender.type !== "character") return warn("CYPHER.Warning.notAllowed");
  if (getResult(card.results, defender.uuid)) return warn("CYPHER.Warning.alreadyDefended");
  if (!defenseChoices(card.attack, { shield: true }).includes(defense)) return;
  const shield = defense === "shield" ? usableShield(defender) : null;
  if (defense === "shield" && !shield) return warn("CYPHER.Warning.noShield");

  const lock = defenseLock(message, defender);
  if (defending.has(lock)) return;
  defending.add(lock);
  for (const button of buttons) button.disabled = true;
  try {
    await runAction("claimDefense", message, { actor: defender.uuid });
    // The difficulty is the attacker's level (p. 291): the player reads it, and only eases or hinders it.
    const result = await rollAttackDefense(defender, defense, card, shield, {
      task: { dialogLock: { difficulty: "locked" } }
    });
    // Cancelled before anything happened: free the card for another try.
    if (!result) {
      // Unlock first: the release re-renders the card, and a locked render disables the new buttons.
      defending.delete(lock);
      return await runAction("releaseDefense", message, { actor: defender.uuid });
    }
    await runAction("recordDefense", message, {
      actor: defender.uuid,
      defense,
      outcome: result.outcome,
      wound: result.wound || null,
      wounds: result.wounds ?? (result.wound ? [result.wound] : []),
      shield: !!result.shield,
      hit: result.hit ?? null,
      apply: result.apply ?? null
    });
  } catch (error) {
    // A failure after the claim stays claimed (a wound may already be taken); the GM can reset it.
    ui.notifications.error(error.message, { localize: true });
  } finally {
    defending.delete(lock);
    for (const button of buttons) button.disabled = false;
  }
}

/**
 * Roll the chosen defense against the card's attack, applying the wound and any Pool damage.
 * Not defending takes the full wound (if the attack has one) and the Pool damage.
 * @param {Actor} defender
 * @param {string} defense
 * @param {object} card     The `npcAttack` flag.
 * @param {Item|null} shield
 * @param {object} [options]
 * @param {object} [options.task]     Extra task options.
 * @param {boolean} [options.defer]   Apply nothing: a roll request settles it at Reveal.
 * @returns {Promise<{outcome: string, wound: string|null, shield: boolean}|{roll?: object, deferred: true}|null>}
 *   Null if cancelled.
 */
export async function rollAttackDefense(defender, defense, card, shield, { task, defer = false } = {}) {
  const { attack, difficulty } = card;
  const poolDamage = attackPoolDamage(attack);
  const wound = attack.wound || null;
  if (defense === "none") {
    if (defer) return { deferred: true };
    const wounds = attackWounds(attack, { defense: "none", success: false });
    // Apply defense results off: the card's row offers the hit as buttons.
    if (!automation("defenseResults") && (wound || poolDamage)) {
      return {
        outcome: "taken",
        wound,
        wounds,
        shield: false,
        hit: null,
        apply: pendingApply("none", attack)
      };
    }
    const hit = await defender.applyHit({ wounds, poolDamage });
    return { outcome: "taken", wound, wounds, shield: false, hit };
  }
  // The apply buttons, if any, go on this card's row, not on the defense roll's card.
  const options = {
    difficulty,
    wound,
    count: attack.count ?? 1,
    onDodge: attack.onDodge || null,
    ignoreArmor: !!attack.ignoreArmor,
    area: attack.area,
    poolDamage,
    task,
    defer,
    pendingCard: false
  };
  let result;
  if (defense === "stat") result = await defender.rollDefense("stat", { ...options, stat: attack.stat });
  else if (defense === "shield")
    result = await defender.rollDefense("block", { ...options, shieldId: shield.id });
  else result = await defender.rollDefense(defense, options);
  // An attack with neither a wound nor Pool damage still records whether the defense held.
  if (result && !defer && !result.outcome) {
    result.outcome = defenseOutcome(null, null, result.roll.outcome.success);
  }
  if (result?.pending) {
    result.apply = pendingApply(defense, attack, {
      shieldId: result.pending.shieldId,
      messageId: result.roll.messageId,
      success: result.roll.outcome.success
    });
  }
  return result;
}

/**
 * Whether a user may defend with an actor on an NPC attack card: a character they own, and the
 * card's target if it has one.
 * @param {ChatMessage} message
 * @param {User} user
 * @param {string} actorUuid
 * @returns {boolean}
 */
function canDefend(message, user, actorUuid) {
  const card = message.getFlag(SYSTEM_ID, "npcAttack");
  if (!card || typeof actorUuid !== "string") return false;
  if (card.target && card.target !== actorUuid) return false;
  const actor = fromUuidSync(actorUuid);
  return actor?.type === "character" && owns(actor, user);
}

/** @type {import("./result-card.mjs").ResultCard} */
const ATTACK_CARD = {
  flag: "npcAttack",
  render: renderAttackCard,
  takenKey: "CYPHER.Warning.alreadyDefended"
};

/** @type {Record<string, import("./card-actions.mjs").CardAction>} */
const ACTIONS = {
  /**
   * Claim an actor's defense on an NPC attack card before rolling it, so nobody can defend with
   * that actor at the same time. Called by the defense buttons, not by a button of its own.
   */
  claimDefense: {
    activeGMOnly: true,
    allowed: (message, user, { actor }) => canDefend(message, user, actor),
    local: message => message.isOwner,
    run: (message, { actor }, user) =>
      writeCardResult(message, ATTACK_CARD, actor, { pending: true, user: user.id })
  },

  /** Settle a claimed defense with what happened (the wound was already applied by the defender). */
  recordDefense: {
    activeGMOnly: true,
    allowed(message, user, data) {
      return (
        canDefend(message, user, data.actor) &&
        ["block", "dodge", "shield", "stat", "none"].includes(data.defense) &&
        ["avoided", "reduced", "taken"].includes(data.outcome) &&
        (data.wound === null || data.wound in CONFIG.CYPHER.wounds) &&
        (data.wounds === undefined ||
          (Array.isArray(data.wounds) && data.wounds.every(wound => wound in CONFIG.CYPHER.wounds)))
      );
    },
    local: message => message.isOwner,
    async run(message, { actor, defense, outcome, wound, wounds, shield, hit, apply }, user) {
      const { attack } = message.getFlag(SYSTEM_ID, "npcAttack");
      // A row reset and answered again gets a new id, so an older Undo can't clear the new row.
      const rowId = foundry.utils.randomID();
      await writeCardResult(message, ATTACK_CARD, actor, {
        rowId,
        user: user.id,
        defense,
        outcome,
        wound,
        ...(wounds ? { wounds } : {}),
        shield: !!shield,
        hit: hit ?? null,
        // Apply defense results off: what the row's buttons apply, from the card's own attack.
        ...(apply ? { apply: pendingApply(defense, attack, apply) } : {})
      });
      // The row's ability effects and follow-ups, if they go on their own (ability-cards.mjs).
      Hooks.callAll(`${SYSTEM_ID}.attackRow`, message, actor);
      // Apply defense results on: the hit landed with no click, so the card offers to undo it.
      if (!apply && hitLanded(hit)) {
        await addUndo(message, {
          actor,
          kind: "hit",
          hit,
          stat: attack.poolDamage?.stat,
          shield: !!shield,
          row: "npcAttack",
          rowId,
          line: { key: "CYPHER.Undo.Line.Hit", data: { name: fromUuidSync(actor)?.name ?? "?" } }
        });
      }
      return true;
    }
  },

  /**
   * Another character steps in front of an attack that hit (p. 308): the hit is given back, and they
   * take it with one more minor wound. On the active GM, who can write to both characters. Once per
   * turn stays with the table.
   */
  takeAttack: {
    activeGMOnly: true,
    collect(button) {
      const taker = attackDefender({});
      if (taker) return { actor: button.dataset.actor, taker: taker.uuid };
      ui.notifications.warn("CYPHER.Warning.noTaker", { localize: true });
      return null;
    },
    allowed(message, user, { actor, taker }) {
      const character = typeof taker === "string" ? fromUuidSync(taker) : null;
      const card = message.getFlag(SYSTEM_ID, "npcAttack");
      return (
        character?.type === "character" &&
        owns(character, user) &&
        canTakeAttack(currentResult(getResult(card?.results, actor)), taker)
      );
    },
    run: (message, { actor, taker }) =>
      queueCardWrite(message, async () => {
        const card = message.getFlag(SYSTEM_ID, "npcAttack");
        const result = getResult(card.results, actor);
        if (!canTakeAttack(currentResult(result), taker)) throw new Error("CYPHER.Warning.notAllowed");
        const { attack } = card;
        const hitActor = fromUuidSync(actor);
        // A hit left pending and never applied has nothing to give back; taking it hides its buttons.
        const unapplied = !!result.apply && !result.hit;
        const clean =
          unapplied || (hitActor ? await hitActor.restoreHit(result.hit, attack.poolDamage?.stat) : false);
        const stepper = fromUuidSync(taker);
        await stepper.applyHit({
          wounds: attackWounds(attack, { defense: "none", success: false }),
          poolDamage: attackPoolDamage(attack)
        });
        await stepper.takeWound("minor");
        const key = resultKey(actor);
        const changed = { ...result, takenBy: stepper.name };
        await message.update({
          content: await renderAttackCard({ ...card, results: { ...card.results, [key]: changed } }),
          [`flags.${SYSTEM_ID}.npcAttack.results.${key}`]: changed
        });
        return { clean, name: result.name };
      }),
    notify({ clean, name }) {
      if (!clean) ui.notifications.warn(game.i18n.format("CYPHER.NPCAttack.TakeNotUndone", { name }));
    }
  },

  /** Free a claimed defense that was cancelled before anything was rolled. */
  releaseDefense: {
    activeGMOnly: true,
    allowed(message, user, { actor }) {
      const result = getResult(message.getFlag(SYSTEM_ID, "npcAttack")?.results, actor);
      return canDefend(message, user, actor) && !!result?.pending && result.user === user.id;
    },
    local: message => message.isOwner,
    run: (message, { actor }) => removeCardResult(message, ATTACK_CARD, actor)
  },

  /** The GM clears an actor's defense result so they can defend again; the wound isn't undone. */
  resetDefense: {
    activeGMOnly: true,
    collect: button => ({ actor: button.dataset.actor }),
    allowed: (message, user, { actor }) =>
      user.isGM && !!getResult(message.getFlag(SYSTEM_ID, "npcAttack")?.results, actor),
    run: (message, { actor }) => removeCardResult(message, ATTACK_CARD, actor)
  }
};
