/**
 * A damage button on each NPC row of the combat tracker (GM only). It asks for the amount and applies it
 * through CypherActor#applyDamage, so Armor reduces it unless the GM ticks "ignore Armor". The NPC
 * sheet has no damage box: hits come from the attack card, this button or the token's Health bar.
 */

import { askForm } from "./applications/dialogs.mjs";
import TaskDialog from "./applications/task-dialog.mjs";

/**
 * Ask for the damage and apply it.
 * @param {Actor} actor            An NPC or a vehicle.
 * @param {object} [options]
 * @param {string} [options.name]    What is hit, if not the actor itself.
 * @param {string} [options.partId]  The vehicle part hit.
 */
export async function promptDamage(actor, { name = actor.name, partId } = {}) {
  const t = key => game.i18n.localize(key);
  const step = (by, icon, label) =>
    `<button type="button" class="icon" data-step="${by}" tabindex="-1" aria-label="${game.i18n.format(`CYPHER.Sheet.${label}`, { label: t("CYPHER.Sheet.DamageAmount") })}"><i class="fa-solid fa-${icon}" inert></i></button>`;
  const data = await askForm({
    title: name,
    harm: true,
    content: `<label class="big-number"><span class="name">${t("CYPHER.Sheet.DamageAmount")}</span>
      <span class="cypher-stepper">${step(-1, "minus", "Decrease")}
        <input type="number" name="amount" value="1" min="1" step="1" autofocus />${step(1, "plus", "Increase")}</span></label>
      <label class="checkbox"><input type="checkbox" name="ignoreArmor" /> ${t("CYPHER.Combat.IgnoreArmor")}</label>`,
    render: (_dialog, form) => {
      form.addEventListener("click", TaskDialog.onStep);
      form.elements.amount.select();
    },
    ok: "CYPHER.Combat.Apply"
  });
  const amount = Number.parseInt(data?.amount);
  if (!(amount > 0)) return;
  await actor.applyDamage(amount, { partId, ignoreArmor: !!data.ignoreArmor });
}

/**
 * The `renderCombatTracker` hook.
 * @param {foundry.applications.sidebar.tabs.CombatTracker} app
 * @param {HTMLElement} html
 */
function onRenderCombatTracker(app, html) {
  if (!game.user.isGM) return;
  const combat = app.viewed;
  if (!combat) return;
  for (const row of html.querySelectorAll("[data-combatant-id]")) {
    const actor = combat.combatants.get(row.dataset.combatantId)?.actor;
    if (actor?.type !== "npc") continue;
    const controls = row.querySelector(".combatant-controls");
    if (!controls || controls.querySelector(".cypher-damage")) continue;
    const label = game.i18n.localize("CYPHER.Combat.Damage");
    const button = document.createElement("button");
    button.type = "button";
    button.className = "inline-control combatant-control icon fa-solid fa-burst cypher-damage";
    button.dataset.tooltip = label;
    button.setAttribute("aria-label", label);
    button.addEventListener("click", event => {
      event.stopPropagation();
      promptDamage(actor);
    });
    controls.prepend(button);
  }
}

/** Register the combat tracker hook. */
export function registerCombatDamage() {
  Hooks.on("renderCombatTracker", onRenderCombatTracker);
}
