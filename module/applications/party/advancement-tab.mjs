import { characterPlayers, playerColor } from "./players.mjs";

/**
 * The Party Sheet's Advancement tab: every listed character with their tier, advancements of the tier
 * and arcs. The GM marks arc progress from here.
 */
export default class AdvancementTab {
  /**
   * @param {Actor[]} members       Characters listed.
   * @returns {{rows: object[], advancementHeads: object[], colspan: number}}
   */
  prepareContext(members) {
    const { CYPHER } = CONFIG;
    const advancementKeys = Object.keys(CYPHER.advancements);
    const rows = members.map(actor => {
      const { system } = actor;
      const players = characterPlayers(actor);
      return {
        id: actor.id,
        name: actor.name,
        img: actor.img,
        players: players.map(user => user.name).join(", "),
        playerColor: playerColor(actor),
        tier: system.tier,
        advancements: advancementKeys.map(key => ({
          key,
          label: CYPHER.advancements[key],
          bought: system.advancements[key]
        })),
        arcs: system.arcs
          .filter(arc => ["active", "succeeded"].includes(arc.status))
          .map(arc => ({ ...arc, active: arc.status === "active", succeeded: arc.status === "succeeded" }))
      };
    });
    return {
      rows,
      advancementHeads: advancementKeys.map(key => ({
        label: CYPHER.advancements[key],
        abbr: `CYPHER.PartySheet.AdvancementAbbr.${key}`
      })),
      colspan: advancementKeys.length + 3
    };
  }

  /**
   * @param {string} actorId
   * @param {string} arcId
   * @param {string} event
   */
  async arcEvent(actorId, arcId, event) {
    await game.actors.get(actorId)?.arcEvent(arcId, event);
  }
}
