import { awardOutcome, awardState, awardWinner, claimsStrip, giveChoices } from "../../helpers/party.mjs";
import {
  awardItems,
  awardRows,
  chooseOwnMember,
  claimAward,
  endClaims,
  itemFacts,
  pickWinner,
  rollTies,
  setDone,
  withdrawAward
} from "../../party-awards.mjs";

/**
 * The revealed side of the Party sheet's Item Awards tab, for everyone: players ask for what's revealed,
 * the GM settles ties and awards. What only the GM needs, such as who would go over the cypher limit,
 * isn't built for a player.
 */
export default class ClaimsTab {
  /** Rows with the description showing, shared with the hidden side. */
  #open;

  /**
   * @param {Set<string>} open
   */
  constructor(open) {
    this.#open = open;
  }

  /**
   * @param {Actor} party
   * @param {Actor[]} members
   * @returns {Promise<object>}
   */
  async prepareContext(party, members) {
    const { TextEditor } = foundry.applications.ux;
    const claims = awardRows(party, "claims");
    const memberOf = id => members.find(actor => actor.id === id);
    const nameOf = id => memberOf(id)?.name ?? "?";
    const own = members.filter(actor => actor.isOwner).map(actor => actor.id);
    const rows = await Promise.all(
      claims.map(async ({ item, award }) => {
        const winner = awardWinner(award);
        return {
          ...itemFacts(item),
          id: item.id,
          name: item.name,
          img: item.img,
          open: this.#open.has(item.id),
          description: await TextEditor.implementation.enrichHTML(item.system.description ?? "", {
            secrets: false
          }),
          askers: award.interested.map(id => ({ name: nameOf(id), img: memberOf(id)?.img })),
          asked: award.interested.map(nameOf).join(", "),
          winnerName: winner ? nameOf(winner) : null,
          wanted: award.interested.some(id => own.includes(id)),
          menuLabel: game.i18n.format("CYPHER.Awards.RowMenuFor", { name: item.name }),
          ...(game.user.isGM ? this.#gmRow(item, award, members) : {})
        };
      })
    );
    const context = {
      rows,
      canClaim: own.length > 0,
      isDone: own.some(id => party.system.done.includes(id))
    };
    if (game.user.isGM) {
      const outcome = awardOutcome(claims.map(({ item, award }) => ({ id: item.id, award })));
      const count = outcome.award.length;
      context.strip = claimsStrip(members, party.system.done, claims.length > 0);
      context.anyTie = outcome.stay.length > 0;
      context.canAward = outcome.actionable;
      context.awardLabel = game.i18n.format(`CYPHER.Awards.Award${count === 1 ? "One" : "Many"}`, { count });
    }
    return context;
  }

  /**
   * What the GM settles a row with. A cypher that would go over the limit says so on the candidate (p. 253).
   * @param {Item} item
   * @param {import("../../helpers/party.mjs").Award} award
   * @param {Actor[]} members
   * @returns {object}
   */
  #gmRow(item, award, members) {
    const choices = giveChoices(
      members.map(actor => ({
        id: actor.id,
        name: actor.name,
        img: actor.img,
        count: actor.itemTypes.cypher.length,
        limit: actor.system.cypherLimit
      })),
      { isCypher: item.type === "cypher" }
    );
    const winner = awardWinner(award);
    const state = awardState(award);
    return {
      won: state === "won",
      tie: state === "tie",
      nobody: state === "nobody",
      candidates: award.interested
        .flatMap(id => choices.filter(choice => choice.id === id))
        .map(choice => ({
          ...choice,
          winner: choice.id === winner
        }))
    };
  }

  /**
   * Ask for an item, or back out, in a member's name.
   * @param {Actor} party
   * @param {string} itemId
   */
  async claim(party, itemId) {
    const actorId = await chooseOwnMember(party);
    if (actorId) await claimAward(party, itemId, actorId);
  }

  /**
   * Say a member finished choosing, or take that back.
   * @param {Actor} party
   */
  async done(party) {
    const actorId = await chooseOwnMember(party);
    if (actorId) await setDone(party, actorId);
  }

  /**
   * @param {Actor} party
   * @param {string} itemId
   * @param {{actorId: string}} data
   */
  pick(party, itemId, { actorId }) {
    return pickWinner(party, itemId, actorId);
  }

  /**
   * @param {Actor} party
   * @param {string} itemId
   */
  roll(party, itemId) {
    return rollTies(party, [itemId]);
  }

  /**
   * @param {Actor} party
   */
  rollAll(party) {
    const ties = awardRows(party, "claims").filter(row => awardState(row.award) === "tie");
    return rollTies(
      party,
      ties.map(row => row.item.id)
    );
  }

  /**
   * @param {Actor} party
   * @param {string} itemId
   */
  withdraw(party, itemId) {
    this.#open.delete(itemId);
    return withdrawAward(party, itemId);
  }

  /**
   * @param {Actor} party
   */
  awardAll(party) {
    return awardItems(party);
  }

  /**
   * Hide everything revealed again, once the GM confirms.
   * @param {Actor} party
   */
  async endAll(party) {
    const confirmed = await foundry.applications.api.DialogV2.confirm({
      window: { title: "CYPHER.Awards.EndClaims" },
      content: `<p>${game.i18n.localize("CYPHER.Awards.EndClaimsHint")}</p>`,
      classes: ["cypher", "themed", "theme-dark"],
      rejectClose: false
    });
    if (confirmed) await endClaims(party);
  }
}
