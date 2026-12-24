/**
 * The GM's roll request card: one row per character, answered with that character's normal task
 * card. A concealed request keeps the difficulty and the outcome from the player until the GM
 * reveals them, and settles a hazard's consequence then, once.
 */
import { attackDefender, promptUser, rollAttackDefense } from "./attack-card.mjs";
import { owns, registerCardActions, runAction } from "./card-actions.mjs";
import { DEFENSE_ICONS, defenseLabel, resultText, usableShield, woundLabel } from "./defense-text.mjs";
import {
  attackPoolDamage,
  currentResult,
  pendingApply,
  pendingResultText,
  resultApplyButtons
} from "./pending-defense.mjs";
import { patchCardResult, registerResultCard, removeCardResult, writeCardResult } from "./result-card.mjs";
import { messageTask, updateTaskRequest } from "./task-message.mjs";
import { defenseChoices, getResult } from "../rules/defense-card.mjs";
import {
  announcesDifficulty,
  requestRows,
  revealableActors,
  settlesOnRoll,
  showRevealAll
} from "../rules/roll-request.mjs";
import { defenseApplication, hitLanded } from "../rules/automation.mjs";
import { SYSTEM_ID, automation } from "../settings.mjs";
import { addUndo } from "./undo-card.mjs";
import { chooseDefense } from "../applications/defense-chooser.mjs";

const { renderTemplate } = foundry.applications.handlebars;

const TEMPLATE = "systems/cypher/templates/chat/roll-request.hbs";

/** Name of the message flag holding the request. */
const FLAG = "rollRequest";

/** How the shared card writers reach this card. */
const CARD = { flag: FLAG, render: renderRequestCard, takenKey: "CYPHER.Warning.alreadyAnswered" };

/**
 * Register the card's actions and its render hook. Called during init, after registerChat.
 */
export function registerRollRequestCard() {
  registerCardActions(ACTIONS);
  registerResultCard(CARD);
  Hooks.on("renderChatMessageHTML", onRenderMessage);
  Hooks.on("createChatMessage", onCreateRequest);
}

/**
 * Open requested rolls (Automated): a request that names characters opens each one's roll on one client,
 * its player's, one after another. A hazard asks for the defense first; closing a dialog leaves that
 * row's buttons. An open request (nobody named) is unchanged.
 * @param {ChatMessage} message
 */
async function onCreateRequest(message) {
  const card = message.getFlag(SYSTEM_ID, FLAG);
  if (!card?.openRolls || !card.actors?.length) return;
  for (const uuid of card.actors) {
    const actor = fromUuidSync(uuid);
    if (actor?.type !== "character" || promptUser(actor) !== game.user.id) continue;
    let defense = null;
    if (card.hazard) {
      const title = card.label || game.i18n.localize("CYPHER.RollRequest.Title");
      const content = game.i18n.format("CYPHER.Defense.Prompt", { name: actor.name });
      defense = await chooseDefense(
        defenseButtons(card.hazard, { shield: !!usableShield(actor) }),
        title,
        content
      );
      if (!defense) continue;
    }
    await answer(message, uuid, defense);
  }
}

/**
 * Post a roll request to chat.
 * @param {object} request  The `rollRequest` flag, without results.
 * @returns {Promise<ChatMessage>}
 */
export async function createRequest(request) {
  // Open requested rolls, read at the post: each named character's player gets the roll on their own.
  const card = { ...request, openRolls: automation("openRollRequests"), results: {} };
  return ChatMessage.implementation.create({
    content: await renderRequestCard(card),
    flags: { [SYSTEM_ID]: { [FLAG]: card } }
  });
}

/* -------------------------------------------- */
/*  Rendering                                   */
/* -------------------------------------------- */

/**
 * The lines under the card's title. The card doesn't announce the difficulty until every row is
 * revealed, though a task card revealed earlier shows it to whoever reads that card.
 * @param {object} card  The `rollRequest` flag.
 * @returns {{text: string, gmOnly?: boolean}[]}
 */
function requestDetails(card) {
  const { hazard } = card;
  const t = (key, data) => game.i18n.format(key, data);
  const details = [];
  if (!hazard) details.push({ text: game.i18n.localize(CONFIG.CYPHER.stats[card.stat]) });
  details.push({
    text: t("CYPHER.NPCAttack.Difficulty", { difficulty: card.difficulty }),
    gmOnly: !announcesDifficulty(card)
  });
  if (card.target) details.push({ text: t("CYPHER.Task.Targets", { names: card.target.name }) });
  if (hazard?.wound)
    details.push({
      text: t("CYPHER.NPCAttack.Wound", { wound: woundLabel(hazard.wound) }),
      wound: hazard.wound
    });
  if (hazard?.poolDamage) {
    const { amount, stat } = hazard.poolDamage;
    details.push({
      text: t("CYPHER.NPCAttack.PoolDamage", {
        amount,
        stat: game.i18n.localize(CONFIG.CYPHER.stats[stat])
      })
    });
  }
  if (hazard?.area) details.push({ text: game.i18n.localize("CYPHER.NPCAttack.Area") });
  return details;
}

/**
 * What a row says about an answer. Rows carry no d20, so a reroll on the task card can't make them
 * stale; the task card stays the authority.
 * @param {object} card    The `rollRequest` flag.
 * @param {object} result  The row's result.
 * @param {string} name
 * @returns {string}
 */
function answerText(card, result, name) {
  const row = key => game.i18n.format("CYPHER.RollRequest.Row", { name, text: game.i18n.localize(key) });
  if (result.deleted) return game.i18n.format("CYPHER.RollRequest.Deleted", { name: result.name ?? name });
  if (result.pending) return row("CYPHER.RollRequest.Rolling");
  if (!settlesOnRoll(card.visibility) && !result.revealed) return row("CYPHER.RollRequest.Awaiting");
  if (card.hazard) {
    // A revealed hazard shows its result only once it has been applied.
    return result.outcome ? resultText({ ...result, name }, card.hazard) : row("CYPHER.RollRequest.Awaiting");
  }
  if (settlesOnRoll(card.visibility)) return row("CYPHER.RollRequest.Rolled");
  if (typeof result.success !== "boolean") return row("CYPHER.RollRequest.Awaiting");
  return row(result.success ? "CYPHER.Task.Success" : "CYPHER.Task.Failure");
}

/**
 * A hazard's defense buttons.
 * @param {object} attack
 * @param {{shield?: boolean}} options
 * @returns {{key: string, icon: string, label: string}[]}
 */
function defenseButtons(attack, options) {
  return defenseChoices(attack, options).map(key => ({
    key,
    icon: DEFENSE_ICONS[key],
    label: defenseLabel(key, attack)
  }));
}

/**
 * Content of a request card from its flag.
 * @param {object} card  The `rollRequest` flag.
 * @returns {Promise<string>}
 */
export function renderRequestCard(card) {
  const { hazard } = card;
  const deferred = !settlesOnRoll(card.visibility);
  const rows = requestRows(card).map(uuid => {
    const actor = fromUuidSync(uuid);
    const name = actor?.name ?? "?";
    const result = getResult(card.results, uuid);
    if (result) {
      const apply = resultApplyButtons(result);
      return {
        uuid,
        text: pendingResultText(answerText(card, currentResult(result), name), apply, result.apply),
        apply,
        reveal: deferred && !result.pending && !result.revealed,
        reset: true
      };
    }
    const defenses = hazard ? defenseButtons(hazard, { shield: !!usableShield(actor) }) : [];
    return { uuid, text: name, roll: !hazard, defenses };
  });
  const { ready, missing } = revealableActors(card.results, id => game.messages.has(id));
  return renderTemplate(TEMPLATE, {
    title: card.label || game.i18n.localize("CYPHER.RollRequest.Title"),
    details: requestDetails(card),
    hint: card.hint,
    rows,
    // An open card can't know who answers: Shield is offered and checked on the click.
    open: !card.actors.length && {
      roll: !hazard,
      defenses: hazard ? defenseButtons(hazard, { shield: true }) : []
    },
    revealAll: showRevealAll(deferred, { ready, missing })
  });
}

/**
 * Show the answer buttons only to the owners of each row's character, and wire them up.
 * @param {ChatMessage} message
 * @param {HTMLElement} html
 */
function onRenderMessage(message, html) {
  if (!message.getFlag(SYSTEM_ID, FLAG)) return;
  for (const button of html.querySelectorAll("[data-request-actor]")) {
    const uuid = button.dataset.requestActor;
    if (!fromUuidSync(uuid)?.isOwner) {
      button.remove();
      continue;
    }
    button.disabled = answering.has(answerLock(message, uuid));
    button.addEventListener("click", event => onAnswer(event, message));
  }
  // The character may change later, so these show to everyone and the click checks who answers.
  const { results } = message.getFlag(SYSTEM_ID, FLAG);
  const answerer = attackDefender({})?.uuid;
  for (const button of html.querySelectorAll("[data-request-open]")) {
    button.disabled =
      !!answerer && (!!getResult(results, answerer) || answering.has(answerLock(message, answerer)));
    button.addEventListener("click", event => onAnswer(event, message));
  }
  for (const group of html.querySelectorAll(".cypher-card-buttons")) {
    if (!group.childElementCount) group.remove();
  }
}

/* -------------------------------------------- */
/*  Answering                                   */
/* -------------------------------------------- */

/** Answers being rolled on this client, so a double click can't roll twice. */
const answering = new Set();

/**
 * @param {ChatMessage} message
 * @param {string} uuid
 * @returns {string}
 */
function answerLock(message, uuid) {
  return `${message.id}.${uuid}`;
}

/**
 * A Roll or defense button: claim the row (one answer per character, checked by the GM), roll here,
 * then record the answer. A cancelled roll spent nothing, so it frees the row for another try.
 * @param {PointerEvent} event
 * @param {ChatMessage} message
 */
function onAnswer(event, message) {
  event.preventDefault();
  const button = event.currentTarget;
  // An open card's buttons name no character: the user answers with their own.
  const uuid = button.dataset.requestActor ?? attackDefender({})?.uuid;
  const defense = button.dataset.requestDefense ?? null;
  const group = button.closest("li, .cypher-request-open");
  const buttons = [...(group?.querySelectorAll("[data-request-actor], [data-request-open]") ?? [])];
  return answer(message, uuid, defense, buttons);
}

/**
 * Answer a request for a character: claim its row, roll, and record the answer. Shared by the card's
 * buttons and Open requested rolls.
 * @param {ChatMessage} message
 * @param {string|undefined} uuid
 * @param {string|null} defense         The chosen defense, on a hazard.
 * @param {HTMLButtonElement[]} [buttons]  The row's buttons, disabled while it rolls.
 * @returns {Promise<void>}
 */
export async function answer(message, uuid, defense, buttons = []) {
  const card = message.getFlag(SYSTEM_ID, FLAG);
  const actor = fromUuidSync(uuid);
  const warn = key => ui.notifications.warn(key, { localize: true });
  if (!uuid) return warn("CYPHER.Warning.noAnswerer");
  if (!actor?.isOwner || actor.type !== "character") return warn("CYPHER.Warning.notAllowed");
  if (getResult(card.results, uuid)) return warn("CYPHER.Warning.alreadyAnswered");
  const shield = defense === "shield" ? usableShield(actor) : null;
  if (defense === "shield" && !shield) return warn("CYPHER.Warning.noShield");

  const lock = answerLock(message, uuid);
  if (answering.has(lock)) return;
  answering.add(lock);
  for (const element of buttons) element.disabled = true;
  try {
    await runAction("requestClaim", message, { actor: uuid });
    const answer = await rollAnswer(actor, card, message, defense, shield);
    if (!answer) {
      // Unlock first: the release re-renders the card, and a locked render disables the new buttons.
      answering.delete(lock);
      return await runAction("requestRelease", message, { actor: uuid });
    }
    await runAction("requestRecord", message, { actor: uuid, ...answer });
  } catch (error) {
    // A failure after the claim stays claimed (a wound may already be taken); the GM can reset it.
    ui.notifications.error(error.message, { localize: true });
  } finally {
    answering.delete(lock);
    for (const element of buttons) element.disabled = false;
  }
}

/**
 * Roll a character's answer to a request.
 * @param {Actor} actor
 * @param {object} card           The `rollRequest` flag.
 * @param {ChatMessage} message
 * @param {string|null} defense   The chosen defense, on a hazard.
 * @param {Item|null} shield
 * @returns {Promise<object|null>}  The fields to record, or null if cancelled.
 */
async function rollAnswer(actor, card, message, defense, shield) {
  const { hazard, visibility, difficulty, hint } = card;
  const visible = settlesOnRoll(visibility);
  const dialogLock = { difficulty: visible ? "locked" : "hidden" };
  const request = {
    messageId: message.id,
    visibility,
    revealed: visible,
    // A hazard requests no Pool: the defense decides which one is rolled.
    requestedStat: hazard ? null : card.stat,
    hint
  };
  if (!hazard) {
    const roll = await actor.rollTask({
      stat: card.stat,
      difficulty,
      label: card.label,
      request,
      dialogLock
    });
    return roll && { stat: roll.task.stat, messageId: roll.messageId };
  }
  const result = await rollAttackDefense(actor, defense, { attack: hazard, difficulty }, shield, {
    task: { request, dialogLock: { ...dialogLock, stat: true } },
    defer: !visible
  });
  if (!result) return null;
  const answer = {
    defense,
    stat: result.roll?.task.stat ?? null,
    messageId: result.roll?.messageId ?? null,
    shieldId: shield?.id ?? null
  };
  if (!visible) return answer;
  return {
    ...answer,
    outcome: result.outcome,
    wound: result.wound || null,
    shield: !!result.shield,
    hit: result.hit ?? null,
    apply: result.apply ?? null
  };
}

/* -------------------------------------------- */
/*  Reveal                                      */
/* -------------------------------------------- */

/** Reveals running on this client, so a double click can't settle twice. */
const revealing = new Set();

/**
 * Reveal the rows that can be, warning about the ones whose task card was deleted.
 * @param {ChatMessage} message
 * @param {string} [only]  One actor's UUID; every answered row without it.
 * @returns {Promise<true>}
 */
async function reveal(message, only) {
  const { results } = message.getFlag(SYSTEM_ID, FLAG);
  const chosen = only ? { only: getResult(results, only) ?? {} } : results;
  const { ready, missing } = revealableActors(chosen, id => game.messages.has(id));
  for (const uuid of missing) {
    const name = fromUuidSync(uuid)?.name ?? "?";
    ui.notifications.warn(game.i18n.format("CYPHER.Warning.taskCardMissing", { name }));
  }
  for (const uuid of ready) await revealActor(message, uuid);
  return true;
}

/**
 * Reveal one row. `revealed` is written first: a failure later leaves a row the GM fixes by hand, and
 * never one that could apply its consequence a second time.
 * @param {ChatMessage} message
 * @param {string} uuid
 */
async function revealActor(message, uuid) {
  const lock = `${message.id}.${uuid}`;
  if (revealing.has(lock)) return;
  revealing.add(lock);
  try {
    const { hazard, results } = message.getFlag(SYSTEM_ID, FLAG);
    const result = getResult(results, uuid);
    if (!result || result.pending || result.revealed) return;
    // A character deleted since it answered: the row closes and applies nothing.
    if (!(await fromUuid(uuid))) {
      // The actor is gone; its task card still names who rolled.
      const name = game.messages.get(result.messageId)?.speaker?.alias ?? "?";
      ui.notifications.warn(game.i18n.format("CYPHER.RollRequest.Deleted", { name }));
      return await patchCardResult(message, CARD, uuid, { revealed: true, deleted: true, name });
    }
    await patchCardResult(message, CARD, uuid, { revealed: true });

    const taskMessage = result.messageId ? game.messages.get(result.messageId) : null;
    const found = taskMessage ? messageTask(taskMessage) : null;
    if (found) await updateTaskRequest(taskMessage, { ...found.task.request, revealed: true });
    // Not defending has no task card and counts as a failure.
    const success = !!found?.outcome.success;
    if (!hazard) return await patchCardResult(message, CARD, uuid, { success });

    // Apply defense results off: the row offers what gets through as buttons.
    if (!automation("defenseResults")) {
      const apply = pendingApply(result.defense, hazard, { ...result, success });
      const now = defenseApplication({ ...apply, success });
      return await patchCardResult(message, CARD, uuid, {
        outcome: now.outcome,
        wound: now.wound,
        shield: false,
        success,
        hit: null,
        apply
      });
    }
    const actor = await fromUuid(uuid);
    const settled = await actor.settleDefense({
      defense: result.defense,
      wound: hazard.wound || null,
      poolDamage: attackPoolDamage(hazard),
      shieldId: result.shieldId,
      success
    });
    await patchCardResult(message, CARD, uuid, { ...settled, success });
    // Applied with no click: the card offers to undo it.
    if (hitLanded(settled.hit)) {
      await addUndo(message, {
        actor: uuid,
        kind: "hit",
        hit: settled.hit,
        stat: attackPoolDamage(hazard)?.stat,
        shield: !!settled.shield,
        line: { key: "CYPHER.Undo.Line.Hit", data: { name: actor.name } }
      });
    }
  } finally {
    revealing.delete(lock);
  }
}

/* -------------------------------------------- */
/*  Actions                                     */
/* -------------------------------------------- */

/**
 * Whether a user may answer for an actor: a character they own, one of those chosen if any were.
 * @param {ChatMessage} message
 * @param {User} user
 * @param {string} actorUuid
 * @returns {boolean}
 */
function canAnswer(message, user, actorUuid) {
  const card = message.getFlag(SYSTEM_ID, FLAG);
  if (!card || typeof actorUuid !== "string") return false;
  if (card.actors.length && !card.actors.includes(actorUuid)) return false;
  const actor = fromUuidSync(actorUuid);
  return actor?.type === "character" && owns(actor, user);
}

/** What a player's answer records on its row (see `rollAnswer`). */
const ANSWER_FIELDS = ["defense", "stat", "messageId", "shieldId", "outcome", "wound", "shield", "hit"];

/** @type {Record<string, import("./card-actions.mjs").CardAction>} */
const ACTIONS = {
  /** Claim a row before rolling, so nobody can answer for that character at the same time. */
  requestClaim: {
    activeGMOnly: true,
    allowed: (message, user, { actor }) => canAnswer(message, user, actor),
    local: message => message.isOwner,
    run: (message, { actor }, user) => writeCardResult(message, CARD, actor, { pending: true, user: user.id })
  },

  /** Settle a claimed row with the answer. */
  requestRecord: {
    activeGMOnly: true,
    allowed(message, user, data) {
      return (
        canAnswer(message, user, data.actor) &&
        (data.defense === undefined ||
          data.defense === null ||
          ["block", "dodge", "shield", "stat", "none"].includes(data.defense)) &&
        (data.outcome === undefined || ["avoided", "reduced", "taken"].includes(data.outcome)) &&
        (data.wound === undefined || data.wound === null || data.wound in CONFIG.CYPHER.wounds)
      );
    },
    local: message => message.isOwner,
    async run(message, { actor, apply, ...data }, user) {
      // Only an answer's own fields: `revealed` and `success` are for the GM's reveal to write.
      const answer = Object.fromEntries(
        ANSWER_FIELDS.filter(key => key in data).map(key => [key, data[key]])
      );
      // Apply defense results off: what the row's buttons apply, from the card's own hazard.
      const { hazard } = message.getFlag(SYSTEM_ID, FLAG);
      const pending = apply && hazard ? { apply: pendingApply(answer.defense, hazard, apply) } : {};
      await writeCardResult(message, CARD, actor, { ...answer, ...pending, user: user.id });
      // Apply defense results on: the hazard's hit landed with no click, so the card offers to undo it,
      // as a hidden answer does when it is revealed.
      if (hazard && !apply && hitLanded(answer.hit)) {
        await addUndo(message, {
          actor,
          kind: "hit",
          hit: answer.hit,
          stat: attackPoolDamage(hazard)?.stat,
          shield: !!answer.shield,
          line: { key: "CYPHER.Undo.Line.Hit", data: { name: fromUuidSync(actor)?.name ?? "?" } }
        });
      }
      return true;
    }
  },

  /** Free a claimed row whose roll was cancelled. */
  requestRelease: {
    activeGMOnly: true,
    allowed(message, user, { actor }) {
      const result = getResult(message.getFlag(SYSTEM_ID, FLAG)?.results, actor);
      return canAnswer(message, user, actor) && !!result?.pending && result.user === user.id;
    },
    local: message => message.isOwner,
    run: (message, { actor }) => removeCardResult(message, CARD, actor)
  },

  /** The GM clears a row so the character can answer again; a consequence applied isn't undone. */
  requestReset: {
    activeGMOnly: true,
    collect: button => ({ actor: button.dataset.actor }),
    allowed: (message, user, { actor }) =>
      user.isGM && !!getResult(message.getFlag(SYSTEM_ID, FLAG)?.results, actor),
    run: (message, { actor }) => removeCardResult(message, CARD, actor)
  },

  /** The GM reveals one character's result. */
  requestReveal: {
    activeGMOnly: true,
    collect: button => ({ actor: button.dataset.actor }),
    allowed: (message, user) => user.isGM && !!message.getFlag(SYSTEM_ID, FLAG),
    run: (message, { actor }) => reveal(message, actor)
  },

  /** The GM reveals every answered row; later answers keep their own Reveal. */
  requestRevealAll: {
    activeGMOnly: true,
    collect: () => ({}),
    allowed: (message, user) => user.isGM && !!message.getFlag(SYSTEM_ID, FLAG),
    run: message => reveal(message)
  }
};
