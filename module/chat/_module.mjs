/**
 * Interactive chat cards: registration, and the buttons every card draws from `data-card-action`.
 */
import { tierComplete } from "../rules/advancement.mjs";
import { SYSTEM_ID } from "../settings.mjs";
import { attackDefender, registerAttackCard, wireDefenseButtons } from "./attack-card.mjs";
import { onClickButton, registerCardQuery } from "./card-actions.mjs";
import { registerCostCard } from "./cost-card.mjs";
import { registerDamage } from "./damage.mjs";
import { registerIntrusionCards } from "./intrusion-card.mjs";
import { registerProgressCard } from "./progress-card.mjs";
import { registerResultCards } from "./result-card.mjs";
import { registerTaskCard } from "./task-card.mjs";
import { cardActor } from "./task-message.mjs";
import { CHAT_TEMPLATES } from "./templates.mjs";

/**
 * Register the chat hooks, the GM query, the cards and their partials. Called during init.
 */
export function registerChat() {
  registerCardQuery();
  Hooks.on("renderChatMessageHTML", onRenderMessage);
  registerTaskCard();
  registerDamage();
  registerCostCard();
  registerIntrusionCards();
  registerProgressCard();
  registerResultCards();
  registerAttackCard();
  foundry.applications.handlebars.loadTemplates(CHAT_TEMPLATES.partials);
}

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
  // The Classic look (styles/chat.css). A module with cards of its own takes the class off.
  html.classList.add("classic-card");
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
    // Outside a form, Foundry's own keys would answer too: Space would press it and pause the game.
    button.dataset.keyboardFocus = "true";
    button.addEventListener("click", event => onClickButton(event, message));
  }
  for (const group of html.querySelectorAll(".cypher-card-buttons")) {
    if (!group.childElementCount) group.remove();
  }
}
