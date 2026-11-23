import { actionTiming } from "../rules/combat.mjs";
import { initiativeFormula, npcInitiative } from "../rules/task.mjs";
import { automation, currentLimits } from "../settings.mjs";

/**
 * Combatant for Cypher. PCs roll Speed for initiative, each step eased or hindered counting as ±3;
 * NPCs use their target number (or their initiative modification's), filled in as they join the combat.
 * A PC rolling alone can ease the roll first; a Roll All takes each PC's fixed rows (armor, wounds,
 * effects) without the dialog (see CypherCombat#rollInitiative). With the Pre-check rule rows automation
 * off those rows arrive unticked, and Roll All whispers the GMs who was left unhindered by wounds.
 */
export default class CypherCombatant extends Combatant {
  /**
   * This round's action timing (pp. 298–299): "first", "last" or "normal". The mark is stored with its
   * round and stops counting when the round changes.
   * @type {"first"|"normal"|"last"}
   */
  get timing() {
    return actionTiming(this.getFlag("cypher", "timing"), this.parent?.round ?? 0);
  }

  /**
   * Declare a First or Last action for this round, or go back to the normal order. The player's choice:
   * the owner or the GM clicks it in the tracker; the initiative itself is not changed.
   * @param {"first"|"normal"|"last"} timing
   */
  async setTiming(timing) {
    const action = timing === "first" || timing === "last" ? timing : "";
    await this.setFlag("cypher", "timing", { action, round: this.parent?.round ?? 0 });
  }

  /**
   * An NPC's initiative is a fixed number, not a roll: set it on creation. Rolling still gives the same
   * number, and the GM can edit it in the tracker.
   * @override
   */
  async _preCreate(data, options, user) {
    if ((await super._preCreate(data, options, user)) === false) return false;
    if (data.initiative != null) return;
    const initiative = this.#npcInitiative();
    if (initiative !== null) this.updateSource({ initiative });
  }

  /** @override */
  _getInitiativeFormula() {
    const prepared = this.parent?.preparedInitiativeFormula?.(this.id);
    if (prepared) return prepared;
    const npc = this.#npcInitiative();
    if (npc !== null) return String(npc);
    const actor = this.actor;
    return initiativeFormula(automation("ruleRows") ? -(actor?.system.hindrance ?? 0) : 0);
  }

  /**
   * This combatant's initiative if it is an NPC, else null.
   * @returns {number|null}
   */
  #npcInitiative() {
    const actor = this.actor;
    if (actor?.type !== "npc") return null;
    return npcInitiative(actor.system.level, currentLimits(), actor.system.modificationList);
  }
}
