/**
 * Item awards: what the GM holds for the group, as Items embedded on the Party actor, with their state
 * in `flags.cypher.award`. The GM prepares them hidden, reveals them for claims, settles who gets
 * each one and awards them. Hiding is a filter in the interface: a player's console can read the Items.
 *
 * Every write runs in one queue on the active GM's client, a second GM's clicks included, which is what
 * stops a double click or two GMs from giving an item twice.
 */
import { owns, registerCardActions } from "./chat/card-actions.mjs";
import { tellOwners } from "./documents/cyphers.mjs";
import { ensureParty, openParty } from "./documents/party.mjs";
import { cypherKindLabel } from "./helpers/display.mjs";
import {
  applyClaim,
  awardItemData,
  awardOutcome,
  awardState,
  liveAward,
  rollOff,
  toggleInterest
} from "./helpers/party.mjs";
import { cypherLevel, cypherSpace } from "./rules/cypher.mjs";
import { SYSTEM_ID, getSetting } from "./settings.mjs";

const { renderTemplate } = foundry.applications.handlebars;

const TEMPLATE = "systems/cypher/templates/chat/party-award.hbs";

/** Name of the query the active GM answers. */
const QUERY = `${SYSTEM_ID}.partyAward`;

/** The flag holding an item's state. */
const FLAG = `flags.${SYSTEM_ID}.award`;

/**
 * Register the card's action and the GM query. Called during init, after registerChat.
 */
export function registerPartyAwards() {
  registerCardActions(ACTIONS);
  CONFIG.queries[QUERY] = onAwardQuery;
}

/* -------------------------------------------- */
/*  Reading                                     */
/* -------------------------------------------- */

/**
 * @param {Actor} party
 * @returns {string[]}  The members who still exist.
 */
function liveMembers(party) {
  return party.system.members.filter(id => game.actors.has(id));
}

/**
 * A Party's awards, with characters no longer in it ignored.
 * @param {Actor} party
 * @param {"hidden"|"claims"} [state]   Only those in this state.
 * @returns {{item: Item, award: import("./helpers/party.mjs").Award}[]}
 */
export function awardRows(party, state) {
  const members = liveMembers(party);
  const rows = party.items.map(item => ({
    item,
    award: liveAward(
      { state: "hidden", table: null, interested: [], winner: null, ...item.getFlag(SYSTEM_ID, "award") },
      members
    )
  }));
  return state ? rows.filter(row => row.award.state === state) : rows;
}

/**
 * The lines about an item under its name.
 * @param {object} data   Item data.
 * @returns {{type: string, level: *}}  Localization key and the level, if any.
 */
export function itemFacts({ type, system = {} }) {
  const cypher = type === "cypher";
  const kind = system.kind ?? "subtle";
  return {
    type: cypher ? cypherKindLabel({ kind, powerBoost: system.powerBoost }) : `TYPES.Item.${type}`,
    level: cypher ? cypherLevel(kind) : (system.level ?? null)
  };
}

/**
 * Whose name the clicking player puts on a claim: their assigned character, or the one they choose among
 * the members they own.
 * @param {Actor} party
 * @returns {Promise<string|null>}  The actor's id, or null when there is none or they cancelled.
 */
export async function chooseOwnMember(party) {
  const owned = liveMembers(party)
    .map(id => game.actors.get(id))
    .filter(actor => actor.isOwner);
  if (owned.includes(game.user.character)) return game.user.character.id;
  if (owned.length < 2) {
    if (!owned.length) ui.notifications.warn("CYPHER.Awards.NotMember", { localize: true });
    return owned[0]?.id ?? null;
  }
  const options = owned
    .map(actor => `<option value="${actor.id}">${foundry.utils.escapeHTML(actor.name)}</option>`)
    .join("");
  const result = await foundry.applications.api.DialogV2.input({
    window: { title: "CYPHER.Awards.WhoClaims", icon: "fa-solid fa-hand" },
    classes: ["cypher", "themed", "theme-dark"],
    content: `<div class="form-group"><label>${game.i18n.localize("CYPHER.XPManager.Character")}</label><div class="form-fields"><select name="actor">${options}</select></div></div>`,
    ok: { label: "CYPHER.Awards.Choose", icon: "fa-solid fa-hand" },
    rejectClose: false
  });
  return result?.actor ?? null;
}

/* -------------------------------------------- */
/*  The queue                                   */
/* -------------------------------------------- */

/** The last write. */
let lastWrite = Promise.resolve();

/**
 * Check and run an operation, after any write already running. The check is part of the queued step, so
 * it sees what the writes before it left.
 * @param {string} op
 * @param {Actor} party
 * @param {object} payload
 * @param {User} user       The user who clicked.
 * @returns {Promise<*>}    Sent back through the query, so never a document.
 */
function enqueue(op, party, payload, user) {
  const write = lastWrite.then(async () => {
    authorize(op, party, payload, user);
    const result = await OPERATIONS[op](party, payload);
    // No revealed item left, however it happens, ends the round.
    if (party.system.done.length && !awardRows(party, "claims").length) {
      await party.update({ "system.done": [] });
    }
    return result ?? true;
  });
  lastWrite = write.catch(() => {});
  return write;
}

/**
 * Run an operation on the active GM's client.
 * @param {string} op
 * @param {Actor} party
 * @param {object} [payload]
 * @returns {Promise<*>}
 */
async function runOnGM(op, party, payload = {}) {
  const gm = game.users.activeGM;
  if (!gm) throw new Error("CYPHER.Warning.needsGM");
  if (gm.isSelf) return enqueue(op, party, payload, game.user);
  return gm.query(QUERY, { op, partyId: party.id, ...payload });
}

/**
 * The active GM's side of an operation.
 * @param {{op: string, partyId: string}} query
 * @param {{user: User}} options
 * @returns {Promise<*>}
 */
function onAwardQuery({ op, partyId, ...payload }, { user }) {
  return enqueue(op, game.actors.get(partyId), payload, user);
}

/**
 * Whether a user can do this. Players only claim and say they're done, for a member they own.
 * @param {string} op
 * @param {Actor} party
 * @param {{actorId?: string, itemId?: string}} payload
 * @param {User} user
 * @throws {Error}  When they can't.
 */
function authorize(op, party, { actorId, itemId }, user) {
  const denied = new Error("CYPHER.Warning.notAllowed");
  if (party?.type !== "party" || !Object.hasOwn(OPERATIONS, op)) throw denied;
  if (op !== "claim" && op !== "done") {
    if (!user.isGM) throw denied;
    return;
  }
  const character = game.actors.get(actorId);
  if (character?.type !== "character" || !owns(character, user)) throw denied;
  if (!party.system.members.includes(actorId)) throw denied;
  if (op === "claim" && party.items.get(itemId)?.getFlag(SYSTEM_ID, "award")?.state !== "claims")
    throw denied;
}

/* -------------------------------------------- */
/*  The operations                              */
/* -------------------------------------------- */

/** What an award goes back to: hidden, with nobody asking. */
const BACK = { state: "hidden", interested: [], winner: null };

/**
 * Write awards. Only the fields given change.
 * @param {Actor} party
 * @param {{id: string, award: object}[]} changes
 * @returns {Promise<Item[]>}
 */
function writeAwards(party, changes) {
  if (!changes.length) return Promise.resolve([]);
  return party.updateEmbeddedDocuments(
    "Item",
    changes.map(({ id, award }) => ({ _id: id, [FLAG]: award }))
  );
}

/**
 * Item data as a new hidden award.
 * @param {object} data
 * @param {string|null} table
 * @returns {object}
 */
function hiddenAward(data, table) {
  const copy = awardItemData(data);
  copy.flags[SYSTEM_ID].award = { ...BACK, table };
  return copy;
}

/**
 * Hand an item to a character. The item only leaves the Party once it is on the character, and the queue
 * is what stops a second click, which finds it gone. A failed create leaves it where it was.
 * @param {Actor} party
 * @param {string} itemId
 * @param {string} actorId
 * @returns {Promise<{item: Item, actor: Actor}|null>}
 */
async function deliver(party, itemId, actorId) {
  const source = party.items.get(itemId);
  const actor = game.actors.get(actorId);
  if (!source || !actor) return null;
  let item;
  try {
    [item] = await actor.createEmbeddedDocuments("Item", [awardItemData(source.toObject())]);
  } catch (error) {
    console.error(error);
  }
  if (!item) {
    ui.notifications.warn(
      game.i18n.format("CYPHER.Awards.GiveFailed", { item: source.name, actor: actor.name })
    );
    return null;
  }
  await source.delete();
  return { item, actor };
}

/**
 * Post a public card.
 * @param {object} card   What the template shows.
 * @returns {Promise<ChatMessage>}
 */
async function postCard(card) {
  return ChatMessage.implementation.create({ content: await renderTemplate(TEMPLATE, card) });
}

/**
 * The name of a character.
 * @param {string} id
 * @returns {string}
 */
function nameOf(id) {
  return game.actors.get(id)?.name ?? "?";
}

/**
 * @returns {Promise<number>}  One d20, for a roll-off.
 */
async function rollD20() {
  return (await new Roll("1d20").evaluate()).total;
}

/** @type {Record<string, (party: Actor, payload: object) => Promise<*>>} */
const OPERATIONS = {
  async add(party, { items, table }) {
    await party.createEmbeddedDocuments(
      "Item",
      items.map(data => hiddenAward(data, table))
    );
  },

  async discard(party, { itemId }) {
    await party.items.get(itemId)?.delete();
  },

  /** The new item takes the old one's place; returns its id, so the tab can keep the row's selection. */
  async replace(party, { itemId, data }) {
    const old = party.items.get(itemId);
    if (!old) return null;
    const table = old.getFlag(SYSTEM_ID, "award")?.table ?? null;
    const [item] = await party.createEmbeddedDocuments("Item", [hiddenAward(data, table)]);
    await old.delete();
    return item.id;
  },

  async reveal(party, { itemIds }) {
    const hidden = awardRows(party, "hidden").filter(row => itemIds.includes(row.item.id));
    if (!hidden.length) return;
    await writeAwards(
      party,
      hidden.map(row => ({ id: row.item.id, award: { state: "claims" } }))
    );
    await party.update({ "system.done": [] });
    const key = hidden.length === 1 ? "CYPHER.Awards.RevealedOne" : "CYPHER.Awards.Revealed";
    await postCard({
      icon: "fa-solid fa-hand",
      title: game.i18n.format(key, { count: hidden.length }),
      party: party.uuid
    });
  },

  async withdraw(party, { itemId }) {
    if (party.items.has(itemId)) await writeAwards(party, [{ id: itemId, award: BACK }]);
  },

  async end(party) {
    await writeAwards(
      party,
      awardRows(party, "claims").map(row => ({ id: row.item.id, award: BACK }))
    );
  },

  async claim(party, { itemId, actorId }) {
    const row = awardRows(party).find(entry => entry.item.id === itemId);
    await writeAwards(party, [{ id: itemId, award: applyClaim(row.award, actorId) }]);
  },

  async done(party, { actorId }) {
    await party.update({ "system.done": toggleInterest(party.system.done, actorId) });
  },

  async pick(party, { itemId, actorId }) {
    const row = awardRows(party, "claims").find(entry => entry.item.id === itemId);
    if (row?.award.interested.includes(actorId)) {
      await writeAwards(party, [{ id: itemId, award: { winner: actorId } }]);
    }
  },

  async assign(party, { itemId, actorId }) {
    const row = awardRows(party, "claims").find(entry => entry.item.id === itemId);
    if (!row || !liveMembers(party).includes(actorId)) return;
    const interested = [...new Set([...row.award.interested, actorId])];
    await writeAwards(party, [{ id: itemId, award: { interested, winner: actorId } }]);
  },

  async roll(party, { itemIds }) {
    const ties = awardRows(party, "claims").filter(
      row => itemIds.includes(row.item.id) && awardState(row.award) === "tie"
    );
    if (!ties.length) return;
    const lines = [];
    for (const { item, award } of ties) {
      const { winner, rounds } = await rollOff(award.interested, rollD20);
      await writeAwards(party, [{ id: item.id, award: { winner } }]);
      const text = rounds
        .map(round => round.map(({ id, total }) => `${nameOf(id)} ${total}`).join(", "))
        .join(" / ");
      lines.push({
        text: game.i18n.format("CYPHER.Awards.RollLine", {
          item: item.name,
          rounds: text,
          winner: nameOf(winner)
        })
      });
    }
    await postCard({
      icon: "fa-solid fa-dice-d20",
      title: game.i18n.localize("CYPHER.Awards.RollTitle"),
      lines
    });
  },

  /** Winners get their items, rows with nobody asking go back, ties stay. */
  async award(party) {
    const outcome = awardOutcome(
      awardRows(party, "claims").map(({ item, award }) => ({ id: item.id, award }))
    );
    if (!outcome.actionable) return;
    const lines = [];
    for (const { id, winner } of outcome.award) {
      const given = await deliver(party, id, winner);
      if (!given) continue;
      lines.push(...givenLines(given));
    }
    await writeAwards(
      party,
      outcome.back.map(id => ({ id, award: BACK }))
    );
    if (lines.length) {
      await postCard({
        icon: "fa-solid fa-gift",
        title: game.i18n.localize("CYPHER.Awards.AwardTitle"),
        lines
      });
    }
  },

  async addMember(party, { actorId }) {
    const { members } = party.system;
    if (game.actors.has(actorId) && !members.includes(actorId)) {
      await party.update({ "system.members": [...members, actorId] });
    }
  },

  async removeMember(party, { actorId }) {
    const { members, done } = party.system;
    await party.update({
      "system.members": members.filter(id => id !== actorId),
      "system.done": done.filter(id => id !== actorId)
    });
  },

  /** The GM gives one item straight from Item Awards. */
  async give(party, { itemId, actorId }) {
    const given = await deliver(party, itemId, actorId);
    if (given) await tellOwners(given.actor, [given.item]);
  }
};

/**
 * What the Award card says about one delivery, with a line only the GM keeps when a cypher goes over the
 * limit (p. 253).
 * @param {{item: Item, actor: Actor}} given
 * @returns {{text: string, gmOnly?: boolean}[]}
 */
function givenLines({ item, actor }) {
  const lines = [{ text: game.i18n.format("CYPHER.Awards.GotLine", { item: item.name, actor: actor.name }) }];
  if (item.type === "cypher" && cypherSpace(actor.itemTypes.cypher.length, actor.system.cypherLimit).over) {
    lines.push({
      text: game.i18n.format("CYPHER.Awards.OverLimitLine", { actor: actor.name }),
      gmOnly: true
    });
  }
  return lines;
}

/* -------------------------------------------- */
/*  The public side                             */
/* -------------------------------------------- */

/**
 * Add hidden items to Item Awards.
 * @param {Actor} party
 * @param {object[]} items          Item data.
 * @param {string|null} [table]     The table they came from.
 * @returns {Promise<*>}
 */
export function addAwards(party, items, table = null) {
  return runOnGM("add", party, { items, table });
}

/**
 * @param {Actor} party
 * @param {string} itemId
 * @returns {Promise<*>}
 */
export function discardAward(party, itemId) {
  return runOnGM("discard", party, { itemId });
}

/**
 * Replace an award's item, keeping its table.
 * @param {Actor} party
 * @param {string} itemId
 * @param {object} data
 * @returns {Promise<string|null>}  The new item's id.
 */
export function replaceAward(party, itemId, data) {
  return runOnGM("replace", party, { itemId, data });
}

/**
 * Reveal items for claims, with one public card.
 * @param {Actor} party
 * @param {string[]} itemIds
 * @returns {Promise<*>}
 */
export function revealAwards(party, itemIds) {
  return runOnGM("reveal", party, { itemIds });
}

/**
 * Hide one revealed item again.
 * @param {Actor} party
 * @param {string} itemId
 * @returns {Promise<*>}
 */
export function withdrawAward(party, itemId) {
  return runOnGM("withdraw", party, { itemId });
}

/**
 * Hide everything revealed again.
 * @param {Actor} party
 * @returns {Promise<*>}
 */
export function endClaims(party) {
  return runOnGM("end", party);
}

/**
 * Ask for an item in a character's name, or back out.
 * @param {Actor} party
 * @param {string} itemId
 * @param {string} actorId
 * @returns {Promise<*>}
 */
export function claimAward(party, itemId, actorId) {
  return runOnGM("claim", party, { itemId, actorId });
}

/**
 * Say a character finished choosing, or take that back.
 * @param {Actor} party
 * @param {string} actorId
 * @returns {Promise<*>}
 */
export function setDone(party, actorId) {
  return runOnGM("done", party, { actorId });
}

/**
 * Choose among those who asked.
 * @param {Actor} party
 * @param {string} itemId
 * @param {string} actorId
 * @returns {Promise<*>}
 */
export function pickWinner(party, itemId, actorId) {
  return runOnGM("pick", party, { itemId, actorId });
}

/**
 * Give an item nobody asked for to a member.
 * @param {Actor} party
 * @param {string} itemId
 * @param {string} actorId
 * @returns {Promise<*>}
 */
export function assignWinner(party, itemId, actorId) {
  return runOnGM("assign", party, { itemId, actorId });
}

/**
 * Settle ties by roll, with one public card.
 * @param {Actor} party
 * @param {string[]} itemIds
 * @returns {Promise<*>}
 */
export function rollTies(party, itemIds) {
  return runOnGM("roll", party, { itemIds });
}

/**
 * Deliver everything settled.
 * @param {Actor} party
 * @returns {Promise<*>}
 */
export function awardItems(party) {
  return runOnGM("award", party);
}

/**
 * @param {Actor} party
 * @param {string} actorId
 * @returns {Promise<*>}
 */
export function addMember(party, actorId) {
  return runOnGM("addMember", party, { actorId });
}

/**
 * @param {Actor} party
 * @param {string} actorId
 * @returns {Promise<*>}
 */
export function removeMember(party, actorId) {
  return runOnGM("removeMember", party, { actorId });
}

/**
 * Give an item directly to a character.
 * @param {Actor} party
 * @param {string} itemId
 * @param {string} actorId
 * @returns {Promise<*>}
 */
export function giveAward(party, itemId, actorId) {
  return runOnGM("give", party, { itemId, actorId });
}

/* -------------------------------------------- */
/*  Migration                                   */
/* -------------------------------------------- */

/**
 * Once, on the active GM's ready: the old inventory setting becomes hidden awards. Sharing and interest
 * are dropped, and open offer cards are deleted, since their buttons no longer do anything.
 * @returns {Promise<void>}
 */
export async function migratePartyInventory() {
  if (!game.users.activeGM?.isSelf) return;
  const rows = getSetting("partyInventory");
  if (!rows.length) return;
  const party = await ensureParty();
  await party.createEmbeddedDocuments(
    "Item",
    rows.map(row => hiddenAward(row.data, row.table ?? null))
  );
  await game.settings.set(SYSTEM_ID, "partyInventory", []);
  for (const row of rows) await game.messages.get(row.offer)?.delete();
}

/** @type {Record<string, import("./chat/card-actions.mjs").CardAction>} */
const ACTIONS = {
  /** Anyone opens the Item Awards tab from the reveal card. Nothing opens by itself. */
  openClaims: {
    allowed: () => true,
    local: () => true,
    run(_message, { party: uuid }) {
      const party = fromUuidSync(uuid);
      if (!party) return ui.notifications.warn("CYPHER.Awards.PartyGone", { localize: true });
      return openParty({ party, tab: "awards" });
    }
  }
};
