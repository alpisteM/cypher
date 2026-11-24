/**
 * Interactive chat cards: buttons on task cards and intrusion cards.
 *
 * Every button runs a card action. A user who may change everything the action touches runs it
 * directly; otherwise the active GM runs it through a query, after checking the requesting user is
 * allowed to. The rules themselves live in module/rules/ and the actor methods.
 */
import { animateRoll } from "./dice.mjs";
import TaskRoll from "./rolls/task-roll.mjs";
import {
  defenseApplication,
  defenseDone,
  autoDamage,
  manualDamageAmount,
  hitLanded,
  openDefenseChoices,
  pendingCost,
  promptUserId,
  refundAmount,
  rowSuccess,
  undoFields
} from "./rules/automation.mjs";
import { defenseOutcome, resolveTargets } from "./rules/combat.mjs";
import {
  addHits,
  attackWounds,
  canTakeAttack,
  defenseChoices,
  getResult,
  recordResult,
  resetResult,
  resultKey
} from "./rules/defense-card.mjs";
import { tierComplete } from "./rules/advancement.mjs";
import { rowExtras } from "./rules/creature-ability.mjs";
import { healChoice } from "./rules/recovery.mjs";
import { rerollOpen, runsOnThisClient } from "./rules/roll-request.mjs";
import { hitDamage } from "./rules/task.mjs";
import { targetableParts } from "./rules/vehicle.mjs";
import { rerollTask, spendXP } from "./rules/xp.mjs";
import { SYSTEM_ID, automation } from "./settings.mjs";
import { addUndo, updateUndoLine } from "./undo-card.mjs";
import { chooseDefense } from "./applications/defense-chooser.mjs";

const { renderTemplate } = foundry.applications.handlebars;

/** Name of the query the GM answers for card actions. */
const QUERY = `${SYSTEM_ID}.cardAction`;

/** Chat templates, including the partials the task cards share. */
export const CHAT_TEMPLATES = {
  routine: "systems/cypher/templates/chat/task-routine.hbs",
  gmIntrusion: "systems/cypher/templates/chat/gm-intrusion.hbs",
  playerIntrusion: "systems/cypher/templates/chat/player-intrusion.hbs",
  item: "systems/cypher/templates/chat/item-card.hbs",
  recovery: "systems/cypher/templates/chat/recovery.hbs",
  progress: "systems/cypher/templates/chat/progress.hbs",
  npcAttack: "systems/cypher/templates/chat/npc-attack.hbs",
  cost: "systems/cypher/templates/chat/cost-card.hbs",
  itemEffects: "systems/cypher/templates/chat/item-effects.hbs",
  partials: [
    "systems/cypher/templates/chat/task-summary.hbs",
    "systems/cypher/templates/chat/task-verdict.hbs",
    "systems/cypher/templates/chat/task-choices.hbs",
    "systems/cypher/templates/chat/task-outcome.hbs"
  ]
};

/**
 * Register the chat hooks, the GM query and the card partials. Called during init.
 */
export function registerChat() {
  CONFIG.queries[QUERY] = onQuery;
  Hooks.on("renderChatMessageHTML", onRenderMessage);
  Hooks.on("createChatMessage", onCreateAttack);
  foundry.applications.handlebars.loadTemplates(CHAT_TEMPLATES.partials);
}

/* -------------------------------------------- */
/*  Card data                                   */
/* -------------------------------------------- */

/** Outcome of a routine task: an automatic success with no die. */
const ROUTINE_OUTCOME = Object.freeze({
  success: true,
  margin: 0,
  intrusion: false,
  damage: 0,
  effect: null,
  free: false
});

/**
 * The task on a chat card, whether rolled or routine.
 * @param {ChatMessage} message
 * @returns {{task: object, outcome: object, die: number|null, roll: TaskRoll|null}|null}
 */
export function messageTask(message) {
  const roll = message.rolls.find(r => r instanceof TaskRoll);
  if (roll?.task) return { task: roll.task, outcome: roll.outcome, die: roll.die, roll };
  const task = message.getFlag(SYSTEM_ID, "task");
  return task ? { task, outcome: ROUTINE_OUTCOME, die: null, roll: null } : null;
}

/**
 * Content of a routine task card.
 * @param {object} task
 * @returns {Promise<string>}
 */
export function renderRoutineCard(task) {
  return renderTemplate(CHAT_TEMPLATES.routine, {
    flavor: task.label,
    ...TaskRoll.cardContext(task, ROUTINE_OUTCOME, null)
  });
}

/**
 * Content of an intrusion card from its flags.
 * @param {object} intrusion  The `intrusion` flag.
 * @returns {Promise<string>}
 */
export function renderIntrusionCard(intrusion) {
  return renderTemplate(CHAT_TEMPLATES[intrusion.kind], intrusion);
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

/**
 * What a damage target is, for Damage on hit.
 * @param {Actor|null} actor
 * @returns {"character"|"npc"|"vehicle"|null}
 */
export function targetType(actor) {
  if (!actor) return null;
  return ["character", "npc", "vehicle"].includes(actor.type) ? actor.type : null;
}

/**
 * A task card's stored targets with their type.
 * @param {object} task
 * @returns {{uuid: string, type: string|null}[]}
 */
export function typedTargets(task) {
  return (task.targets ?? []).map(uuid => ({ uuid, type: targetType(fromUuidSync(uuid)?.actor ?? null) }));
}

/**
 * Damage on hit (Automated): apply a character's attack damage to its targeted NPCs and objects once the
 * card has a known success, with an Undo line per target. Called on the one client that wrote the card
 * (the attacker at the roll, the GM at a verdict, whoever rerolled); the card's `damageApplied` keeps it
 * to once. The Apply damage button stays for everything this leaves out.
 * @param {ChatMessage} message
 * @returns {Promise<void>}
 */
export async function autoApplyDamage(message) {
  // The same moments decide a template for another creature (Effects on targets, effect-cards.mjs).
  Hooks.callAll(`${SYSTEM_ID}.taskKnown`, message);
  const found = messageTask(message);
  if (!found?.task.autoDamage) return;
  const { task, outcome, die } = found;
  const damage = hitDamage({ damage: task.damage, success: outcome.success, die });
  if (damage === null) return;
  const uuids = autoDamage({
    enabled: true,
    success: outcome.success,
    choice: !!outcome.effect,
    applied: !!task.damageApplied,
    targets: typedTargets(task)
  });
  if (!uuids.length) return;
  try {
    const results = await runAction("applyDamage", message, {
      targets: uuids,
      stats: {},
      parts: {},
      effect: false,
      auto: true
    });
    ACTIONS.applyDamage.notify(results);
  } catch (error) {
    // No GM to write to the NPCs: the Apply damage button stays.
    ui.notifications.warn(error.message, { localize: true });
  }
}

/**
 * The open Undo entry of an automatic damage write to one target on a card, if any.
 * @param {ChatMessage} message
 * @param {string} actorUuid
 * @returns {object|null}
 */
function openDamageUndo(message, actorUuid) {
  const entries = message.getFlag(SYSTEM_ID, "undo") ?? [];
  return entries.find(entry => entry.actor === actorUuid && entry.kind === "fields" && !entry.undone) ?? null;
}

/** The choices of a pending defense's buttons. */
export const DEFENSE_CHOICES = ["wound", "shield", "pool"];

/**
 * The apply buttons a pending defense shows now (see `openDefenseChoices`).
 * @param {object|null} pending   `{defense, wound, poolDamage, shieldId, done: {wound, pool}}`.
 * @param {boolean|null} success  The defense roll's current success; null while awaiting a verdict.
 * @param {Actor|null} actor      The defender.
 * @returns {{choice: string, icon: string, label: string}[]}
 */
export function defenseButtons(pending, success, actor) {
  if (!pending || success === null || success === undefined || !actor) return [];
  const result = defenseApplication({
    ...pending,
    success,
    shieldUsable: actor.shieldUsable?.(pending.shieldId)
  });
  const labels = {
    wound: () => game.i18n.format("CYPHER.Card.Apply.TakeWound", { wound: woundsLabel(result.wounds) }),
    shield: () =>
      game.i18n.format("CYPHER.Card.Apply.ShieldTakes", {
        shield: actor.items.get(pending.shieldId)?.name ?? ""
      }),
    pool: () =>
      game.i18n.format("CYPHER.Card.Apply.TakePool", {
        amount: result.poolDamage.amount,
        pool: game.i18n.localize(CONFIG.CYPHER.stats[result.poolDamage.stat] ?? "")
      })
  };
  return openDefenseChoices(result, pending.done).map(choice => ({
    choice,
    icon: DEFENSE_CHOICE_ICONS[choice],
    label: labels[choice]()
  }));
}

/** Icons of a pending defense's apply buttons. */
const DEFENSE_CHOICE_ICONS = {
  wound: "fa-solid fa-heart-crack",
  shield: "fa-solid fa-shield-halved",
  pool: "fa-solid fa-droplet"
};

/**
 * The current success of a defense left pending on a result card: the defense roll's card decides, so
 * a reroll there counts. Not defending (no card) is a failure; null while the card awaits a verdict.
 * @param {{messageId?: string|null, success?: boolean}} apply
 * @returns {boolean|null}
 */
export function applySuccess(apply) {
  const message = apply.messageId ? game.messages.get(apply.messageId) : null;
  const found = message ? messageTask(message) : null;
  return rowSuccess({ found: !!found, success: found?.outcome?.success, stored: apply.success });
}

/**
 * A result row as it stands now: a defense left pending shows the wound its roll lets through now.
 * @param {import("./rules/defense-card.mjs").DefenseResult|null} result
 * @returns {object|null}
 */
export function currentResult(result) {
  if (!result?.apply || result.shield) return result;
  const success = applySuccess(result.apply);
  // Awaiting the GM's verdict: nothing to show (or take) yet.
  if (success === null) return { ...result, outcome: null, awaiting: true };
  const now = defenseApplication({ ...result.apply, success });
  return { ...result, outcome: now.outcome, wound: now.wound, wounds: now.wounds };
}

/**
 * The apply buttons of a result row (Apply defense results off), until someone takes the attack.
 * @param {object|null} result
 * @returns {{choice: string, icon: string, label: string}[]}
 */
export function resultApplyButtons(result) {
  if (!result?.apply || result.pending || result.takenBy) return [];
  return defenseButtons(result.apply, applySuccess(result.apply), fromUuidSync(result.actor));
}

/**
 * A row's text, marked while part of it is still to apply.
 * @param {string} text
 * @param {object[]} buttons  From `resultApplyButtons`.
 * @param {object|null} [apply]  The row's pending defense, to say what was taken by hand.
 * @returns {string}
 */
export function pendingResultText(text, buttons, apply = null) {
  if (buttons.length) return game.i18n.format("CYPHER.Card.Apply.NotApplied", { text });
  const taken = poolTakenText(apply);
  return taken ? `${text} · ${taken}` : text;
}

/**
 * What a defense left pending says once its Pool damage was taken by hand ("" otherwise).
 * @param {{done?: {poolTaken?: boolean}, poolDamage?: {amount: number, stat: string}}|null} apply
 * @returns {string}
 */
export function poolTakenText(apply) {
  const damage = apply?.poolDamage;
  if (!apply?.done?.poolTaken || !(damage?.amount > 0)) return "";
  return game.i18n.format("CYPHER.Card.Apply.PoolTaken", {
    amount: damage.amount,
    pool: game.i18n.localize(CONFIG.CYPHER.stats[damage.stat] ?? "")
  });
}

/**
 * The fields of a pending defense on a result card, built on the GM's side from the card's attack: only
 * the shield, the defense roll's card and its success come from the defender.
 * @param {string} defense
 * @param {object} attack
 * @param {{shieldId?: string|null, messageId?: string|null, success?: boolean}} [from]
 * @returns {object}
 */
export function pendingApply(defense, attack, { shieldId = null, messageId = null, success = false } = {}) {
  return {
    defense,
    wound: attack.wound || null,
    count: attack.count ?? 1,
    onDodge: attack.onDodge || null,
    ignoreArmor: !!attack.ignoreArmor,
    poolDamage: attackPoolDamage(attack) ?? null,
    shieldId: typeof shieldId === "string" ? shieldId : null,
    messageId: typeof messageId === "string" ? messageId : null,
    success: !!success,
    done: { wound: false, pool: false }
  };
}

/** Icons of the defense buttons on an NPC attack card. */
export const DEFENSE_ICONS = {
  block: "fa-solid fa-hand",
  dodge: "fa-solid fa-person-running",
  shield: "fa-solid fa-shield-halved",
  stat: "fa-solid fa-shield",
  none: "fa-solid fa-heart-crack"
};

/**
 * A character's first equipped, unbroken shield.
 * @param {Actor|null} actor
 * @returns {Item|null}
 */
export function usableShield(actor) {
  return (
    actor?.items.find(
      item => item.type === "equipment" && item.system.shield && item.system.equipped && !item.system.broken
    ) ?? null
  );
}

/**
 * Localized label of a wound severity, in lower case for running text.
 * @param {string} severity
 * @returns {string}
 */
export function woundLabel(severity) {
  const label = CONFIG.CYPHER.wounds[severity]?.label;
  return label ? game.i18n.localize(label).toLocaleLowerCase() : "";
}

/**
 * Localized wounds taken, for running text: "a moderate wound", "2 major wounds", or a list.
 * @param {string[]} [wounds]
 * @returns {string}
 */
export function woundsLabel(wounds = []) {
  if (!wounds?.length) return "";
  if (wounds.length === 1)
    return game.i18n.format("CYPHER.NPCAttack.WoundOne", { wound: woundLabel(wounds[0]) });
  if (wounds.every(wound => wound === wounds[0])) {
    return game.i18n.format("CYPHER.NPCAttack.WoundMany", {
      count: wounds.length,
      wound: woundLabel(wounds[0])
    });
  }
  return wounds
    .map(wound => game.i18n.format("CYPHER.NPCAttack.WoundOne", { wound: woundLabel(wound) }))
    .join(", ");
}

/**
 * Localized name of a defense on an attack card.
 * @param {string} defense
 * @param {object} attack
 * @returns {string}
 */
export function defenseLabel(defense, attack) {
  if (defense === "stat") {
    const stat = game.i18n.localize(CONFIG.CYPHER.stats[attack.stat] ?? "");
    return game.i18n.format("CYPHER.NPCAttack.DefendStat", { stat });
  }
  if (defense in CONFIG.CYPHER.defenses) return game.i18n.localize(CONFIG.CYPHER.defenses[defense].label);
  return game.i18n.localize(`CYPHER.NPCAttack.Defense.${defense}`);
}

/**
 * One line of the results list: what happened to a defender.
 * @param {import("./rules/defense-card.mjs").DefenseResult & {name: string}} result
 * @param {object} attack
 * @returns {string}
 */
export function resultText(result, attack) {
  if (result.pending || result.awaiting) {
    return game.i18n.format("CYPHER.NPCAttack.Result.Pending", { name: result.name });
  }
  if (result.takenBy) {
    return game.i18n.format("CYPHER.NPCAttack.Result.TakenBy", { name: result.name, taker: result.takenBy });
  }
  if (result.undone) return game.i18n.format("CYPHER.NPCAttack.Result.Undone", { name: result.name });
  const pool = attack.poolDamage ?? {};
  const data = {
    name: result.name,
    defense: defenseLabel(result.defense, attack),
    // Older results stored a single wound.
    wound: woundsLabel(result.wounds ?? (result.wound ? [result.wound] : [])),
    amount: pool.amount ?? 0,
    stat: game.i18n.localize(CONFIG.CYPHER.stats[pool.stat] ?? "")
  };
  if (result.shield) return game.i18n.format("CYPHER.NPCAttack.Result.Shield", data);
  // A dodge that still let the attack's dodge wound through (INT-24).
  if (result.defense === "dodge" && result.outcome === "avoided" && result.wounds?.length) {
    return game.i18n.format("CYPHER.NPCAttack.Result.DodgedWound", data);
  }
  // An attack with no wound only deals Pool damage: say how much was taken.
  const poolOnly = !attack.wound && result.outcome !== "avoided";
  if (result.defense === "none") {
    return game.i18n.format(`CYPHER.NPCAttack.Result.${poolOnly ? "PoolNone" : "None"}`, data);
  }
  if (poolOnly) return game.i18n.format("CYPHER.NPCAttack.Result.PoolTaken", data);
  // A block that left no wound: the GM may still apply the attack's other effects.
  const blocked =
    result.outcome === "avoided" && ["block", "shield"].includes(result.defense) && attack.wound;
  if (blocked) return game.i18n.format("CYPHER.NPCAttack.Result.Blocked", data);
  const key = { avoided: "Avoided", reduced: "Reduced", taken: "Taken" }[result.outcome] ?? "Taken";
  return game.i18n.format(`CYPHER.NPCAttack.Result.${key}`, data);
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
  const details = [
    attack.name || game.i18n.localize("CYPHER.Sheet.UnnamedAttack"),
    attack.wound
      ? attack.count > 1
        ? game.i18n.format("CYPHER.NPCAttack.WoundCount", {
            count: attack.count,
            wound: woundLabel(attack.wound)
          })
        : game.i18n.format("CYPHER.NPCAttack.Wound", { wound: woundLabel(attack.wound) })
      : game.i18n.localize("CYPHER.NPCAttack.NoWound"),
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
    details,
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
 * The actor a card is about.
 * @param {ChatMessage} message
 * @returns {Actor|null}
 */
export function cardActor(message) {
  const uuid =
    messageTask(message)?.task.actor ??
    message.getFlag(SYSTEM_ID, "intrusion")?.actor ??
    message.getFlag(SYSTEM_ID, "cost")?.actor;
  return (uuid && fromUuidSync(uuid)) || message.speakerActor || null;
}

/* -------------------------------------------- */
/*  Rendering                                   */
/* -------------------------------------------- */

/**
 * Hide buttons the user can't use and wire up the rest.
 * - `data-visible="gm"`: only the GM.
 * - `data-visible="owner"`: owners of the card's actor and the GM.
 * - `data-visible="player"`: anyone (the action checks what they can do).
 * - `data-visible="defender"`: owners of the actor in `data-actor` and the GM.
 * @param {ChatMessage} message
 * @param {HTMLElement} html
 */
function onRenderMessage(message, html) {
  // A concealed roll request: each viewer keeps only their side of the card.
  const otherSide = game.user.isGM ? "[data-player-only]" : "[data-gm-only]";
  for (const element of html.querySelectorAll(otherSide)) element.remove();
  const card = message.getFlag(SYSTEM_ID, "npcAttack");
  if (card) wireDefenseButtons(message, html, card);
  // Who has no character to step in, or is the one hit, has no Take the attack. The GM's selection can
  // change without a render, so the GM keeps the button and the click checks it.
  if (!game.user.isGM) {
    const taker = attackDefender({});
    for (const button of html.querySelectorAll('[data-card-action="takeAttack"]')) {
      if (!taker || taker.uuid === button.dataset.actor) button.remove();
    }
  }
  // A used cypher's Remove button goes once it is removed (the card's content keeps the button).
  if (message.getFlag(SYSTEM_ID, "used")?.removed) {
    for (const button of html.querySelectorAll('[data-card-action="removeCypher"]')) {
      const line = document.createElement("p");
      line.className = "hint";
      line.textContent = game.i18n.format("CYPHER.Card.Removed", { actor: message.alias });
      button.replaceWith(line);
    }
  }
  // The progress card's Advance button goes once the tier was advanced some other way (the sheet).
  const advanceButtons = html.querySelectorAll('[data-card-action="advanceTier"]');
  if (advanceButtons.length) {
    const progressActor = cardActor(message);
    if (progressActor?.system.advancements && !tierComplete(progressActor.system.advancements)) {
      for (const button of advanceButtons) button.remove();
    }
  }
  const buttons = html.querySelectorAll("[data-card-action]");
  const actor = buttons.length ? cardActor(message) : null;
  for (const button of buttons) {
    const visible = button.dataset.visible;
    const allowed =
      game.user.isGM ||
      visible === "player" ||
      (visible === "owner" && actor?.isOwner) ||
      (visible === "defender" && fromUuidSync(button.dataset.actor)?.isOwner) ||
      false;
    if (!allowed) {
      button.remove();
      continue;
    }
    button.addEventListener("click", event => onClickButton(event, message));
  }
  for (const group of html.querySelectorAll(".cypher-card-buttons")) {
    if (!group.childElementCount) group.remove();
  }
}

/**
 * Show the defense buttons of an NPC attack card only to who can defend: the target's owners (and
 * the GM), or on an untargeted card anyone with a character. Disabled once that actor has a result.
 * @param {ChatMessage} message
 * @param {HTMLElement} html
 * @param {object} card  The `npcAttack` flag.
 */
function wireDefenseButtons(message, html, card) {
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
 * The Pool damage an attack deals, if any.
 * @param {object} attack
 * @returns {{stat: string, amount: number}|undefined}
 */
export function attackPoolDamage(attack) {
  return attack.poolDamage?.stat && attack.poolDamage.amount > 0
    ? { stat: attack.poolDamage.stat, amount: attack.poolDamage.amount }
    : undefined;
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
 * @param {PointerEvent} event
 * @param {ChatMessage} message
 */
async function onClickButton(event, message) {
  event.preventDefault();
  const button = event.currentTarget;
  const name = button.dataset.cardAction;
  const action = ACTIONS[name];
  button.disabled = true;
  let done = false;
  try {
    const data = action.collect ? await action.collect(button, message) : { ...button.dataset };
    if (!data) return;
    const result = await runAction(name, message, data);
    action.notify?.(result);
    done = !!action.once;
  } catch (error) {
    ui.notifications.error(error.message, { localize: true });
  } finally {
    // A one-shot action stays disabled after it succeeded; a re-render of the card restores it.
    button.disabled = done;
  }
}

/**
 * Run a card action here if this user can, otherwise ask the active GM.
 * @param {string} name
 * @param {ChatMessage} message
 * @param {object} data
 * @returns {Promise<*>}
 */
export async function runAction(name, message, data) {
  const action = ACTIONS[name];
  const user = game.user;
  const gm = game.users.activeGM;
  const here = runsOnThisClient({
    activeGMOnly: action.activeGMOnly,
    isActiveGM: gm?.id === user.id,
    local: user.isGM || !!action.local?.(message, user, data)
  });
  if (here) return perform(name, message, data, user);
  if (!gm) throw new Error("CYPHER.Warning.needsGM");
  return gm.query(QUERY, { action: name, messageId: message.id, data });
}

/**
 * Check and perform a card action.
 * @param {string} name
 * @param {ChatMessage} message
 * @param {object} data
 * @param {User} user        The user who clicked.
 * @returns {Promise<*>}
 */
function perform(name, message, data, user) {
  const action = ACTIONS[name];
  if (!action.allowed(message, user, data)) throw new Error("CYPHER.Warning.notAllowed");
  return action.run(message, data, user);
}

/**
 * The GM's side of a card action requested by another user.
 * @param {{action: string, messageId: string, data: object}} query
 * @param {{user: User}} options
 * @returns {Promise<*>}
 */
async function onQuery({ action, messageId, data }, { user }) {
  const message = game.messages.get(messageId);
  if (!message || !(action in ACTIONS)) throw new Error("CYPHER.Warning.notAllowed");
  return perform(action, message, data, user);
}

/**
 * @param {Document} document
 * @param {User} user
 * @returns {boolean}
 */
export function owns(document, user) {
  return !!document?.testUserPermission(user, "OWNER");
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

/**
 * How the card writers reach a card with one result per character.
 * @typedef {object} ResultCard
 * @property {string} flag                                The message flag holding the card.
 * @property {(card: object) => Promise<string>} render   Renders the card's content from the flag.
 * @property {string} takenKey                            The warning when the character has a result.
 */

/** @type {ResultCard} */
const ATTACK_CARD = {
  flag: "npcAttack",
  render: renderAttackCard,
  takenKey: "CYPHER.Warning.alreadyDefended"
};

/** Other cards with one result per character that can hold a pending defense (`apply`). */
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
  return [ATTACK_CARD, ...RESULT_CARDS].find(card => message.getFlag(SYSTEM_ID, card.flag)) ?? null;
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
    if (target === ATTACK_CARD) Hooks.callAll(`${SYSTEM_ID}.attackRow`, message, actor);
    return true;
  });
}

/** Results being written on this client (the GM's, for queries), keyed by message and actor. */
const writing = new Set();

/** The last write to each card on this client. */
const cardWrites = new Map();

/**
 * Run a card write after the ones before it. Each write renders the whole card from the flags, so two
 * players answering at once would otherwise overwrite each other's row in the content.
 * @param {ChatMessage} message
 * @param {() => Promise<*>} write
 * @returns {Promise<*>}
 */
export function queueCardWrite(message, write) {
  const run = () => write();
  const next = (cardWrites.get(message.id) ?? Promise.resolve()).then(run, run);
  cardWrites.set(message.id, next);
  const forget = () => {
    if (cardWrites.get(message.id) === next) cardWrites.delete(message.id);
  };
  next.then(forget, forget);
  return next;
}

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

/**
 * Ask which Pool takes damage for a character target (Might by default).
 * @param {Actor} actor
 * @returns {Promise<string|null>}  The stat, or null when cancelled.
 */
async function askPool(actor) {
  const options = Object.entries(CONFIG.CYPHER.stats)
    .map(
      ([stat, label]) =>
        `<option value="${stat}"${stat === "might" ? " selected" : ""}>${game.i18n.localize(label)}</option>`
    )
    .join("");
  const result = await foundry.applications.api.DialogV2.input({
    window: {
      title: game.i18n.format("CYPHER.Card.DamagePool", { name: actor.name }),
      icon: "fa-solid fa-burst"
    },
    classes: ["cypher", "themed", "theme-dark"],
    content: `<div class="form-group"><label>${game.i18n.localize("CYPHER.Card.DamagePoolLabel")}</label><div class="form-fields"><select name="stat">${options}</select></div></div>`,
    ok: { label: "CYPHER.Card.ApplyDamageShort", icon: "fa-solid fa-burst" },
    rejectClose: false
  });
  return result?.stat ?? null;
}

/**
 * Ask which part of a vehicle takes damage. Only the parts an attack can hit are offered (the shields
 * while one stands); the first body is checked. With a single choice no dialog opens.
 * @param {Actor} actor  The vehicle.
 * @returns {Promise<string|null>}  The part id, or null when cancelled or nothing can be hit.
 */
async function askPart(actor) {
  const parts = targetableParts(actor.system.parts);
  if (!parts.length) {
    ui.notifications.warn(game.i18n.format("CYPHER.Warning.vehicleNoPart", { name: actor.name }));
    return null;
  }
  if (parts.length === 1) return parts[0].id;
  const checked = (parts.find(part => part.kind === "body") ?? parts[0]).id;
  const escape = foundry.utils.escapeHTML;
  const options = parts
    .map(part => {
      const kind = game.i18n.localize(CONFIG.CYPHER.vehicleParts[part.kind]);
      const name = part.name || kind;
      return `<label class="checkbox"><input type="radio" name="part" value="${part.id}"${part.id === checked ? " checked" : ""} /> ${escape(name)} <small>(${escape(kind)}, ${part.current}/${part.originalLevel})</small></label>`;
    })
    .join("");
  const result = await foundry.applications.api.DialogV2.input({
    window: {
      title: game.i18n.format("CYPHER.Card.DamagePart", { name: actor.name }),
      icon: "fa-solid fa-car-burst"
    },
    classes: ["cypher", "themed", "theme-dark"],
    content: `<fieldset class="cypher-part-choice"><legend>${game.i18n.localize("CYPHER.Card.DamagePartLabel")}</legend>${options}</fieldset>`,
    ok: { label: "CYPHER.Card.ApplyDamageShort", icon: "fa-solid fa-burst" },
    rejectClose: false
  });
  return result?.part ?? null;
}

/* -------------------------------------------- */
/*  Actions                                     */
/* -------------------------------------------- */

/**
 * @typedef {object} CardAction
 * @property {(button: HTMLElement, message: ChatMessage) => object|null|Promise<object|null>} [collect]  Data from the clicking client.
 * @property {(message: ChatMessage, user: User, data: object) => boolean} allowed   Whether the user may do it.
 * @property {(message: ChatMessage, user: User, data: object) => boolean} [local]   Whether they can do it alone.
 * @property {(message: ChatMessage, data: object, user: User) => Promise<*>} run
 * @property {(result: *) => void} [notify]
 * @property {boolean} [once]   The button stays disabled after a successful run.
 * @property {boolean} [activeGMOnly]  Runs only on the active GM's client, even for another GM.
 */

/** What the GM can rule on a task with no announced difficulty; null clears the ruling. */
const VERDICTS = ["success", "failure", null];

/** @type {Record<string, CardAction>} */
const ACTIONS = {
  /**
   * Apply a successful attack's damage to the targets stored on the card (or the selected tokens
   * when none were stored). Characters take it from a Pool chosen by the clicking user.
   */
  applyDamage: {
    once: true,
    async collect(button, message) {
      const found = messageTask(message);
      const task = found?.task;
      const selected = [...game.user.targets].map(token => token.document.uuid);
      // Targets Damage on hit already hit only take what the damage grew by since, if anything.
      const effect = button.dataset.effect === "true";
      const amount = found
        ? hitDamage({
            damage: task.damage,
            success: found.outcome.success,
            die: found.die,
            useEffect: effect
          })
        : null;
      const targets = resolveTargets(task?.targets, selected).filter(
        uuid =>
          manualDamageAmount({
            amount: amount ?? 0,
            uuid,
            appliedTo: task?.damageAppliedTo ?? [],
            appliedAmount: task?.damageAppliedAmount ?? null
          }) > 0
      );
      if (!targets.length) {
        ui.notifications.warn("CYPHER.Warning.noTargets", { localize: true });
        return null;
      }
      // Choose the Pool for each character here: the run may happen on the GM's client.
      const stats = {};
      // And the part of each vehicle; a vehicle with nothing left to hit is dropped with a warning.
      const parts = {};
      for (const uuid of [...targets]) {
        const actor = fromUuidSync(uuid)?.actor;
        if (actor?.type === "vehicle") {
          if (!targetableParts(actor.system.parts).length) {
            ui.notifications.warn(game.i18n.format("CYPHER.Warning.vehicleNoPart", { name: actor.name }));
            targets.splice(targets.indexOf(uuid), 1);
            continue;
          }
          const partId = await askPart(actor);
          if (!partId) return null;
          parts[uuid] = partId;
          continue;
        }
        if (actor?.type !== "character") continue;
        const stat = await askPool(actor);
        if (!stat) return null;
        stats[uuid] = stat;
      }
      if (!targets.length) return null;
      return { targets, stats, parts, effect };
    },
    allowed: (message, user) => user.isGM || message.author?.id === user.id,
    local: (_message, user, { targets }) => targets.every(uuid => owns(fromUuidSync(uuid)?.actor, user)),
    async run(message, { targets, stats = {}, parts = {}, effect, auto = false }) {
      const { task, outcome, die } = messageTask(message);
      const amount = hitDamage({ damage: task.damage, success: outcome.success, die, useEffect: effect });
      if (amount === null) return [];
      // Damage on hit: marked first, through the card's write queue, so a second trigger (a verdict
      // clicked again) finds it applied and no other queued patch of the task drops the mark.
      if (auto) {
        const marked = await queueCardWrite(message, async () => {
          if (messageTask(message).task.damageApplied) return false;
          await patchTask(message, {
            damageApplied: true,
            damageAppliedTo: targets,
            damageAppliedAmount: amount
          });
          return true;
        });
        if (!marked) return [];
      }
      const results = [];
      const undo = [];
      const raised = [];
      const written = [];
      try {
        for (const uuid of targets) {
          const actor = (await fromUuid(uuid))?.actor;
          if (!actor) {
            results.push({ name: "?", missing: true });
            continue;
          }
          const type = targetType(actor);
          // Only NPCs are applied to on their own (see `autoDamage`).
          if (auto && type !== "npc") continue;
          // A target Damage on hit already hit is owed only what the damage grew by since.
          let dealt = auto
            ? amount
            : manualDamageAmount({
                amount,
                uuid,
                appliedTo: task.damageAppliedTo ?? [],
                appliedAmount: task.damageAppliedAmount ?? null
              });
          if (!(dealt > 0)) continue;
          // It goes back to before that hit and takes the whole damage once, so its Armor counts once;
          // its Undo line then covers the whole hit.
          const entry = auto ? null : openDamageUndo(message, actor.uuid);
          if (entry) {
            await actor.update(entry.fields);
            dealt = amount;
          }
          const fields = auto ? undoFields(type, actor.system) : null;
          const result =
            actor.type === "character"
              ? await actor.applyDamage(dealt, { stat: stats[uuid] ?? "might" })
              : await actor.applyDamage(dealt, { ignoreArmor: !!task.ignoreArmor, partId: parts[uuid] });
          if (!result) continue;
          written.push(uuid);
          if (entry) {
            raised.push({
              id: entry.id,
              data: { ...entry.line.data, amount, after: actor.system.health.value }
            });
          }
          if (auto) {
            undo.push({
              actor: actor.uuid,
              // The card's target (a token for an unlinked NPC), so Undo frees it for Apply damage.
              target: uuid,
              kind: "fields",
              fields,
              line: {
                key: "CYPHER.Undo.Line.Damage",
                data: {
                  amount,
                  name: actor.name,
                  before: fields["system.health.value"],
                  after: actor.system.health.value
                }
              }
            });
          }
          results.push({
            name: actor.name,
            character: actor.type === "character",
            vehicle: actor.type === "vehicle",
            stat: stats[uuid],
            ...result
          });
        }
      } finally {
        for (const entry of undo) await addUndo(message, entry);
        for (const { id, data } of raised) await updateUndoLine(message, id, data);
        // The raised damage is applied now: the card stops offering the difference.
        if (raised.length)
          await queueCardWrite(message, () => patchTask(message, { damageAppliedAmount: amount }));
        // A write that failed or reached fewer targets: the mark keeps only those it reached, so the
        // button stays for the rest (and for all of them when it reached none).
        if (auto && written.length < targets.length) {
          await queueCardWrite(message, () =>
            patchTask(message, { damageApplied: written.length > 0, damageAppliedTo: written })
          );
        }
      }
      return results;
    },
    notify(results) {
      for (const result of results) {
        if (result.missing) {
          ui.notifications.warn(game.i18n.format("CYPHER.Warning.targetMissing", { name: result.name }));
        } else if (result.vehicle) {
          const key = result.destroyed
            ? "CYPHER.Notify.DamageVehicleDestroyed"
            : result.broken
              ? "CYPHER.Notify.DamageVehicleBroken"
              : "CYPHER.Notify.DamageVehiclePart";
          ui.notifications.info(game.i18n.format(key, result));
        } else if (result.character) {
          const stat = game.i18n.localize(CONFIG.CYPHER.stats[result.stat]);
          const key = result.wound ? "CYPHER.Notify.DamagePoolWound" : "CYPHER.Notify.DamagePool";
          const wound = result.wound ? game.i18n.localize(CONFIG.CYPHER.wounds[result.wound].label) : "";
          ui.notifications.info(game.i18n.format(key, { name: result.name, stat, wound }));
        } else {
          // A player sees the damage, never the NPC's health left.
          const taken = game.user.isGM ? "CYPHER.Notify.DamageTaken" : "CYPHER.Notify.DamageTakenHidden";
          const key = result.defeated ? "CYPHER.Notify.DamageDefeated" : taken;
          ui.notifications.info(game.i18n.format(key, result));
        }
      }
    }
  },

  /**
   * Reroll the d20 for 1 XP, keeping the best roll. Anyone may pay for anyone's reroll:
   * the clicking user's own character pays, or the card's actor if they own it.
   */
  reroll: {
    collect: (_button, message) => rerollPayer(message),
    allowed(message, user, { payer }) {
      const task = messageTask(message);
      return !!task?.roll && rerollOpen(task.task.request) && owns(fromUuidSync(payer), user);
    },
    local: (message, user) => message.isOwner && owns(cardActor(message), user),
    async run(message, { payer: payerUuid }) {
      const payer = await fromUuid(payerUuid);
      const spent = spendXP(payer.system.xp, CONFIG.CYPHER.xp.reroll);
      if (!spent.ok) throw new Error(`CYPHER.Warning.${spent.reason}`);
      await payer.update({ "system.xp": spent.xp });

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
      // A reroll that turns a miss into a hit applies the damage, once per card.
      await autoApplyDamage(message);
      return { die: reroll.total, kept: best.die };
    },
    notify({ die, kept }) {
      ui.notifications.info(game.i18n.format("CYPHER.Notify.Rerolled", { die, kept }));
    }
  },

  /**
   * Advance a tier from the progress card of its fourth advancement (Advance tier off). Refused once
   * the character is past that tier, by this button or the sheet's.
   */
  advanceTier: {
    once: true,
    // On the active GM only: every click on any client goes through one queue, so it writes once.
    activeGMOnly: true,
    collect: () => ({}),
    allowed(message, user) {
      const advance = message.getFlag(SYSTEM_ID, "advanceTier");
      return !!advance && !advance.done && (user.isGM || owns(cardActor(message), user));
    },
    local: (message, user) => message.isOwner && owns(cardActor(message), user),
    run: message =>
      queueCardWrite(message, async () => {
        const advance = message.getFlag(SYSTEM_ID, "advanceTier");
        const actor = cardActor(message);
        if (!advance || advance.done || actor?.system.tier + 1 !== advance.tier) {
          throw new Error("CYPHER.Warning.tierNotComplete");
        }
        const advanced = await actor.advanceTier();
        if (!advanced) return;
        const done = { ...advance, done: true };
        await message.update({
          content: await renderTemplate(CHAT_TEMPLATES.progress, { ...advance.card, advanceTo: null }),
          [`flags.${SYSTEM_ID}.advanceTier`]: done
        });
      })
  },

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
        if (patient?.system.wounds?.[pending.severity]?.value) await patient.healWound(pending.severity);
        else ui.notifications.warn(game.i18n.localize("CYPHER.Warning.noWound"));
        await patchTask(message, {
          treatPending: null,
          treated: { patientName: pending.patientName, severity: pending.severity }
        });
      })
  },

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
  },

  /**
   * The GM rules on a task with no announced difficulty, or clears the ruling to change it. Damage
   * already applied stays: it is fixed on the sheet.
   */
  taskVerdict: {
    collect: button => ({ verdict: button.dataset.verdict ?? null }),
    allowed(message, user, { verdict }) {
      const task = messageTask(message);
      return user.isGM && !!task?.roll && task.task.target === null && VERDICTS.includes(verdict);
    },
    async run(message, { verdict }) {
      const { roll, task } = messageTask(message);
      const data = roll.toJSON();
      data.options.task = { ...task, verdict };
      await message.update({ rolls: [TaskRoll.fromData(data)] });
      // Damage on hit waits for this verdict when the difficulty wasn't announced.
      if (verdict === "success") await autoApplyDamage(message);
    }
  },

  /** The GM intrudes on a task (2 XP), marking the card. */
  gmIntrusion: {
    collect: () => ({}),
    allowed: (_message, user) => user.isGM,
    async run(message) {
      const actor = cardActor(message);
      if (actor?.type !== "character") throw new Error("CYPHER.Warning.characterOnly");
      await markIntruded(message);
      return actor.gmIntrusion();
    }
  },

  /** The player passes 1 XP from a GM intrusion to another player's character. */
  shareXP: {
    collect: button => ({ recipient: button.dataset.recipient }),
    allowed(message, user, { recipient }) {
      const intrusion = message.getFlag(SYSTEM_ID, "intrusion");
      return (
        intrusion?.kind === "gmIntrusion" &&
        intrusion.share === "pending" &&
        intrusion.recipients.some(r => r.uuid === recipient) &&
        (user.isGM || owns(cardActor(message), user))
      );
    },
    async run(message, { recipient: recipientUuid }) {
      const intrusion = message.getFlag(SYSTEM_ID, "intrusion");
      const actor = cardActor(message);
      const recipient = await fromUuid(recipientUuid);
      const share = CONFIG.CYPHER.xp.intrusionShare;
      await actor.update({ "system.xp": Math.max(actor.system.xp - share, 0) });
      await recipient.update({ "system.xp": recipient.system.xp + share });
      await updateIntrusion(message, { ...intrusion, share: "done", recipientName: recipient.name });
    }
  },

  /** The player reacts to a GM intrusion with a player intrusion, proposed from this client. */
  reactIntrusion: {
    allowed(message, user) {
      const intrusion = message.getFlag(SYSTEM_ID, "intrusion");
      return intrusion?.kind === "gmIntrusion" && (user.isGM || owns(cardActor(message), user));
    },
    local: (message, user) => owns(cardActor(message), user),
    run: message => cardActor(message).playerIntrusion()
  },

  /**
   * Claim an actor's defense on an NPC attack card before rolling it, so nobody can defend with
   * that actor at the same time. Called by the defense buttons, not by a button of its own.
   */
  claimDefense: {
    allowed: (message, user, { actor }) => canDefend(message, user, actor),
    local: message => message.isOwner,
    run: (message, { actor }, user) =>
      writeCardResult(message, ATTACK_CARD, actor, { pending: true, user: user.id })
  },

  /** Settle a claimed defense with what happened (the wound was already applied by the defender). */
  recordDefense: {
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
    allowed(message, user, { actor }) {
      const result = getResult(message.getFlag(SYSTEM_ID, "npcAttack")?.results, actor);
      return canDefend(message, user, actor) && !!result?.pending && result.user === user.id;
    },
    local: message => message.isOwner,
    run: (message, { actor }) => removeCardResult(message, ATTACK_CARD, actor)
  },

  /** The GM clears an actor's defense result so they can defend again; the wound isn't undone. */
  resetDefense: {
    collect: button => ({ actor: button.dataset.actor }),
    allowed: (message, user, { actor }) =>
      user.isGM && !!getResult(message.getFlag(SYSTEM_ID, "npcAttack")?.results, actor),
    run: (message, { actor }) => removeCardResult(message, ATTACK_CARD, actor)
  },

  /** The GM accepts a player intrusion: only now is the XP spent. On the active GM, so it's spent once. */
  acceptIntrusion: {
    activeGMOnly: true,
    collect: () => ({}),
    allowed: (message, user) => user.isGM && !!pendingIntrusion(message),
    run: message =>
      queueCardWrite(message, async () => {
        const intrusion = pendingIntrusion(message);
        if (!intrusion) return;
        const actor = cardActor(message);
        const spent = spendXP(actor.system.xp, intrusion.cost);
        if (!spent.ok) throw new Error(`CYPHER.Warning.${spent.reason}`);
        await actor.update({ "system.xp": spent.xp });
        await updateIntrusion(message, { ...intrusion, status: "accepted" });
      })
  },

  /** The GM refuses a player intrusion: the XP isn't spent. */
  refuseIntrusion: {
    activeGMOnly: true,
    collect: () => ({}),
    allowed: (message, user) => user.isGM && !!pendingIntrusion(message),
    run: message =>
      queueCardWrite(message, async () => {
        const intrusion = pendingIntrusion(message);
        if (intrusion) await updateIntrusion(message, { ...intrusion, status: "refused" });
      })
  }
};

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
 * A card's player intrusion, while the GM hasn't answered it.
 * @param {ChatMessage} message
 * @returns {object|null}
 */
function pendingIntrusion(message) {
  const intrusion = message.getFlag(SYSTEM_ID, "intrusion");
  return intrusion?.kind === "playerIntrusion" && intrusion.status === "pending" ? intrusion : null;
}

/**
 * Add actions from another card module.
 * @param {Record<string, CardAction>} actions
 */
export function registerCardActions(actions) {
  Object.assign(ACTIONS, actions);
}

/**
 * Change fields of the task on a card, rolled or routine, and re-render it.
 * @param {ChatMessage} message
 * @param {object} changes
 * @returns {Promise<ChatMessage>}
 */
export async function patchTask(message, changes) {
  const { roll, task } = messageTask(message);
  if (roll) {
    const data = roll.toJSON();
    data.options.task = { ...task, ...changes };
    return message.update({ rolls: [TaskRoll.fromData(data)] });
  }
  const updated = { ...task, ...changes };
  return message.update({
    content: await renderRoutineCard(updated),
    [`flags.${SYSTEM_ID}.task`]: updated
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
 * Store new roll request state on a task card, rolled or routine.
 * @param {ChatMessage} message
 * @param {object} request  The new `task.request`.
 * @returns {Promise<ChatMessage>}
 */
export function updateTaskRequest(message, request) {
  return patchTask(message, { request });
}

/**
 * Store new intrusion state and re-render the card from it.
 * @param {ChatMessage} message
 * @param {object} intrusion
 * @returns {Promise<ChatMessage>}
 */
async function updateIntrusion(message, intrusion) {
  return message.update({
    content: await renderIntrusionCard(intrusion),
    [`flags.${SYSTEM_ID}.intrusion`]: intrusion
  });
}
