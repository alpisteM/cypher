/**
 * Pure superhero helpers (Character Rulebook p. 126–137): rank, power shifts as task rows, Superheroics
 * (Effort limit per Pool, push, recovery bonus) and the limits of really impossible tasks. No Foundry
 * globals: covered by unit tests.
 */
import { CYPHER } from "../config.mjs";
import { isAttackRoll, ruleRow } from "./attack.mjs";

/**
 * @typedef {object} SuperheroData
 * @property {number} rank                 0 = not a superhero.
 * @property {string} pool                 The Superheroics Pool ("" when not chosen).
 * @property {Record<string, number>} shifts  Power shifts by category.
 * @property {{singleAttack: string, savant: string[], power: string}} targets
 */

/**
 * @typedef {object} RollContext
 * What a roll is, for the power shift rows.
 * @property {"attack"|"ability"|"skill"|"stat"|"defense"|"initiative"} kind
 * @property {string} stat
 * @property {"block"|"dodge"|null} [defense]
 * @property {boolean} [melee]     A weapon attack at Immediate range.
 * @property {boolean} [attack]    An ability that attacks.
 * @property {boolean} [noDamage]  An ability's attack that deals no damage.
 * @property {string} [itemName]   The weapon or ability rolled.
 * @property {string} [skillName]  The skill chosen when the roll starts.
 */

/**
 * Whether a character uses Superheroics: a rank and a chosen Pool.
 * @param {SuperheroData} [superhero]
 * @returns {boolean}
 */
function hasSuperheroics(superhero) {
  return (superhero?.rank ?? 0) > 0 && !!superhero.pool;
}

/**
 * The limits of one roll: the maximum difficulty (15 with really impossible tasks, p. 137) and, for the
 * Superheroics Pool, Effort + rank with the 6-level ceiling lifted to that number (p. 130).
 * @param {object} options
 * @param {boolean} [options.reallyImpossible=false]
 * @param {number} options.effort            The character's Effort score.
 * @param {SuperheroData} [options.superhero]
 * @param {string} options.stat              The Pool the task uses.
 * @returns {{maxDifficulty: number, maxEffort: number, effort: number, superheroics: boolean}}
 */
export function taskLimits({ reallyImpossible = false, effort, superhero, stat }) {
  // INT-30: the ceiling is the larger of 6 and Effort + rank.
  const { limits } = CYPHER;
  const maxDifficulty = reallyImpossible ? limits.reallyImpossible : limits.maxDifficulty;
  const superheroics = hasSuperheroics(superhero) && superhero.pool === stat;
  if (!superheroics) return { maxDifficulty, maxEffort: limits.maxEffort, effort, superheroics };
  const raised = effort + superhero.rank;
  return { maxDifficulty, maxEffort: Math.max(limits.maxEffort, raised), effort: raised, superheroics };
}

/**
 * Whether a task in this Pool can be pushed for two free levels of Effort (p. 130).
 * @param {SuperheroData} [superhero]
 * @param {string} stat
 * @returns {boolean}
 */
export function canPush(superhero, stat) {
  return hasSuperheroics(superhero) && superhero.pool === stat;
}

/**
 * Whether the push's moderate wound becomes a major one: the moderate track is already full.
 * @param {{moderate: {value: number, max: number}}} wounds
 * @returns {boolean}
 */
export function pushRollsOver(wounds) {
  return wounds.moderate.value >= wounds.moderate.max;
}

/**
 * All the power shifts a character has.
 * @param {Record<string, number>} shifts
 * @returns {number}
 */
export function shiftTotal(shifts = {}) {
  return Object.values(shifts).reduce((sum, count) => sum + (Number(count) || 0), 0);
}

/**
 * Warnings about power shifts (never blocks): a total that differs from the rank's number (the GM may
 * change it, p. 127) and categories with more than 3 shifts.
 * @param {Record<string, number>} shifts
 * @param {number} rank
 * @returns {Array<{key: "count"|"category", data: object}>}
 */
export function shiftWarnings(shifts = {}, rank = 0) {
  if (!(rank > 0)) return [];
  const { shiftsByRank, maxShiftsPerCategory } = CYPHER.superhero;
  const warnings = [];
  const count = shiftTotal(shifts);
  const expected = shiftsByRank[rank];
  if (expected !== undefined && count !== expected)
    warnings.push({ key: "count", data: { count, expected } });
  for (const [category, value] of Object.entries(shifts)) {
    if (value > maxShiftsPerCategory) warnings.push({ key: "category", data: { category } });
  }
  return warnings;
}

/**
 * The Pool chosen for each Pool choice of a type, with the Superheroics points sent to the Superheroics
 * Pool (asked once, p. 130).
 * @param {Array<{superheroics?: boolean}>} poolChoices
 * @param {string[]} chosen
 * @param {string} pool  The Superheroics Pool, or "".
 * @returns {Array<string|undefined>}
 */
export function superheroicsChoices(poolChoices = [], chosen = [], pool = "") {
  return poolChoices.map((entry, index) => (entry.superheroics && pool ? pool : chosen[index]));
}

/**
 * The Superheroics bonus to a recovery roll: rank points, only into the Superheroics Pool; what does not
 * fit is lost (p. 130).
 * @param {Record<string, {value: number, max: number}>} pools
 * @param {SuperheroData} [superhero]
 * @returns {{stat: string, points: number, restored: number, lost: number, pools: object}|null}
 */
export function superheroicsRecovery(pools, superhero) {
  // INT-31: placed before the roll's points.
  if (!hasSuperheroics(superhero) || !pools[superhero.pool]) return null;
  const stat = superhero.pool;
  const points = superhero.rank;
  const copy = Object.fromEntries(Object.entries(pools).map(([key, pool]) => [key, { ...pool }]));
  const restored = Math.min(Math.max(copy[stat].max - copy[stat].value, 0), points);
  copy[stat].value += restored;
  return { stat, points, restored, lost: points - restored, pools: copy };
}

/**
 * Whether a weapon, ability or skill name matches a power shift target. A UI convenience, not a rule:
 * an unmatched row is still offered unticked.
 * @param {string} [name]
 * @param {string} [target]
 * @returns {boolean}
 */
export function matchesTarget(name, target) {
  const wanted = (target ?? "").trim().toLowerCase();
  return !!wanted && (name ?? "").toLowerCase().includes(wanted);
}

/** The stat each stat-tied shift eases, with the defense that pre-checks it. */
const STAT_SHIFTS = {
  dexterity: { stat: "speed", defense: "dodge" },
  intelligence: { stat: "intellect", defense: null },
  resilience: { stat: "might", defense: "block" }
};

/**
 * Power shifts as task rows (p. 127–128): free levels of Effort that ease the task by their count, or add
 * 3 damage each. Rows are checked only when the system knows the task fits; the others are offered
 * unticked. Special categories (Flight, Healing, Increased Range, Prodigy) never make rows.
 * @param {SuperheroData} [superhero]
 * @param {RollContext} context
 * @returns {import("./attack.mjs").TaskRule[]}
 */
export function shiftRules(superhero, context = {}) {
  if (!((superhero?.rank ?? 0) > 0)) return [];
  const { shifts = {}, targets = {} } = superhero;
  const { kind = "stat", stat, defense = null, melee = false, itemName = "", skillName = "" } = context;
  const perShift = CYPHER.superhero.shiftDamage;
  const attack = kind === "attack";
  const attackLike = attack || kind === "ability";
  const isAttack = isAttackRoll(context);
  const rules = [];
  const add = (category, fields, damageOnly = false) => {
    const count = shifts[category] ?? 0;
    if (!(count > 0) || CYPHER.powerShifts[category]?.special) return;
    const name = `${category.charAt(0).toUpperCase()}${category.slice(1)}`;
    const ease = fields.ease ? count : 0;
    const damage = fields.damage ? count * perShift : 0;
    rules.push(
      ruleRow("powerShift", {
        id: `shift-${category}`,
        ease,
        damage,
        checked: !!fields.checked,
        stats: fields.stats ?? null,
        reason: `CYPHER.Rule.Shift.${name}${damageOnly ? "Damage" : ""}`,
        source: CYPHER.powerShifts[category].label,
        data: { count, damage }
      })
    );
  };

  if (attackLike) add("accuracy", { ease: true, checked: isAttack });
  if (!attackLike) {
    for (const [category, tie] of Object.entries(STAT_SHIFTS)) {
      const defended =
        (kind === "defense" && stat === tie.stat && (!defense || defense === tie.defense)) ||
        (category === "dexterity" && kind === "initiative");
      add(category, { ease: true, checked: defended, stats: [tie.stat] });
    }
  }
  if (attack) add("strength", { damage: true, checked: melee }, true);
  else if (kind !== "ability" && kind !== "defense") add("strength", { ease: true, stats: ["might"] });
  if (kind === "ability")
    add("power", { damage: true, checked: matchesTarget(itemName, targets.power) }, true);
  if (attackLike) {
    add("singleAttack", { ease: true, damage: true, checked: matchesTarget(itemName, targets.singleAttack) });
  }
  if (["skill", "stat", "ability"].includes(kind) && !isAttack) {
    const savant = (targets.savant ?? []).some(target => matchesTarget(skillName, target));
    add("savant", { ease: true, checked: savant });
  }
  return rules;
}
