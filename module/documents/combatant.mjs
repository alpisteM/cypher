import { initiativeFormula, npcInitiative } from "../rules/task.mjs";

/**
 * Combatant for Cypher. PCs roll Speed for initiative, each step eased or hindered counting as ±3;
 * NPCs use their target number. A PC rolling alone can ease the roll first (see CypherCombat#rollInitiative);
 * otherwise only wounds hinder it.
 */
export default class CypherCombatant extends Combatant {
  /** @override */
  _getInitiativeFormula() {
    const actor = this.actor;
    if (actor?.type === "npc") return String(npcInitiative(actor.system.level));
    return initiativeFormula(-(actor?.system.hindrance ?? 0));
  }
}
