/**
 * Which sources feed the compendium browser and how a caller narrows its list in choose mode.
 * Pure: no Foundry globals.
 */

/**
 * The Item compendia the browser reads: those the user can see and the GM has not switched off.
 * @template {{collection: string, documentName: string, visible: boolean}} P
 * @param {Iterable<P>} packs
 * @param {Iterable<string>} disabled  Collections switched off in the Content Sources setting.
 * @returns {P[]}
 */
export function visibleSources(packs, disabled) {
  const off = new Set(disabled);
  return [...packs].filter(pack => pack.documentName === "Item" && pack.visible && !off.has(pack.collection));
}

/**
 * @typedef {object} BrowserNarrowing
 * @property {Set<string>} [allow]  Keep only these UUIDs.
 * @property {Set<string>} [deny]   Drop entries with one of these UUIDs or names.
 * @property {(raw: object) => boolean} [filter]  Test on the index entry or world Item.
 * @property {(raw: object) => string} [hint]     Short text after the entry's name.
 */

/**
 * A caller's narrowing of a category's entries. Returns new entry objects.
 * @template {{uuid: string, name: string, raw: object}} E
 * @param {E[]} entries
 * @param {BrowserNarrowing} [narrowing]
 * @returns {E[]}
 */
export function narrowEntries(entries, { allow, deny, filter, hint } = {}) {
  return entries
    .filter(entry => !allow || allow.has(entry.uuid))
    .filter(entry => !deny || !(deny.has(entry.uuid) || deny.has(entry.name)))
    .filter(entry => !filter || filter(entry.raw))
    .map(entry => (hint ? { ...entry, hint: hint(entry.raw) } : { ...entry }));
}

/**
 * The allowed UUIDs no gathered entry has: items a caller names one by one (a focus's abilities)
 * that sit in a pack the browser doesn't read, so the browser loads them itself.
 * @param {{uuid: string}[]} entries
 * @param {Set<string>|undefined} allow
 * @returns {string[]}
 */
export function missingAllowed(entries, allow) {
  if (!allow) return [];
  const have = new Set(entries.map(entry => entry.uuid));
  return [...allow].filter(uuid => !have.has(uuid));
}
