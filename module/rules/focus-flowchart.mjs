/**
 * Focus flowcharts (p. 315): from tier 2 on, a focus ability is of the character's tier or lower and
 * connected by a line on the focus's flowchart to an ability the character already has. Pure: no
 * Foundry globals.
 *
 * An entry is one row of a focus's `system.abilities`: {uuid, tier, links?, requires?, column?}.
 */

/** @typedef {"held"|"available"|"unlinked"|"locked"} FlowchartState */

/** Highest stored `column` (half-columns: 0, 2, 4 = left, centre, right; 1, 3 = between). */
export const MAX_COLUMN = 4;

/** Tracks of the flowchart grid: a box of a row of up to three spans 4 (a third). */
export const GRID_TRACKS = 12;

/** Boxes that fit a row at their stored columns; a fuller row is shared out evenly. */
const ROW_SLOTS = 3;

/** Slots a box without a stored column takes, in order: left, centre, right, then between. */
const DEFAULT_SLOTS = [0, 2, 4, 1, 3];

/**
 * Whether a focus has a flowchart: any of its entries has links.
 * @param {{links?: string[]}[]} entries
 * @returns {boolean}
 */
export function hasFlowchart(entries) {
  return entries.some(entry => entry.links?.length > 0);
}

/**
 * The state of every entry for one character.
 * - held: the character has it;
 * - locked: above the tier limit (`maxTier`, INT-25 included);
 * - available: tier 1, or linked to a held ability, and every `requires` ability held;
 * - unlinked: everything else.
 * A focus without a flowchart offers every entry within the tier limit. A switched-to focus starts
 * its chain from tier 1, which is always available (INT-36).
 * @param {{uuid: string, tier: number, links?: string[], requires?: string[]}[]} entries
 * @param {Set<string>} held  Entry UUIDs the character has.
 * @param {number} maxTier
 * @returns {Map<string, FlowchartState>}
 */
export function flowchartStates(entries, held, maxTier) {
  const chart = hasFlowchart(entries);
  const states = new Map();
  for (const entry of entries) {
    let state;
    if (held.has(entry.uuid)) state = "held";
    else if (entry.tier > maxTier) state = "locked";
    else if (!chart) state = "available";
    else {
      const linked = entry.tier <= 1 || (entry.links ?? []).some(uuid => held.has(uuid));
      const required = (entry.requires ?? []).every(uuid => held.has(uuid));
      state = linked && required ? "available" : "unlinked";
    }
    states.set(entry.uuid, state);
  }
  return states;
}

/**
 * The entries a character holds: an owned ability made from the entry (its compendium source) or,
 * failing that, with the entry's name.
 * @param {{uuid: string}[]} entries
 * @param {{name: string, source?: string|null}[]} owned  The character's abilities.
 * @param {(uuid: string) => string|undefined} nameOf     An entry's ability name, when known.
 * @returns {Set<string>}
 */
export function heldEntries(entries, owned, nameOf) {
  const sources = new Set(owned.map(item => item.source).filter(Boolean));
  const names = new Set(owned.map(item => item.name));
  const held = new Set();
  for (const { uuid } of entries) {
    const name = nameOf(uuid);
    if (sources.has(uuid) || (name !== undefined && names.has(name))) held.add(uuid);
  }
  return held;
}

/**
 * Grid position of every entry: its tier row and its column (0–4, half-columns). An entry without a
 * column takes the first free default slot of its row.
 * @param {{uuid: string, tier: number, column?: number|null}[]} entries
 * @returns {{uuid: string, tier: number, column: number}[]}  In the entries' order.
 */
export function flowchartLayout(entries) {
  const taken = new Map();
  const take = (tier, column) => taken.set(tier, new Set([...(taken.get(tier) ?? []), column]));
  for (const entry of entries) if (Number.isInteger(entry.column)) take(entry.tier, entry.column);
  const slots = entries.map(({ uuid, tier, column }) => {
    if (Number.isInteger(column)) return { uuid, tier, column: Math.min(Math.max(column, 0), MAX_COLUMN) };
    const used = taken.get(tier) ?? new Set();
    const slot = DEFAULT_SLOTS.find(s => !used.has(s)) ?? 0;
    take(tier, slot);
    return { uuid, tier, column: slot };
  });
  return gridPlaces(slots);
}

/**
 * Grid tracks of each box: a row of up to three keeps its half-column slots (a third of the width
 * each); a fuller row (a tier with four abilities) is shared out evenly, left to right by slot, then
 * in the entries' order.
 * @param {{uuid: string, tier: number, column: number}[]} slots
 * @returns {{uuid: string, tier: number, column: number, track: number, span: number}[]}
 *   `track` is the first of the GRID_TRACKS tracks (0-based), `span` how many the box covers.
 */
function gridPlaces(slots) {
  const rows = new Map();
  slots.forEach((slot, index) => rows.set(slot.tier, [...(rows.get(slot.tier) ?? []), index]));
  const places = slots.map(slot => ({ ...slot, track: slot.column * 2, span: GRID_TRACKS / ROW_SLOTS }));
  for (const indexes of rows.values()) {
    if (indexes.length <= ROW_SLOTS) continue;
    indexes.sort((a, b) => slots[a].column - slots[b].column || a - b);
    const span = Math.floor(GRID_TRACKS / indexes.length);
    indexes.forEach((index, position) => {
      places[index].track = Math.round((position * GRID_TRACKS) / indexes.length);
      places[index].span = span;
    });
  }
  return places;
}
