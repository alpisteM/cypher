/**
 * Finding, creating and opening the Party actor. The world keeps one unless the GM makes more.
 */
import { PARTY_ICON, RETIRED_PARTY_ICONS } from "../rules/item-icons.mjs";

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
    ownership: { default: CONST.DOCUMENT_OWNERSHIP_LEVELS.OBSERVER },
    system: { members: characters.map(actor => actor.id) }
  });
}

/** A Party still showing the old default image gets the current one; a chosen image is kept. */
export async function migratePartyIcon() {
  if (!game.user.isActiveGM) return;
  const updates = parties()
    .filter(party => RETIRED_PARTY_ICONS.includes(party._source.img))
    .map(party => ({ _id: party.id, img: PARTY_ICON }));
  if (updates.length) await Actor.implementation.updateDocuments(updates);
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
