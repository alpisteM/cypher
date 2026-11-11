/**
 * Pure NPC stat-block helpers. No Foundry globals: covered by unit tests.
 */

/** Highest level whose default wound is minor (GM p. 156). */
const MINOR_UP_TO = 3;
/** Highest level whose default wound is moderate (GM p. 156). */
const MODERATE_UP_TO = 7;
/** Health per level for a standard NPC. */
const HEALTH_PER_LEVEL = 3;

/**
 * The wound an NPC of a level inflicts by default: 1–3 minor, 4–7 moderate, 8+ major (GM p. 156).
 * Level 0 also gives minor.
 * @param {number} level
 * @returns {"minor"|"moderate"|"major"}
 */
export function defaultWound(level) {
  if (level <= MINOR_UP_TO) return "minor";
  if (level <= MODERATE_UP_TO) return "moderate";
  return "major";
}

/**
 * The difficulty to defend against an attack: its own level, or the NPC's when it has none (GM p. 156).
 * @param {{level?: number}} attack
 * @param {number} npcLevel
 * @returns {number}
 */
export function attackDifficulty(attack, npcLevel) {
  return attack?.level || npcLevel;
}

/**
 * The usual health of an NPC: level × 3 (GM p. 70). Never applied on its own.
 * @param {number} level
 * @returns {number}
 */
export function defaultHealth(level) {
  return level * HEALTH_PER_LEVEL;
}

/**
 * Whether the core `dead` status should change after a health update (INT-23). Objects never get it.
 * @param {{before: number, after: number, object: boolean}} change
 * @returns {"add"|"remove"|null}
 */
export function deadStatusChange({ before, after, object }) {
  if (object) return null;
  if (before > 0 && after <= 0) return "add";
  if (before <= 0 && after > 0) return "remove";
  return null;
}
