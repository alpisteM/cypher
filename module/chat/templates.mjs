/** Paths of the chat card templates. */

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
