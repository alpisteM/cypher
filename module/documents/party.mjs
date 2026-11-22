/**
 * Finding, creating and opening the Party actor. The world keeps one unless the GM makes more.
 */
import { partyDropCells } from "../rules/canvas.mjs";
import { PARTY_ICON, PARTY_TOKEN, RETIRED_PARTY_ICONS } from "../rules/item-icons.mjs";
import { partyMembers } from "../helpers/party.mjs";

/**
 * @returns {Actor[]}  Every Party, in directory order.
 */
function parties() {
  return game.actors.filter(actor => actor.type === "party");
}

/**
 * The world's first Party, created by the active GM if there is none.
 * @returns {Promise<Actor|null>}
 */
export async function ensureParty() {
  const [existing] = parties();
  if (existing) return existing;
  if (!game.users.activeGM?.isSelf) return null;
  const characters = game.actors.filter(actor => actor.type === "character" && actor.hasPlayerOwner);
  return Actor.implementation.create({
    name: game.i18n.localize("CYPHER.PartySheet.Title"),
    type: "party",
    img: PARTY_ICON,
    prototypeToken: { texture: { src: PARTY_TOKEN } },
    ownership: { default: CONST.DOCUMENT_OWNERSHIP_LEVELS.OBSERVER },
    system: { members: characters.map(actor => actor.id) }
  });
}

/**
 * A Party still showing an old default image gets the current one: the emblem as portrait, its ring-ready cut
 * as token (also on tokens already placed, and as a stale ring subject). A chosen image is kept.
 */
export async function migratePartyIcon() {
  if (!game.user.isActiveGM) return;
  const retired = path => RETIRED_PARTY_ICONS.includes(path);
  // The portrait as token is the square image that hides the ring.
  const oldToken = path => retired(path) || path === PARTY_ICON;
  /** The changes a token (or prototype token) source needs, with keys under the given prefix. */
  const tokenUpdate = (source, prefix = "") => {
    const update = {};
    if (oldToken(source.texture.src)) update[`${prefix}texture.src`] = PARTY_TOKEN;
    if (source.ring?.subject?.texture && oldToken(source.ring.subject.texture)) {
      update[`${prefix}ring.subject.texture`] = null;
    }
    return update;
  };
  const updates = [];
  for (const party of parties()) {
    const { img, prototypeToken } = party._source;
    const update = tokenUpdate(prototypeToken, "prototypeToken.");
    if (retired(img)) update.img = PARTY_ICON;
    if (Object.keys(update).length) updates.push({ _id: party.id, ...update });
  }
  if (updates.length) await Actor.implementation.updateDocuments(updates);
  // Party tokens already on a scene keep their own texture.
  for (const scene of game.scenes) {
    const tokenUpdates = scene.tokens
      .filter(token => token.actor?.type === "party")
      .map(token => ({ _id: token.id, ...tokenUpdate(token._source) }))
      .filter(update => Object.keys(update).length > 1);
    if (tokenUpdates.length) await scene.updateEmbeddedDocuments("Token", tokenUpdates);
  }
}

/**
 * The Party a user opens: a GM the first, a player the first with a character of theirs.
 * @param {User} [user]
 * @returns {Actor|null}
 */
export function findParty(user = game.user) {
  const all = parties();
  if (user.isGM) return all[0] ?? null;
  const owned = party =>
    party.system.members.some(id => game.actors.get(id)?.testUserPermission(user, "OWNER"));
  return all.find(owned) ?? null;
}

/**
 * Open a Party's sheet.
 * @param {object} [options]
 * @param {string} [options.tab]      The tab to show.
 * @param {Actor} [options.party]     Which Party; the user's by default.
 * @returns {Promise<void>}
 */
export async function openParty({ tab, party } = {}) {
  party ??= findParty() ?? (game.user.isGM ? await ensureParty() : null);
  if (!party) return ui.notifications.warn("CYPHER.PartySheet.NoParty", { localize: true });
  await party.sheet.render({ force: true });
  if (tab) party.sheet.changeTab(tab, "primary", { force: true });
}

/**
 * Take a deleted character out of every Party. Run by the active GM.
 * @param {Actor} actor
 * @returns {Promise<void>}
 */
export async function dropFromParties(actor) {
  if (actor.type !== "character" || !game.users.activeGM?.isSelf) return;
  for (const party of parties()) {
    const { members, done } = party.system;
    if (!members.includes(actor.id) && !done.includes(actor.id)) continue;
    await party.update({
      "system.members": members.filter(id => id !== actor.id),
      "system.done": done.filter(id => id !== actor.id)
    });
  }
}

/**
 * Place a Party's members on the viewed scene, around a point: one token each from its prototype, members
 * already on the scene skipped. Shift skips snapping and Alt hides the tokens, as core.
 * @param {Actor} party
 * @param {{x: number, y: number, elevation?: number}} point  The point, in canvas coordinates.
 * @param {DragEvent|PointerEvent} event
 * @param {Actor[]} [actors]  The members to place; all of them when omitted.
 * @returns {Promise<TokenDocument[]>}
 */
export async function placeParty(party, point, event, actors) {
  const scene = canvas.scene;
  if (!scene || !canvas.dimensions.rect.contains(point.x, point.y)) return [];
  const characters = game.actors.filter(actor => actor.type === "character");
  const members = actors ?? partyMembers(characters, party.system.members);
  const onScene = members.filter(actor => scene.tokens.some(token => token.actorId === actor.id));
  const toPlace = members.filter(actor => !onScene.includes(actor));
  const names = list => game.i18n.getListFormatter().format(list.map(actor => actor.name));
  if (onScene.length)
    ui.notifications.info("CYPHER.PartySheet.PlaceSkipped", { format: { names: names(onScene) } });
  if (!toPlace.length) {
    if (!onScene.length) ui.notifications.warn("CYPHER.PartySheet.PlaceNone", { localize: true });
    return [];
  }

  // Cells are grid offsets from the drop cell; a gridless scene steps by the grid size from the point itself.
  const { grid } = canvas;
  const origin = grid.isGridless ? null : grid.getOffset(point);
  const cellOf = center =>
    origin
      ? (({ i, j }) => ({ col: j - origin.j, row: i - origin.i }))(grid.getOffset(center))
      : {
          col: Math.round((center.x - point.x) / grid.size),
          row: Math.round((center.y - point.y) / grid.size)
        };
  const centerOf = ({ col, row }) =>
    origin
      ? grid.getCenterPoint({ i: origin.i + row, j: origin.j + col })
      : { x: point.x + col * grid.size, y: point.y + row * grid.size };
  const occupied = scene.tokens.map(token => cellOf(token.getCenterPoint()));
  const centers = partyDropCells(Infinity, occupied)
    .map(centerOf)
    .filter(center => canvas.dimensions.rect.contains(center.x, center.y));

  const sort = Math.max(canvas.tokens.getMaxSort() + 1, 0);
  const data = [];
  for (const [index, actor] of toPlace.entries()) {
    const center = centers[index];
    if (!center) break;
    const token = await actor.getTokenDocument(
      { hidden: event.altKey, sort: sort + index },
      { parent: scene }
    );
    const position = CONFIG.Token.objectClass._getDropActorPosition(
      token,
      { ...center, elevation: point.elevation },
      { snap: !event.shiftKey }
    );
    token.updateSource(position);
    data.push(token.toObject());
  }
  canvas.tokens.activate();
  return scene.createEmbeddedDocuments("Token", data);
}

/**
 * The middle of the viewed scene, where the Party sheet's Place on scene button puts the tokens: the centre
 * of the view, or of the scene when the view is off it.
 * @returns {{x: number, y: number}|null}  Null when no scene is viewed.
 */
export function viewCenter() {
  if (!canvas.ready || !canvas.scene) return null;
  const { x, y } = canvas.stage.pivot;
  const { sceneRect } = canvas.dimensions;
  if (sceneRect.contains(x, y)) return { x, y };
  return { x: sceneRect.x + sceneRect.width / 2, y: sceneRect.y + sceneRect.height / 2 };
}
