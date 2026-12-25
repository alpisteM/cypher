/**
 * A damage button on each NPC row of the combat tracker (GM only). It asks for the amount and applies it
 * through CypherActor#applyDamage, so Armor reduces it unless the GM ticks "ignore Armor". The NPC
 * sheet has no damage box: hits come from the attack card, this button or the token's Health bar.
 */

const { DialogV2 } = foundry.applications.api;

/**
 * Ask for the damage and apply it.
 * @param {Actor} actor            An NPC or a vehicle.
 * @param {object} [options]
 * @param {string} [options.name]    What is hit, if not the actor itself.
 * @param {string} [options.partId]  The vehicle part hit.
 */
export async function promptDamage(actor, { name = actor.name, partId } = {}) {
  const t = key => game.i18n.localize(key);
  const armorRow = `<label class="checkbox"><input type="checkbox" name="ignoreArmor" /> ${t("CYPHER.Combat.IgnoreArmor")}</label>`;
  const data = await DialogV2.input({
    window: { title: game.i18n.format("CYPHER.Combat.DamageTitle", { name }) },
    classes: ["cypher"],
    content: `<div class="form-group"><label>${t("CYPHER.Sheet.DamageAmount")}</label>
      <input type="number" name="amount" min="1" step="1" autofocus /></div>${armorRow}`,
    ok: { label: t("CYPHER.Combat.Apply"), icon: "fa-solid fa-burst" }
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
