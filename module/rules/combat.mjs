/**
 * Pure combat helpers: defense rolls, damage to NPCs and objects. No Foundry globals: covered by unit tests.
 */
import { SEVERITIES, takeWounds } from "./wounds.mjs";

/**
 * Wound taken after a defense roll. A failed defense takes the full wound; a successful dodge avoids it;
 * a successful block reduces it one step (a minor wound becomes none).
 * @param {string} severity  Severity of the incoming wound.
 * @param {"block"|"dodge"} defense
 * @param {boolean} success
 * @returns {string|null}
 */
export function woundAfterDefense(severity, defense, success) {
  const index = SEVERITIES.indexOf(severity);
  if (index < 0) throw new Error(`Unknown wound severity: ${severity}`);
  if (!success) return severity;
  if (defense === "dodge") return null;
  return index > 0 ? SEVERITIES[index - 1] : null;
}

/**
 * The skill that starts chosen on a defense roll: the one marked with that kind of defense, or the
 * highest level if several are (INT-22).
 * @template {{system: {defense: string, steps: number}}} Skill
 * @param {Skill[]} skills
 * @param {string} kind  "block", "dodge" or a stat, for a stat defense.
 * @returns {Skill|null}
 */
export function defenseSkill(skills, kind) {
  return skills
    .filter(skill => skill.system.defense === kind)
    .reduce((best, skill) => (!best || skill.system.steps > best.system.steps ? skill : best), null);
}

/**
 * How a defense turned out, comparing the incoming wound with the one that got through.
 * An attack with no wound (only Pool damage) is avoided on success and taken on failure.
 * @param {string|null} severity  Severity of the incoming wound, or null if the attack has none.
 * @param {string|null} wound     Result of `woundAfterDefense`.
 * @param {boolean} [success]     Whether the defense roll succeeded (used when there is no wound).
 * @returns {"avoided"|"reduced"|"taken"}
 */
export function defenseOutcome(severity, wound, success) {
  if (!severity) return success ? "avoided" : "taken";
  if (!wound) return "avoided";
  return wound === severity ? "taken" : "reduced";
}

/**
 * Damage to an NPC. Armor reduces physical damage; mental and armor-piercing attacks ignore it.
 * @param {number} health
 * @param {number} damage
 * @param {object} [options]
 * @param {number} [options.armor=0]
 * @param {boolean} [options.ignoreArmor=false]
 * @returns {{health: number, taken: number, defeated: boolean}}
 */
export function damageNPC(health, damage, { armor = 0, ignoreArmor = false } = {}) {
  const taken = Math.max(damage - (ignoreArmor ? 0 : Math.max(armor, 0)), 0);
  const value = health - taken;
  return { health: Math.max(value, 0), taken, defeated: value <= 0 };
}

/**
 * Damage to an object, whose level acts as both Armor and health. Damage that gets through
 * reduces its level; at 0 it is broken, and further damage equal to its original level destroys it.
 * @param {object} object
 * @param {number} object.level          Current level.
 * @param {number} object.originalLevel
 * @param {number} [object.excess=0]     Damage taken while already at level 0.
 * @param {number} damage
 * @returns {{level: number, originalLevel: number, excess: number, broken: boolean, destroyed: boolean}}
 */
export function damageObject({ level, originalLevel, excess = 0 }, damage) {
  // Armor equals the level the object had before this hit.
  const through = Math.max(damage - level, 0);
  let newLevel = level;
  let newExcess = excess;
  if (level > 0) newLevel = Math.max(level - through, 0);
  else newExcess += Math.max(damage, 0);
  return {
    level: newLevel,
    originalLevel,
    excess: newExcess,
    broken: newLevel === 0,
    destroyed: newLevel === 0 && newExcess >= originalLevel
  };
}

/**
 * Whether a shield's wound track is still usable: a shield is broken once its last major box is filled.
 * @param {object} track  `{minor, moderate, major}`, each `{value, max}`.
 * @returns {boolean}
 */
export function canShieldBlock(track) {
  return !(track.major.max > 0 && track.major.value >= track.major.max);
}

/**
 * A shield absorbs a wound of the given severity (rolling over like a character's track).
 * @param {object} track
 * @param {string} severity
 * @returns {{track: object, broken: boolean}}
 */
export function shieldTakesWound(track, severity) {
  const result = takeWounds(track, severity);
  return { track: result, broken: !canShieldBlock(result) };
}

/**
 * Who an attack's damage goes to: the targets stored on the card when it was rolled, otherwise
 * whatever is selected now.
 * @param {string[]} [stored]    Token UUIDs saved with the task.
 * @param {string[]} [selected]  Token UUIDs selected now.
 * @returns {string[]}
 */
export function resolveTargets(stored, selected) {
  return stored?.length ? [...stored] : [...(selected ?? [])];
}

/** Where each action timing puts a combatant in the round (p. 298–299): First actions, the rest, Last actions. */
const TIMING_GROUPS = { first: 0, normal: 1, last: 2 };

/**
 * A combatant's action timing this round. A mark only counts in the round it was made, so a new round
 * clears every mark without writing to anyone's combatant.
 * @param {{action?: string, round?: number}|null|undefined} timing  The stored mark.
 * @param {number} round  The combat's current round.
 * @returns {"first"|"normal"|"last"}
 */
export function actionTiming(timing, round) {
  if (!timing || timing.round !== round) return "normal";
  return timing.action === "first" || timing.action === "last" ? timing.action : "normal";
}

/**
 * The timing after a click on the tracker's First or Last button: the clicked one, or Normal when it was
 * already marked (a second click removes the mark).
 * @param {"first"|"normal"|"last"} timing  The current timing.
 * @param {"first"|"last"} clicked
 * @returns {"first"|"normal"|"last"}
 */
export function toggleActionTiming(timing, clicked) {
  return timing === clicked ? "normal" : clicked;
}

/**
 * Turn order: First actions, then the normal order, then Last actions; within each, initiative from high to
 * low (none rolled at the end), a PC before an NPC with the same number (INT-04), then by id.
 * @param {{initiative: number|null, pc: boolean, timing: string, id: string}} a
 * @param {{initiative: number|null, pc: boolean, timing: string, id: string}} b
 * @returns {number}
 */
export function compareTurns(a, b) {
  const group = turn => TIMING_GROUPS[turn.timing] ?? TIMING_GROUPS.normal;
  const initiative = turn => (Number.isFinite(turn.initiative) ? turn.initiative : -Infinity);
  const byInitiative = initiative(b) - initiative(a);
  return (
    group(a) - group(b) ||
    (Number.isNaN(byInitiative) ? 0 : byInitiative) ||
    Number(b.pc) - Number(a.pc) ||
    (a.id > b.id ? 1 : a.id < b.id ? -1 : 0)
  );
}
