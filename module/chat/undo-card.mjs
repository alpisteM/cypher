/**
 * Undo for writes made with no click (Automated): each one leaves an entry in the card's
 * `flags.cypher.undo`, drawn as a past-tense line with an Undo button for the affected actor's owners
 * and the GM. Undo is used once.
 */
import { renderAttackCard } from "./attack-card.mjs";
import { owns, queueCardWrite, registerCardActions, runAction } from "./card-actions.mjs";
import { messageTask, patchTask } from "./task-message.mjs";
import { healthWithoutHit, openUndo } from "../rules/automation.mjs";
import { getResult, resultKey } from "../rules/defense-card.mjs";
import { SYSTEM_ID } from "../settings.mjs";

/** Name of the message flag holding the entries. */
const FLAG = "undo";

/**
 * Register the Undo action and the render hook. Called during init, after registerChat.
 */
export function registerUndoCard() {
  registerCardActions(ACTIONS);
  Hooks.on("renderChatMessageHTML", onRenderMessage);
}

/**
 * Add an entry to a card. Called by a client that can write the card (its owner or the active GM),
 * through the card's write queue, never from inside another queued write to the same card.
 * @param {ChatMessage} message
 * @param {Omit<import("../rules/automation.mjs").UndoEntry, "id"|"undone">} entry
 * @returns {Promise<void>}
 */
export function addUndo(message, entry) {
  return queueCardWrite(message, async () => {
    const entries = message.getFlag(SYSTEM_ID, FLAG) ?? [];
    await message.update({
      [`flags.${SYSTEM_ID}.${FLAG}`]: [...entries, { ...entry, id: foundry.utils.randomID(), undone: false }]
    });
  });
}

/**
 * Change an entry's line data, when the write it undoes grew (the Apply damage button added a reroll's
 * extra damage to a target hit on its own). Same callers and queue as `addUndo`.
 * @param {ChatMessage} message
 * @param {string} id
 * @param {object} data
 * @returns {Promise<void>}
 */
export function updateUndoLine(message, id, data) {
  return queueCardWrite(message, async () => {
    const entries = message.getFlag(SYSTEM_ID, FLAG) ?? [];
    await message.update({
      [`flags.${SYSTEM_ID}.${FLAG}`]: entries.map(e =>
        e.id === id ? { ...e, line: { ...e.line, data } } : e
      )
    });
  });
}

/**
 * The row of a result card that holds the same hit, if the entry has one and it is still that row.
 * @param {ChatMessage} message
 * @param {import("../rules/automation.mjs").UndoEntry} entry
 * @returns {object|null}
 */
function entryRow(message, entry) {
  if (!entry.row) return null;
  const row = getResult(message.getFlag(SYSTEM_ID, entry.row)?.results, entry.actor) ?? null;
  // The row was reset and answered again: it holds another hit, which this entry must not touch.
  if (row && entry.rowId && row.rowId !== entry.rowId) return null;
  return row;
}

/**
 * Draw each entry's line, and an Undo button while it is open, for the actor's owners and the GM.
 * @param {ChatMessage} message
 * @param {HTMLElement} html
 */
function onRenderMessage(message, html) {
  const entries = message.getFlag(SYSTEM_ID, FLAG);
  if (!entries?.length) return;
  const content = html.querySelector(".message-content") ?? html;
  // Inside the card, where buttons and hints have the card's style.
  const card = content.querySelector(".cypher-card, .cypher-task") ?? content;
  const box = document.createElement("div");
  box.className = "cypher-undo";
  for (const entry of entries) {
    const line = document.createElement("p");
    line.className = "hint";
    const text = game.i18n.format(entry.line.key, entry.line.data ?? {});
    line.textContent = entry.undone ? `${text} ${game.i18n.localize("CYPHER.Undo.Done")}` : text;
    const actor = fromUuidSync(entry.actor);
    // Someone else took the attack: the hit was already given back.
    const taken = !!entryRow(message, entry)?.takenBy;
    if (!entry.undone && !taken && (game.user.isGM || actor?.isOwner)) {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "cy-button cypher-undo-button";
      button.dataset.tooltip = "CYPHER.Undo.Hint";
      button.dataset.keyboardFocus = "true";
      button.innerHTML = `<i class="fa-solid fa-rotate-left" inert></i> ${game.i18n.localize("CYPHER.Undo.Button")}`;
      button.addEventListener("click", event => onUndo(event, message, entry.id));
      line.append(" ", button);
    }
    box.append(line);
  }
  card.append(box);
}

/**
 * @param {PointerEvent} event
 * @param {ChatMessage} message
 * @param {string} id
 */
async function onUndo(event, message, id) {
  event.preventDefault();
  const button = event.currentTarget;
  button.disabled = true;
  try {
    const result = await runAction("undoAuto", message, { id });
    if (result?.shield) ui.notifications.warn("CYPHER.Undo.ShieldByHand", { localize: true });
    if (result && !result.clean) {
      ui.notifications.warn(game.i18n.format("CYPHER.NPCAttack.TakeNotUndone", { name: result.name }));
    }
  } catch (error) {
    ui.notifications.error(error.message, { localize: true });
    button.disabled = false;
  }
}

/** @type {Record<string, import("./card-actions.mjs").CardAction>} */
const ACTIONS = {
  /**
   * Reverse one automatic write: a hit is given back with `restoreHit` (as Take the attack does), damage
   * to an NPC by what it took, so a later hit from someone else stays. Once; on the active GM, who can write to every actor and the card.
   */
  undoAuto: {
    once: true,
    activeGMOnly: true,
    allowed(message, user, { id }) {
      const entry = openUndo(message.getFlag(SYSTEM_ID, FLAG), id);
      return !!entry && (user.isGM || owns(fromUuidSync(entry.actor), user));
    },
    run: (message, { id }) =>
      queueCardWrite(message, async () => {
        const entries = message.getFlag(SYSTEM_ID, FLAG) ?? [];
        const entry = openUndo(entries, id);
        if (!entry) throw new Error("CYPHER.Warning.notAllowed");
        const row = entryRow(message, entry);
        if (row?.takenBy) throw new Error("CYPHER.Undo.Taken");
        const actor = await fromUuid(entry.actor);
        if (!actor) throw new Error("CYPHER.Warning.notAllowed");
        let clean = true;
        if (entry.kind === "hit") clean = await actor.restoreHit(entry.hit, entry.stat);
        else {
          await actor.update({
            "system.health.value": healthWithoutHit(actor.system.health, entry.line.data)
          });
          // Damage on hit undone: the target is no longer hit, so Apply damage offers it again.
          const task = messageTask(message)?.task;
          if (entry.target && task?.damageAppliedTo?.includes(entry.target)) {
            await patchTask(message, {
              damageAppliedTo: task.damageAppliedTo.filter(uuid => uuid !== entry.target)
            });
          }
        }
        const update = {
          [`flags.${SYSTEM_ID}.${FLAG}`]: entries.map(e => (e.id === id ? { ...e, undone: true } : e))
        };
        // The row keeps an empty hit and says it was undone, so Take the attack doesn't give it back a
        // second time.
        if (row) {
          const empty = {
            wounds: Object.fromEntries(Object.keys(entry.hit?.wounds ?? {}).map(s => [s, 0])),
            pool: 0
          };
          const key = resultKey(entry.actor);
          update[`flags.${SYSTEM_ID}.${entry.row}.results.${key}.hit`] = empty;
          update[`flags.${SYSTEM_ID}.${entry.row}.results.${key}.undone`] = true;
          if (entry.row === "npcAttack") {
            const card = message.getFlag(SYSTEM_ID, "npcAttack");
            const changed = { ...row, hit: empty, undone: true };
            update.content = await renderAttackCard({
              ...card,
              results: { ...card.results, [key]: changed }
            });
          }
        }
        await message.update(update);
        return { clean, shield: !!entry.shield, name: actor.name };
      })
  }
};
