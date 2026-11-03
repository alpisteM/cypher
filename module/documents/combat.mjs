/**
 * Combat for Cypher. A PC whose initiative equals an NPC's acts first.
 */
export default class CypherCombat extends Combat {
  /**
   * A character rolling their own initiative can ease it with skill, assets and Speed Effort.
   * @override
   */
  async rollInitiative(ids, options = {}) {
    ids = typeof ids === "string" ? [ids] : ids;
    const actor = ids.length === 1 ? this.combatants.get(ids[0])?.actor : null;
    if (options.formula || actor?.type !== "character" || !actor.isOwner) {
      return super.rollInitiative(ids, options);
    }
    const formula = await actor.prepareInitiative();
    if (formula === null) return this;
    return super.rollInitiative(ids, { ...options, formula });
  }

  /** @override */
  _sortCombatants(a, b) {
    const ia = Number.isNumeric(a.initiative) ? a.initiative : -Infinity;
    const ib = Number.isNumeric(b.initiative) ? b.initiative : -Infinity;
    const pc = combatant => (combatant.actor?.type === "character" ? 1 : 0);
    return ib - ia || pc(b) - pc(a) || (a.id > b.id ? 1 : -1);
  }
}
