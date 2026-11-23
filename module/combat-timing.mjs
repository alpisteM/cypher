/**
 * First and Last actions in the combat tracker (pp. 298–299). Each row the user can change (the GM: all; a
 * player: their own) gets two buttons, First (bolt) and Last (hourglass): a click marks it, a second click
 * removes it, and marking one removes the other. The row's context menu offers the same. The order moves
 * (CypherCombat#_sortCombatants); a First action shows a Follow-up badge for the rest of the round. Marks
 * last one round. It is the player's choice: a click at every automation level.
 * A player does not see an NPC's initiative (its target number): only its place in the order.
 */
import { toggleActionTiming } from "./rules/combat.mjs";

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
 * The `renderCombatTracker` hook: the First and Last buttons and the Follow-up badge on each row; for a
 * player, NPC rows they do not own lose their initiative number (the order still shows it).
 * @param {foundry.applications.sidebar.tabs.CombatTracker} app
 * @param {HTMLElement} html
 */
function onRenderCombatTracker(app, html) {
  const combat = app.viewed;
  if (!combat) return;
  for (const row of html.querySelectorAll("[data-combatant-id]")) {
    const combatant = combat.combatants.get(row.dataset.combatantId);
    if (!combatant) continue;
    if (!game.user.isGM && !combatant.isOwner && combatant.actor?.type === "npc") {
      row.querySelector(".token-initiative")?.replaceChildren();
    }
    if (!combat.started) continue;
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
    // Prepended in reverse, so the row reads First, Last, then core's controls.
    for (const kind of ["last", "first"]) {
      const marked = timing === kind;
      const label = game.i18n.localize(TIMINGS[kind].label);
      const button = document.createElement("button");
      button.type = "button";
      button.className = `inline-control combatant-control icon fa-solid ${TIMINGS[kind].icon} cypher-timing`;
      button.classList.toggle("active", marked);
      button.dataset.timing = kind;
      button.dataset.tooltip = label;
      button.setAttribute("aria-label", label);
      button.setAttribute("aria-pressed", String(marked));
      button.addEventListener("click", event => {
        event.stopPropagation();
        combatant.setTiming(toggleActionTiming(timing, kind));
      });
      controls.prepend(button);
    }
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
