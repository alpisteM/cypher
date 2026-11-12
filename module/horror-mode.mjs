/**
 * Horror Mode (GM's Guide p. 127): a banner above the chat log while the Horror add-on is on. Players see it
 * only while Horror Mode is on; the GM always sees it, with Start, then −1 / +1 / End. Each change is a GM
 * write of the `horrorRange` world setting and a short public chat line. Escalation stays the GM's call.
 */
import { horrorStep } from "./rules/rule-variants.mjs";
import { SYSTEM_ID, getSetting } from "./settings.mjs";

const BANNER_CLASS = "cypher-horror-banner";
const WATCHED = new Set([`${SYSTEM_ID}.horror`, `${SYSTEM_ID}.horrorRange`]);

/** Register the hooks that keep the banner in step with the settings, on every client. */
export function registerHorrorMode() {
  Hooks.on("renderChatLog", () => refreshHorrorBanner());
  for (const hook of ["createSetting", "updateSetting"]) {
    Hooks.on(hook, setting => {
      if (WATCHED.has(setting.key)) refreshHorrorBanner();
    });
  }
}

/** Draw (or remove) the banner at the top of the sidebar chat log. */
export function refreshHorrorBanner() {
  const root = ui.chat?.element;
  if (!root) return;
  root.querySelector(`:scope > .${BANNER_CLASS}`)?.remove();
  const banner = horrorBanner();
  if (banner) root.prepend(banner);
}

/**
 * The banner element for this user, or null when it isn't shown.
 * @returns {HTMLElement|null}
 */
function horrorBanner() {
  if (getSetting("horror") !== true) return null;
  const range = horrorStep(getSetting("horrorRange"), "keep");
  const isGM = game.user.isGM;
  if (!range && !isGM) return null;

  const banner = document.createElement("section");
  banner.className = `${BANNER_CLASS}${range ? " active" : ""}`;
  banner.setAttribute("aria-live", "polite");
  const label = document.createElement("span");
  label.className = "label";
  label.innerHTML = '<i class="fa-solid fa-ghost" inert></i> ';
  label.append(
    range
      ? game.i18n.format("CYPHER.Rules.Horror.Banner.Range", { range })
      : game.i18n.localize("CYPHER.Rules.Horror.Banner.Off")
  );
  banner.append(label);

  if (isGM) {
    const controls = document.createElement("span");
    controls.className = "controls";
    const actions = range
      ? [
          ["down", "fa-minus", "Down", range <= 2],
          ["up", "fa-plus", "Up", false],
          ["end", "fa-stop", "End", false]
        ]
      : [["start", "fa-play", "Start", false]];
    for (const [action, icon, key, disabled] of actions) {
      const button = document.createElement("button");
      button.type = "button";
      button.dataset.horror = action;
      button.disabled = disabled;
      const text = game.i18n.localize(`CYPHER.Rules.Horror.Banner.${key}`);
      button.dataset.tooltip = text;
      button.setAttribute("aria-label", text);
      button.innerHTML = `<i class="fa-solid ${icon}" inert></i>`;
      if (action === "start" || action === "end") button.append(` ${text}`);
      button.addEventListener("click", () => changeHorrorRange(action));
      controls.append(button);
    }
    banner.append(controls);
  }
  return banner;
}

/**
 * Apply one of the GM's banner buttons and announce it in the chat (the book wants each escalation overt).
 * @param {"start"|"up"|"down"|"end"} action
 * @returns {Promise<void>}
 */
export async function changeHorrorRange(action) {
  if (!game.user.isGM) return;
  const current = horrorStep(getSetting("horrorRange"), "keep");
  const next = horrorStep(current, action);
  if (next === current) return;
  await game.settings.set(SYSTEM_ID, "horrorRange", next);
  const content = next
    ? game.i18n.format("CYPHER.Rules.Horror.Chat.Range", { range: next })
    : game.i18n.localize("CYPHER.Rules.Horror.Chat.End");
  await ChatMessage.implementation.create({
    content: `<div class="cypher cypher-card cypher-horror-line"><i class="fa-solid fa-ghost" inert></i> ${content}</div>`,
    speaker: ChatMessage.implementation.getSpeaker({ user: game.user })
  });
}
