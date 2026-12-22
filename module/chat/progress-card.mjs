/**
 * The progress card's Advance button.
 */
import { SYSTEM_ID } from "../settings.mjs";
import { owns, queueCardWrite, registerCardActions } from "./card-actions.mjs";
import { cardActor } from "./task-message.mjs";
import { CHAT_TEMPLATES } from "./templates.mjs";

const { renderTemplate } = foundry.applications.handlebars;

/** Register the card's action. Called during init. */
export function registerProgressCard() {
  registerCardActions(ACTIONS);
}

/** @type {Record<string, import("./card-actions.mjs").CardAction>} */
const ACTIONS = {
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
  }
};
