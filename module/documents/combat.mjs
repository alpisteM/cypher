import { woundedInitiative } from "../rules/task.mjs";
import { automation } from "../settings.mjs";

/**
 * Combat for Cypher. A PC whose initiative equals an NPC's acts first.
 */
export default class CypherCombat extends Combat {
  /** Each character's initiative formula during a roll without the dialog, by combatant id. */
  #formulas = new Map();

  /**
   * The formula a roll without the dialog prepared for this combatant, if any.
   * @param {string} id
   * @returns {string|undefined}
   */
  preparedInitiativeFormula(id) {
    return this.#formulas.get(id);
  }

  /**
   * A character rolling their own initiative can ease it with skill, assets and Speed Effort.
   * Several at once (Roll All) take each character's fixed rows (armor, wounds, effects) without the dialog.
   * @override
   */
  async rollInitiative(ids, options = {}) {
    ids = typeof ids === "string" ? [ids] : ids;
    const actor = ids.length === 1 ? this.combatants.get(ids[0])?.actor : null;
    if (options.formula || actor?.type !== "character" || !actor.isOwner) {
      if (!options.formula) await this.#prepareFormulas(ids);
      try {
        const result = await super.rollInitiative(ids, options);
        await this.#noteUncountedWounds(ids);
        return result;
      } finally {
        this.#formulas.clear();
      }
    }
    const formula = await actor.prepareInitiative();
    if (formula === null) return this;
    return super.rollInitiative(ids, { ...options, formula });
  }

  /**
   * Prepare the initiative formula of every character combatant this user owns, without the dialog.
   * @param {string[]} ids
   */
  async #prepareFormulas(ids) {
    for (const id of ids) {
      const actor = this.combatants.get(id)?.actor;
      if (actor?.type !== "character" || !actor.isOwner) continue;
      const formula = await actor.prepareInitiative({ dialog: false });
      if (formula) this.#formulas.set(id, formula);
    }
  }

  /**
   * With the Pre-check rule rows automation off, a roll without the dialog (Roll All) leaves the wounds
   * out of initiative: whisper the GMs who was hindered, once.
   * @param {string[]} ids
   */
  async #noteUncountedWounds(ids) {
    if (automation("ruleRows") || !game.user.isGM) return;
    const wounded = woundedInitiative(
      ids
        .map(id => this.combatants.get(id)?.actor)
        .filter(actor => actor?.type === "character")
        .map(actor => ({ name: actor.name, hindrance: actor.system.hindrance }))
    );
    if (!wounded.length) return;
    const names = wounded
      .map(({ name, steps }) => game.i18n.format("CYPHER.Initiative.WoundsEntry", { name, steps }))
      .join(", ");
    await ChatMessage.implementation.create({
      content: `<p>${game.i18n.format("CYPHER.Initiative.WoundsNotCounted", { names: foundry.utils.escapeHTML(names) })}</p>`,
      whisper: ChatMessage.getWhisperRecipients("GM").map(user => user.id)
    });
  }

  /** @override */
  _sortCombatants(a, b) {
    const ia = Number.isNumeric(a.initiative) ? a.initiative : -Infinity;
    const ib = Number.isNumeric(b.initiative) ? b.initiative : -Infinity;
    const pc = combatant => (combatant.actor?.type === "character" ? 1 : 0);
    return ib - ia || pc(b) - pc(a) || (a.id > b.id ? 1 : -1);
  }
}
