import { CHAT_TEMPLATES } from "../chat/templates.mjs";
import { moduleCypherTables, pickCypherTable } from "../rules/content.mjs";
import { getSetting } from "../settings.mjs";

/**
 * The GM draws cyphers (p. 253) and tells a character what they received. Used by the Party's awards.
 */

/**
 * The table the GM draws from: the first that still exists of the one chosen in the settings and the
 * ones the active content modules name.
 * @returns {string}  A RollTable UUID, or an empty string when there is none.
 */
export function defaultCypherTable() {
  const exists = uuid => {
    try {
      return !!fromUuidSync(uuid);
    } catch {
      return false;
    }
  };
  return pickCypherTable([getSetting("cypherTable"), ...moduleCypherTables(game.modules)], exists) ?? "";
}

/**
 * Warn that only the GM can do this.
 * @returns {boolean}  Whether the current user is a GM.
 */
function requireGM() {
  if (game.user.isGM) return true;
  ui.notifications.warn(game.i18n.localize("CYPHER.Warning.gmOnly"));
  return false;
}

/**
 * The cypher a table result gives: the linked cypher item, or a cypher named after a text result.
 * A link to a document that no longer exists gives nothing and is added to `dead`.
 * @param {TableResult} result
 * @param {Document|null} [document]   The linked document, when already loaded.
 * @param {string[]} [dead]            Names of results with a dead link, filled in.
 * @returns {Promise<object[]>}         Zero or one item data.
 */
async function cypherFromResult(result, document, dead = []) {
  document ??= result.documentUuid ? await fromUuid(result.documentUuid) : null;
  if (document instanceof Item && document.type === "cypher") return [document.toObject()];
  if (!document && result.documentUuid) {
    dead.push(result.name || result.documentUuid);
    return [];
  }
  if (!document && result.name) {
    return [{ type: "cypher", name: result.name, system: { description: result.description } }];
  }
  return [];
}

/**
 * Draw random cyphers from a RollTable without giving them to anyone or posting to chat. Results
 * that link a cypher item copy it; text results become new cyphers named after the result.
 * @param {object} options
 * @param {string} options.table    The RollTable's UUID.
 * @param {number} [options.count=1]
 * @returns {Promise<object[]|null>} Item data of the cyphers drawn; null when a warning already said
 *                                    why nothing was drawn (not a GM, no table, only dead links).
 */
export async function drawCypherData({ table, count = 1 }) {
  if (!requireGM()) return null;
  const rollTable = table ? await fromUuid(table) : null;
  if (!(rollTable instanceof foundry.documents.RollTable)) {
    ui.notifications.warn(game.i18n.localize("CYPHER.Warning.noCypherTable"));
    return null;
  }
  const { results } = await rollTable.drawMany(count, { displayChat: false });
  const data = [];
  const dead = [];
  for (const result of results) {
    const document = result.documentUuid ? await fromUuid(result.documentUuid) : null;
    // A result that is another table (Random Manifest Cyphers → a power-level table) is rolled
    // once, one level deep.
    if (document instanceof foundry.documents.RollTable) {
      const inner = await document.draw({ displayChat: false });
      for (const innerResult of inner.results)
        data.push(...(await cypherFromResult(innerResult, undefined, dead)));
    } else data.push(...(await cypherFromResult(result, document, dead)));
  }
  if (dead.length) {
    ui.notifications.warn(game.i18n.format("CYPHER.Warning.deadTableResult", { name: dead.join(", ") }));
    // That warning already says why nothing came out.
    if (!data.length) return null;
  }
  return data;
}

/**
 * The card telling a character's owners what they received.
 * @param {Item} item
 * @returns {Promise<string>}
 */
async function receivedCard(item) {
  if (item.type === "cypher") return item.cypherCard("CYPHER.Card.ReceivedCypher");
  return foundry.applications.handlebars.renderTemplate(CHAT_TEMPLATES.item, {
    item,
    action: "CYPHER.Card.ReceivedCypher",
    description: await foundry.applications.ux.TextEditor.implementation.enrichHTML(item.system.description, {
      relativeTo: item,
      secrets: false
    })
  });
}

/**
 * Tell only a character's owners, by whispered card, what they received.
 * @param {Actor} actor
 * @param {Item[]} items
 * @returns {Promise<void>}
 */
export async function tellOwners(actor, items) {
  const whisper = game.users.filter(user => actor.testUserPermission(user, "OWNER")).map(user => user.id);
  const speaker = ChatMessage.implementation.getSpeaker({ actor });
  const messages = await Promise.all(
    items.map(async item => ({
      speaker,
      whisper,
      content: await receivedCard(item)
    }))
  );
  await ChatMessage.implementation.createDocuments(messages);
}
