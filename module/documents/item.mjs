import { CHAT_TEMPLATES } from "../chat.mjs";
import { abilityCostParts } from "../helpers/display.mjs";
import { renderArtifactCard } from "../reroll-cards.mjs";
import { parseDepletion, isDepleted } from "../rules/artifact.mjs";
import { SYSTEM_ID } from "../settings.mjs";

const { renderTemplate } = foundry.applications.handlebars;

/**
 * Item document for Cypher. Data lives in the type data models;
 * this class holds behavior shared by every Item type.
 */
export default class CypherItem extends Item {
  /**
   * An ability's cost as shown on sheets, e.g. "2+ Speed or Intellect".
   * @returns {{text: string, stat: string}|null} The text, and the Pool key when only one Pool pays it.
   */
  abilityCost() {
    const parts = abilityCostParts(this.system.cost, Object.keys(CONFIG.CYPHER.stats));
    if (!parts) return null;
    const stats = parts.any
      ? game.i18n.localize("CYPHER.Stat.Any")
      : game.i18n
          .getListFormatter({ type: "disjunction" })
          .format(parts.pools.map(stat => game.i18n.localize(CONFIG.CYPHER.stats[stat])));
    // The Pool colour only applies when a single Pool pays the cost.
    return {
      text: `${parts.value}${parts.plus ? "+" : ""} ${stats}`.trim(),
      stat: parts.pools.length === 1 ? parts.pools[0] : ""
    };
  }

  /**
   * Use this item for a task by its owner: roll a skill, use an ability (paying its cost) or attack with a weapon.
   * @param {object} [options]  Task options passed to CypherActor#rollTask.
   * @returns {Promise<Roll|null>}
   */
  async roll(options = {}) {
    const actor = this.actor;
    if (actor?.type !== "character") {
      ui.notifications.warn(game.i18n.localize("CYPHER.Warning.characterOnly"));
      return null;
    }
    const base = { label: this.name, ...this.#taskDefaults() };
    if (!base.stat) {
      ui.notifications.warn(game.i18n.localize("CYPHER.Warning.notRollable"));
      return null;
    }
    return actor.rollTask({ ...base, ...options });
  }

  /**
   * Use a cypher or an artifact owned by an actor. A cypher is posted to chat and removed from its
   * owner, since cyphers are used up; using one isn't an action, and any roll it affects is made
   * separately. An artifact is posted and rolls its depletion die (see `#useArtifact`).
   * @returns {Promise<ChatMessage|null>}
   */
  async use() {
    if (this.type === "artifact" && this.actor) return this.#useArtifact();
    if (this.type !== "cypher" || !this.actor) {
      ui.notifications.warn(game.i18n.localize("CYPHER.Warning.notUsable"));
      return null;
    }
    const message = await ChatMessage.implementation.create({
      speaker: ChatMessage.implementation.getSpeaker({ actor: this.actor }),
      content: await this.cypherCard("CYPHER.Card.UsedCypher")
    });
    await this.delete();
    return message;
  }

  /**
   * The chat card of this cypher.
   * @param {string} action   Localization key of the card's title, with a `name` placeholder.
   * @returns {Promise<string>}
   */
  async cypherCard(action) {
    const { system } = this;
    const details = [game.i18n.localize(system.kindLabel)];
    details.push(game.i18n.format("CYPHER.Card.Level", { level: system.level }));
    // A manifest cypher is a physical object: using it takes the character's action (p. 267).
    if (system.kind === "manifest") details.push(game.i18n.localize("CYPHER.Card.CostsAction"));
    return renderTemplate(CHAT_TEMPLATES.item, {
      item: this,
      action,
      details,
      description: await foundry.applications.ux.TextEditor.implementation.enrichHTML(system.description, {
        relativeTo: this,
        secrets: false
      })
    });
  }

  /**
   * Use an artifact: post the card, then roll its depletion die. A depleted result still works
   * but is the last use, so the artifact is marked `depleted` (never deleted). An empty or
   * unreadable depletion never depletes (INT-19); the item sheet warns about it.
   * @returns {Promise<ChatMessage|null>}
   */
  async #useArtifact() {
    const { system } = this;
    if (system.depleted) {
      ui.notifications.warn(game.i18n.format("CYPHER.Warning.artifactDepleted", { name: this.name }));
      return null;
    }
    const depletion = parseDepletion(system.depletion);
    const roll = depletion.never ? null : await new Roll(depletion.die).evaluate();
    const depleted = roll ? isDepleted(roll.total, depletion) : false;
    const card = roll
      ? {
          item: this.uuid,
          die: depletion.die,
          min: depletion.min,
          max: depletion.max,
          dice: [roll.total],
          depleted,
          rerolls: []
        }
      : null;
    const message = await ChatMessage.implementation.create({
      speaker: ChatMessage.implementation.getSpeaker({ actor: this.actor }),
      content: await renderArtifactCard(this, card),
      sound: roll ? CONFIG.sounds.dice : undefined,
      flags: card ? { [SYSTEM_ID]: { depletion: card } } : {}
    });
    if (depleted) await this.update({ "system.depleted": true });
    return message;
  }

  /**
   * Task options implied by this item's type.
   * @returns {object}
   */
  #taskDefaults() {
    const { system } = this;
    switch (this.type) {
      case "skill":
        return { stat: system.stat || "might", skill: this.id };
      case "ability":
        return { stat: system.cost.pools.first() ?? "might", abilityCost: system.cost.value };
      case "weapon": {
        // Melee attacks can use Might or Speed (the dialog's stat selector lets the player switch);
        // ranged attacks are almost always Speed.
        const stat = system.range === "immediate" ? "might" : "speed";
        return {
          stat,
          attack: true,
          damage: system.effectiveDamage,
          rules: this.actor.rulesFor({ stat, weapon: this })
        };
      }
      default:
        return {};
    }
  }
}
