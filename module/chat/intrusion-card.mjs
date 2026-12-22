/**
 * GM and player intrusion cards.
 */
import { spendXP } from "../rules/xp.mjs";
import { SYSTEM_ID } from "../settings.mjs";
import { owns, queueCardWrite, registerCardActions } from "./card-actions.mjs";
import { cardActor } from "./task-message.mjs";
import { CHAT_TEMPLATES } from "./templates.mjs";

const { renderTemplate } = foundry.applications.handlebars;

/** Register the cards' actions. Called during init. */
export function registerIntrusionCards() {
  registerCardActions(ACTIONS);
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
 * Whether a GM intrusion's XP can still go to a character: one the card lists, and nobody got it yet.
 * @param {ChatMessage} message
 * @param {string} recipient  The character's UUID.
 * @returns {boolean}
 */
function canShare(message, recipient) {
  const intrusion = message.getFlag(SYSTEM_ID, "intrusion");
  return (
    intrusion?.kind === "gmIntrusion" &&
    intrusion.share === "pending" &&
    intrusion.recipients.some(r => r.uuid === recipient)
  );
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

/** @type {Record<string, import("./card-actions.mjs").CardAction>} */
const ACTIONS = {
  /** The player passes 1 XP from a GM intrusion to another player's character. */
  shareXP: {
    activeGMOnly: true,
    collect: button => ({ recipient: button.dataset.recipient }),
    allowed: (message, user, { recipient }) =>
      canShare(message, recipient) && (user.isGM || owns(cardActor(message), user)),
    run: (message, { recipient: recipientUuid }) =>
      queueCardWrite(message, async () => {
        const recipient = await fromUuid(recipientUuid);
        // Shared by another click while this one waited, or the character is gone.
        if (!recipient || !canShare(message, recipientUuid)) throw new Error("CYPHER.Warning.notAllowed");
        const intrusion = message.getFlag(SYSTEM_ID, "intrusion");
        const actor = cardActor(message);
        const share = CONFIG.CYPHER.xp.intrusionShare;
        await actor.update({ "system.xp": Math.max(actor.system.xp - share, 0) });
        await recipient.update({ "system.xp": recipient.system.xp + share });
        await updateIntrusion(message, { ...intrusion, share: "done", recipientName: recipient.name });
      })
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
