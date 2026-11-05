import { initiativeFormula, npcInitiative } from "../rules/task.mjs";
import { automation } from "../settings.mjs";

/**
 * Combatant for Cypher. PCs roll Speed for initiative, each step eased or hindered counting as ±3;
 * NPCs use their target number. A PC rolling alone can ease the roll first (see CypherCombat#rollInitiative);
 * otherwise only wounds hinder it, and only with the Pre-check rule rows automation on (with it off, the
 * wound row would arrive unchecked, so a roll with no dialog leaves it out).
 */
export default class CypherCombatant extends Combatant {
  /** @override */
  _getInitiativeFormula() {
    const actor = this.actor;
    if (actor?.type === "npc") return String(npcInitiative(actor.system.level));
    return initiativeFormula(automation("ruleRows") ? -(actor?.system.hindrance ?? 0) : 0);
  }
}
