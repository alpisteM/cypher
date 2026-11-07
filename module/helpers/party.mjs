import { cypherSpace } from "../rules/cypher.mjs";
import { ringPercent } from "./display.mjs";

/**
 * Pure helpers for the Party Sheet. No Foundry globals: covered by unit tests.
 */

/** XP at which the GM may ask the player to buy an advancement (p. 314). */
const FORCE_ADVANCEMENT_XP = 10;

/** The system's flag scope. */
const SYSTEM_FLAGS = "cypher";

/**
 * Players' characters first, then by name.
 * @param {{name: string, hasPlayerOwner: boolean}} a
 * @param {{name: string, hasPlayerOwner: boolean}} b
 * @returns {number}
 */
function byPlayerThenName(a, b) {
  return b.hasPlayerOwner - a.hasPlayerOwner || a.name.localeCompare(b.name);
}

/**
 * The characters a Party lists.
 * @param {object[]} actors       Characters, with id, name and hasPlayerOwner.
 * @param {string[]} memberIds    The Party's members.
 * @returns {object[]}
 */
export function partyMembers(actors, memberIds) {
  const members = new Set(memberIds);
  return actors.filter(actor => members.has(actor.id)).toSorted(byPlayerThenName);
}

/**
 * The players' characters who aren't members of a Party, by name.
 * @param {object[]} actors       Characters, with id, name and hasPlayerOwner.
 * @param {string[]} memberIds    The Party's members.
 * @returns {object[]}
 */
export function nonMembers(actors, memberIds) {
  const members = new Set(memberIds);
  return actors
    .filter(actor => actor.hasPlayerOwner && !members.has(actor.id))
    .toSorted((a, b) => a.name.localeCompare(b.name));
}

/**
 * A character's condition in one word, for those who don't see the numbers.
 * @param {{dead: boolean, hindrance: number, wounds: Record<string, {value: number}>}} system
 * @returns {"dead"|"hindered"|"wounded"|"unhurt"}
 */
export function partyCondition({ dead, hindrance, wounds }) {
  if (dead) return "dead";
  if (hindrance > 0) return "hindered";
  return Object.values(wounds).some(wound => wound.value > 0) ? "wounded" : "unhurt";
}

/**
 * The marked characters still listed, so nothing acts on someone out of sight.
 * @param {Set<string>} marked
 * @param {string[]} listedIds
 * @returns {Set<string>}
 */
export function keepListed(marked, listedIds) {
  const listed = new Set(listedIds);
  return new Set([...marked].filter(id => listed.has(id)));
}

/**
 * Who an item can go to. A cypher counts against the limit (p. 253): each choice says if it would go
 * over, and the first with room starts selected.
 * @param {{id: string, name: string, count: number, limit: number}[]} characters
 * @param {object} [options]
 * @param {boolean} [options.isCypher]
 * @returns {object[]}
 */
export function giveChoices(characters, { isCypher = false } = {}) {
  const choices = characters.map(character => ({
    ...character,
    over: isCypher && cypherSpace(character.count + 1, character.limit).over
  }));
  const selected = choices.find(choice => !choice.over) ?? choices[0];
  return choices.map(choice => ({ ...choice, selected: choice === selected }));
}

/**
 * Add a character to those interested in an award, or take them off if already there.
 * @param {string[]} interested
 * @param {string} actorId
 * @returns {string[]}
 */
export function toggleInterest(interested, actorId) {
  return interested.includes(actorId) ? interested.filter(id => id !== actorId) : [...interested, actorId];
}

/**
 * Who the GM is waiting on while items are revealed: nobody with nothing up, and never a character with no player, who
 * can't say they're done.
 * @param {{name: string, id: string, hasPlayerOwner: boolean}[]} members
 * @param {string[]} done       Ids of those who finished choosing.
 * @param {boolean} anyClaims   Whether anything is up for claims.
 * @returns {{name: string, done: boolean}[]}
 */
export function claimsStrip(members, done, anyClaims) {
  if (!anyClaims) return [];
  return members
    .filter(actor => actor.hasPlayerOwner)
    .map(actor => ({ name: actor.name, done: done.includes(actor.id) }));
}

/**
 * How many boxes wide the Wounds column is: the longest track listed, so it takes no more than it needs.
 * The book sets no maximum; 9 is the widest build found in it (minor: 3 core, 3 type, 1 species, 1 genre
 * ability, 1 focus), and anything longer wraps.
 * @param {{wounds?: {boxes: boolean[]}[]}[]} rows
 * @returns {number}
 */
export function woundColumnBoxes(rows) {
  const lengths = rows.flatMap(row => row.wounds ?? []).map(wound => wound.boxes.length);
  return Math.min(Math.max(0, ...lengths), 9);
}

/**
 * What a character's row shows.
 * @param {object} data
 * @param {object} data.system          The character's system data.
 * @param {number} data.cypherCount     Cyphers carried.
 * @param {object} keys
 * @param {string[]} keys.stats
 * @param {string[]} keys.wounds
 * @param {string[]} keys.recoveries
 * @returns {{pools: object[], wounds: object[], recoveries: object[], cyphers: object, xp: object, tag: object|null}}
 */
export function partyRow({ system, cypherCount }, { stats, wounds, recoveries }) {
  const { count, limit, over } = cypherSpace(cypherCount, system.cypherLimit);
  let tag = null;
  if (system.dead) tag = { key: "dead" };
  else if (system.hindrance > 0) tag = { key: "hindered", steps: system.hindrance };
  return {
    pools: stats.map(key => {
      const { value, max } = system.pools[key];
      return { key, value, max, percent: ringPercent(value, max) };
    }),
    wounds: wounds.map(key => {
      const { value, max } = system.wounds[key];
      return { key, value, max, boxes: Array.from({ length: max }, (_, index) => index < value) };
    }),
    recoveries: recoveries.map(key => ({ key, used: system.recoveries[key] })),
    cyphers: { count, limit, over },
    xp: { value: system.xp, forceAdvancement: system.xp >= FORCE_ADVANCEMENT_XP },
    tag
  };
}

/**
 * @typedef {object} Award
 * @property {"hidden"|"claims"} state
 * @property {string|null} table      UUID of the table it came from.
 * @property {string[]} interested    Ids of the characters asking for it.
 * @property {string|null} winner     The character chosen by the GM's pick, a roll or Assign.
 */

/**
 * An award with only the characters still in the party, so a deleted or removed one counts for nothing.
 * @param {Award} award
 * @param {string[]} memberIds
 * @returns {Award}
 */
export function liveAward(award, memberIds) {
  const members = new Set(memberIds);
  return {
    ...award,
    interested: award.interested.filter(id => members.has(id)),
    winner: members.has(award.winner) ? award.winner : null
  };
}

/**
 * Who gets an award: the stored winner while still interested, else a sole asker.
 * @param {Award} award
 * @returns {string|null}
 */
export function awardWinner({ interested, winner }) {
  if (interested.includes(winner)) return winner;
  return interested.length === 1 ? interested[0] : null;
}

/**
 * @param {Award} award
 * @returns {"won"|"tie"|"nobody"}
 */
export function awardState(award) {
  if (awardWinner(award)) return "won";
  return award.interested.length ? "tie" : "nobody";
}

/**
 * A character asks for an award, or backs out. A stored winner who backs out stops being the winner.
 * @param {Award} award
 * @param {string} actorId
 * @returns {Award}
 */
export function applyClaim(award, actorId) {
  const interested = toggleInterest(award.interested, actorId);
  return { ...award, interested, winner: interested.includes(award.winner) ? award.winner : null };
}

/**
 * What the Award button does to the revealed rows. Rows with nobody asking count as actionable, so the
 * button can clear them even when no item is delivered.
 * @param {{id: string, award: Award}[]} rows   Already through liveAward.
 * @returns {{award: {id: string, winner: string}[], back: string[], stay: string[], actionable: boolean}}
 */
export function awardOutcome(rows) {
  const outcome = { award: [], back: [], stay: [], actionable: false };
  for (const { id, award } of rows) {
    const state = awardState(award);
    if (state === "won") outcome.award.push({ id, winner: awardWinner(award) });
    else if (state === "nobody") outcome.back.push(id);
    else outcome.stay.push(id);
  }
  outcome.actionable = outcome.award.length + outcome.back.length > 0;
  return outcome;
}

/**
 * Settle a tie: everyone rolls, and those tied for the highest roll again until one is left.
 * @param {string[]} candidates
 * @param {() => number|Promise<number>} rollD20
 * @returns {Promise<{winner: string, rounds: {id: string, total: number}[][]}>}
 */
export async function rollOff(candidates, rollD20) {
  const rounds = [];
  let remaining = candidates;
  while (remaining.length > 1) {
    const round = [];
    for (const id of remaining) round.push({ id, total: await rollD20() });
    rounds.push(round);
    const highest = Math.max(...round.map(entry => entry.total));
    remaining = round.filter(entry => entry.total === highest).map(entry => entry.id);
  }
  return { winner: remaining[0], rounds };
}

/**
 * An award's item as data for the character who gets it.
 * @param {object} data   The item's data on the Party.
 * @returns {object}
 */
export function awardItemData({ _id, ...data }) {
  const own = { ...data.flags?.[SYSTEM_FLAGS] };
  delete own.award;
  return { ...data, flags: { ...data.flags, [SYSTEM_FLAGS]: own } };
}
