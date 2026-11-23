/**
 * First and Last actions in the combat tracker (pp. 298–299). Each row the user can change (the GM: all; a
 * player: their own) gets a button that cycles Normal → First → Last; the row's context menu offers the
 * three. The order moves (CypherCombat#_sortCombatants); a First action shows a Follow-up badge for the
 * rest of the round. Marks last one round. It is the player's choice: a click at every automation level.
 */
import { nextActionTiming } from "./rules/combat.mjs";

/** Icon and label of each timing. */
const TIMINGS = {
  normal: { icon: "fa-clock", label: "CYPHER.Combat.Timing.Normal" },
  first: { icon: "fa-bolt", label: "CYPHER.Combat.Timing.First" },
  last: { icon: "fa-hourglass-end", label: "CYPHER.Combat.Timing.Last" }
};

/**
 * Whether this user may mark the combatant now.
 * @param {Combat} combat
 * @param {Combatant} combatant
 * @returns {boolean}
 */
function canMark(combat, combatant) {
  return !!combat?.started && !!combatant && (game.user.isGM || combatant.isOwner);
}

/**
 * The `renderCombatTracker` hook: the timing button and the Follow-up badge on each row.
 * @param {foundry.applications.sidebar.tabs.CombatTracker} app
 * @param {HTMLElement} html
 */
function onRenderCombatTracker(app, html) {
  const combat = app.viewed;
  if (!combat?.started) return;
  for (const row of html.querySelectorAll("[data-combatant-id]")) {
    const combatant = combat.combatants.get(row.dataset.combatantId);
    if (!combatant) continue;
    const timing = combatant.timing;
    const name = row.querySelector(".token-name .name");
    if (timing === "first" && name && !row.querySelector(".cypher-follow-up")) {
      const badge = document.createElement("span");
      badge.className = "cypher-follow-up";
      badge.textContent = game.i18n.localize("CYPHER.Combat.Timing.FollowUp");
      badge.dataset.tooltip = game.i18n.localize("CYPHER.Combat.Timing.FollowUpHint");
      name.after(badge);
    }
    const controls = row.querySelector(".combatant-controls");
    if (!controls || controls.querySelector(".cypher-timing") || !canMark(combat, combatant)) continue;
    const next = nextActionTiming(timing);
    const label = game.i18n.format("CYPHER.Combat.Timing.Button", {
      timing: game.i18n.localize(TIMINGS[timing].label),
      next: game.i18n.localize(TIMINGS[next].label)
    });
    const button = document.createElement("button");
    button.type = "button";
    button.className = `inline-control combatant-control icon fa-solid ${TIMINGS[timing].icon} cypher-timing`;
    button.classList.toggle("active", timing !== "normal");
    button.dataset.timing = timing;
    button.dataset.tooltip = label;
    button.setAttribute("aria-label", label);
    button.addEventListener("click", event => {
      event.stopPropagation();
      combatant.setTiming(next);
    });
    controls.prepend(button);
  }
}

/**
 * The `getCombatTrackerContextOptions` hook (combatant rows): the three timings in the row's menu.
 * @param {foundry.applications.sidebar.tabs.CombatTracker} app
 * @param {object[]} options
 */
function onCombatantContext(app, options) {
  const combatantOf = li => app.viewed?.combatants.get(li.dataset.combatantId);
  for (const [timing, { icon, label }] of Object.entries(TIMINGS)) {
    options.push({
      label,
      icon: `fa-solid ${icon}`,
      visible: li => {
        const combatant = combatantOf(li);
        return canMark(app.viewed, combatant) && combatant.timing !== timing;
      },
      onClick: (_event, li) => combatantOf(li)?.setTiming(timing)
    });
  }
}

/** Register the combat tracker hooks. */
export function registerCombatTiming() {
  Hooks.on("renderCombatTracker", onRenderCombatTracker);
  Hooks.on("getCombatTrackerContextOptions", onCombatantContext);
}
