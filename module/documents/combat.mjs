import { actionTiming, compareTurns } from "../rules/combat.mjs";
import { woundedInitiative } from "../rules/task.mjs";
import { automation } from "../settings.mjs";

/**
 * Combat for Cypher. A PC whose initiative equals an NPC's acts first. Combatants marked for a First action
 * this round act at the start, and those marked for a Last action at the end (see CypherCombatant#timing).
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

  /**
   * Core calls this unbound, so the round comes from the combatants' own combat.
   * @override
   */
  _sortCombatants(a, b) {
    const round = a.parent?.round ?? 0;
    return compareTurns(CypherCombat.turnEntry(a, round), CypherCombat.turnEntry(b, round));
  }

  /**
   * What the turn order reads from a combatant in a given round.
   * @param {Combatant} combatant
   * @param {number} round
   * @returns {{initiative: number|null, pc: boolean, timing: string, id: string}}
   */
  static turnEntry(combatant, round) {
    return {
      initiative: Number.isNumeric(combatant.initiative) ? Number(combatant.initiative) : null,
      pc: combatant.actor?.type === "character",
      timing: actionTiming(combatant.getFlag("cypher", "timing"), round),
      id: combatant.id
    };
  }

  /**
   * The order the turns would have in a round.
   * @param {number} round
   * @returns {Combatant[]}
   */
  #turnsFor(round) {
    return this.combatants.contents.sort((a, b) =>
      compareTurns(CypherCombat.turnEntry(a, round), CypherCombat.turnEntry(b, round))
    );
  }

  /**
   * Last round's First and Last marks no longer count: pick the first turn of the new round from the
   * new order (core reads the current one, e.g. to skip the defeated).
   * @override
   */
  async nextRound() {
    const current = this.turns;
    this.turns = this.#turnsFor(this.round + 1);
    try {
      return await super.nextRound();
    } catch (error) {
      this.turns = current;
      throw error;
    }
  }

  /**
   * A new round changes the order on its own (old marks stop counting), but core only sorts again when
   * combatants change: sort before core reads the current turn.
   * @override
   */
  _onUpdate(changed, options, userId) {
    if ("round" in changed && !("combatants" in changed)) {
      this.turns = this.#turnsFor(this.round);
      if (this.turn !== null) this.turns.forEach((combatant, index) => (combatant.turnNumber = index));
    }
    super._onUpdate(changed, options, userId);
  }
}
