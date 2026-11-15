/**
 * Pure helpers for what the canvas shows: the range category of a ruler distance, the Pool ring's
 * angles, a character's worst wound, the defeated transition and the scrolling text over tokens. No Foundry
 * globals: covered by unit tests.
 */
import { CYPHER } from "../config.mjs";

/** Range categories in order, nearest first. */
const RANGE_ORDER = ["immediate", "short", "long", "veryLong"];

/**
 * The Pool ring sits on the lower half of the token, so the top stays free for art that rises above the
 * dynamic token ring. Degrees clockwise from 12 o'clock; each Pool fills from the anchor the bar grows from.
 */
const RING_LAYOUT = Object.freeze({
  might: { start: 212, end: 264, anchor: "start" },
  speed: { start: 154, end: 206, anchor: "end" },
  intellect: { start: 96, end: 148, anchor: "end" }
});

/**
 * Which of the book's unit systems a scene's grid units are.
 * @param {string} units
 * @returns {"ft"|"m"|null}
 */
export function rangeUnitSystem(units) {
  if (typeof units !== "string") return null;
  const key = units.trim().toLowerCase().replace(/\.$/, "");
  for (const [system, names] of Object.entries(CYPHER.rangeUnits)) if (names.includes(key)) return system;
  return null;
}

/**
 * The range category of a measured distance (p. 296). Each limit is inclusive.
 * @param {number} distance
 * @param {string} units  The scene's grid units.
 * @returns {"immediate"|"short"|"long"|"veryLong"|"beyond"|null}  Null for other units or a bad distance.
 */
export function rangeCategory(distance, units) {
  const system = rangeUnitSystem(units);
  if (!system || !Number.isFinite(distance) || distance < 0) return null;
  const limits = CYPHER.rangeLimits[system];
  return RANGE_ORDER.find(category => distance <= limits[category]) ?? "beyond";
}

/**
 * The three Pool segments of the token ring, in degrees clockwise from 12 o'clock, all on the lower half:
 * Might on the left, Speed at the bottom, Intellect on the right. Each fills in proportion to value / max,
 * Might and Intellect upwards from the bottom, Speed from left to right.
 * @param {Record<string, {value: number, max: number}>} pools
 * @returns {{stat: string, start: number, end: number, origin: number, fillStart: number, fillEnd: number}[]}
 *   `origin` is the angle the fill grows from.
 */
export function poolRingSegments(pools) {
  return Object.entries(RING_LAYOUT).map(([stat, { start, end, anchor }]) => {
    const { value = 0, max = 0 } = pools?.[stat] ?? {};
    const ratio = max > 0 ? Math.min(Math.max(value / max, 0), 1) : 0;
    const filled = (end - start) * ratio;
    if (anchor === "start")
      return { stat, start, end, origin: start, fillStart: start, fillEnd: start + filled };
    return { stat, start, end, origin: end, fillStart: end - filled, fillEnd: end };
  });
}

/**
 * The most severe wound a character has taken.
 * @param {Record<string, {value: number}>} track
 * @returns {"major"|"moderate"|"minor"|null}
 */
export function worstWound(track) {
  return ["major", "moderate", "minor"].find(severity => track?.[severity]?.value > 0) ?? null;
}

/**
 * Store whether an actor was dead before an update. The options object is shared by every document of a
 * batch update, so the state is kept per actor id.
 * @param {object} options  The update options.
 * @param {string} id       The actor's id.
 * @param {boolean} dead
 * @returns {object}        The options.
 */
export function rememberDead(options, id, dead) {
  options.cypherWasDead ??= {};
  options.cypherWasDead[id] = !!dead;
  return options;
}

/**
 * What the defeated automation does after an update.
 * @param {boolean|undefined} wasDead  Before the update; anything but a boolean means unknown.
 * @param {boolean} isDead             After the update.
 * @returns {"mark"|"unmark"|null}
 */
export function defeatedChange(wasDead, isDead) {
  if (typeof wasDead !== "boolean" || wasDead === !!isDead) return null;
  return isDead ? "mark" : "unmark";
}

/** The values that make scrolling text, per actor type, in the order the lines go out. */
export const SCROLLING_KEYS = Object.freeze({
  character: Object.freeze(["might", "speed", "intellect", "minor", "moderate", "major"]),
  npc: Object.freeze(["health"])
});

/**
 * What a scrolling text key measures.
 * @param {string} key
 * @returns {"pool"|"wound"|"health"}
 */
export function scrollingKind(key) {
  if (key in CYPHER.stats) return "pool";
  if (key in CYPHER.wounds) return "wound";
  return "health";
}

/**
 * Whether an update may change a value that makes scrolling text.
 * @param {string} type     The actor type.
 * @param {object} changes  The update's changes, nested or with dotted keys.
 * @returns {boolean}
 */
export function shouldSnapshot(type, changes) {
  if (!(type in SCROLLING_KEYS)) return false;
  return Object.keys(changes ?? {}).some(key => key === "system" || key.startsWith("system."));
}

/**
 * The values that make scrolling text, read from an actor's system data.
 * @param {string} type    The actor type.
 * @param {object} system  The actor's system data.
 * @returns {object|null}  Key → number, or null for a type with no scrolling text.
 */
export function scrollingSnapshot(type, system) {
  const keys = SCROLLING_KEYS[type];
  if (!keys) return null;
  const read = key => {
    const kind = scrollingKind(key);
    const value =
      kind === "pool"
        ? system?.pools?.[key]?.value
        : kind === "wound"
          ? system?.wounds?.[key]?.value
          : system?.health?.value;
    return Number.isFinite(value) ? value : 0;
  };
  return Object.fromEntries(keys.map(key => [key, read(key)]));
}

/**
 * Where a scrolling text value is stored on the actor.
 * @param {string} key
 * @returns {string[]}  The path's parts, from the actor.
 */
function scrollingPath(key) {
  const kind = scrollingKind(key);
  if (kind === "pool") return ["system", "pools", key, "value"];
  if (kind === "wound") return ["system", "wounds", key, "value"];
  return ["system", "health", "value"];
}

/**
 * Store an actor's scrolling text values before an update. The options object is shared by every document of
 * a batch update, so the values are kept per actor id.
 * @param {object} options        The update options.
 * @param {string} id             The actor's id.
 * @param {object|null} snapshot  From {@link scrollingSnapshot}; null stores nothing.
 * @returns {object}              The options.
 */
export function rememberScrolling(options, id, snapshot) {
  if (!snapshot) return options;
  options.cypherOldValues ??= {};
  options.cypherOldValues[id] = snapshot;
  return options;
}

/**
 * The changes an update made, one per value, in the order of the snapshot.
 * @param {object|undefined} before  The snapshot before the update; anything else means unknown.
 * @param {object|null} after        The snapshot after the update.
 * @param {object} [changed]         The update's (expanded) changes: when given, only the values it sets count,
 *                                   so a change another client made meanwhile isn't shown twice.
 * @returns {{key: string, kind: string, delta: number}[]}
 */
export function scrollingChanges(before, after, changed) {
  if (!before || !after) return [];
  return Object.keys(after)
    .filter(key => !changed || scrollingPath(key).reduce((node, part) => node?.[part], changed) !== undefined)
    .filter(key => typeof before[key] === "number" && after[key] !== before[key])
    .map(key => ({ key, kind: scrollingKind(key), delta: after[key] - before[key] }));
}

/**
 * When each line of an update goes out on one token: one after the other, and after any line still queued on
 * that token by an earlier update (a roll-over can take a Pool and a wound in two updates).
 * @param {number} now       The current time (ms).
 * @param {number} nextFree  When the token's queue is free (ms); 0 if nothing was queued.
 * @param {number} count     How many lines.
 * @param {number} delay     Time between lines (ms).
 * @returns {{delays: number[], nextFree: number}}  Delay of each line from now, and the queue's new end.
 */
export function scrollingDelays(now, nextFree, count, delay) {
  const start = Math.max(now, nextFree);
  const delays = Array.from({ length: count }, (_, index) => start - now + index * delay);
  return { delays, nextFree: start + count * delay };
}

/** A copy of core `CONST.TOKEN_DISPLAY_MODES`, so this module stays free of Foundry globals. */
export const DISPLAY_MODES = Object.freeze({
  NONE: 0,
  CONTROL: 10,
  OWNER_HOVER: 20,
  HOVER: 30,
  OWNER: 40,
  ALWAYS: 50
});

/**
 * Whether this client shows scrolling text on a token. It follows the token's Display Bars option, with the
 * hover modes counted as shown (the text is gone before anyone could hover) and Control read as Owner.
 * @param {object} token
 * @param {number} token.mode       The token's `displayBars`.
 * @param {boolean} token.owner     Whether this user owns the token (the GM always does).
 * @param {boolean} token.visible   Whether this client sees the token.
 * @param {boolean} token.secret    Whether the token is secret.
 * @returns {boolean}
 */
export function scrollingVisible({ mode, owner, visible, secret }) {
  if (!visible || secret) return false;
  switch (mode) {
    case DISPLAY_MODES.ALWAYS:
    case DISPLAY_MODES.HOVER:
      return true;
    case DISPLAY_MODES.OWNER:
    case DISPLAY_MODES.OWNER_HOVER:
    case DISPLAY_MODES.CONTROL:
      return !!owner;
    default:
      return false;
  }
}

/**
 * Where the members of a dropped Party go: the drop cell first, then the nearest free cells by distance, ties
 * clockwise from the top. Cells are offsets from the drop cell in grid steps.
 * @param {number} count                             How many tokens to place.
 * @param {{col: number, row: number}[]} [occupied]  Cells already holding a token.
 * @param {number} [maxRadius]                       How far out to look, in cells.
 * @returns {{col: number, row: number}[]}  At most `count` cells; fewer when the area is full.
 */
export function partyDropCells(count, occupied = [], maxRadius = 10) {
  if (!(count > 0)) return [];
  const taken = new Set(occupied.map(({ col, row }) => `${col},${row}`));
  const clockwise = (col, row) => {
    const angle = Math.atan2(col, -row);
    return angle < 0 ? angle + 2 * Math.PI : angle;
  };
  const cells = [];
  for (let row = -maxRadius; row <= maxRadius; row++)
    for (let col = -maxRadius; col <= maxRadius; col++)
      if (!taken.has(`${col},${row}`) && col * col + row * row <= maxRadius * maxRadius)
        cells.push({ col, row, distance: col * col + row * row, angle: clockwise(col, row) });
  cells.sort((a, b) => a.distance - b.distance || a.angle - b.angle);
  return cells.slice(0, count).map(({ col, row }) => ({ col, row }));
}
