import { initiativeFormula, npcInitiative } from "../rules/task.mjs";
import { automation, currentLimits } from "../settings.mjs";

/**
 * Combatant for Cypher. PCs roll Speed for initiative, each step eased or hindered counting as ±3;
 * NPCs use their target number. A PC rolling alone can ease the roll first; a Roll All takes each PC's
 * fixed rows (armor, wounds, effects) without the dialog (see CypherCombat#rollInitiative). With the
 * Pre-check rule rows automation off those rows arrive unticked, and Roll All whispers the GMs who was
 * left unhindered by wounds.
 */
export default class CypherCombatant extends Combatant {
  /** @override */
  _getInitiativeFormula() {
    const prepared = this.parent?.preparedInitiativeFormula?.(this.id);
    if (prepared) return prepared;
    const actor = this.actor;
    if (actor?.type === "npc") return String(npcInitiative(actor.system.level, currentLimits()));
    return initiativeFormula(automation("ruleRows") ? -(actor?.system.hindrance ?? 0) : 0);
  }
}
