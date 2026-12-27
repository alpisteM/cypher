/**
 * Pure task-resolution helpers. No Foundry globals: covered by unit tests.
 *
 * The d20 is never modified: skills, assets and Effort ease the difficulty in steps,
 * hindrances raise it, and the roll is compared with the final difficulty × 3.
 */
import { CYPHER } from "../config.mjs";

/**
 * @typedef {object} TaskLimits
 * The limits a roll is made under (see `currentLimits` in settings.mjs): really impossible tasks raise the
 * maximum difficulty to 15, Superheroics raises the Effort ceiling for its Pool. Missing values read
 * `CYPHER.limits`.
 * @property {number} [maxDifficulty]
 * @property {number} [maxEffort]
 */

/**
 * @param {TaskLimits} [limits]
 * @returns {{maxDifficulty: number, maxEffort: number}}
 */
function limitsOf(limits = {}) {
  return {
    maxDifficulty: limits.maxDifficulty ?? CYPHER.limits.maxDifficulty,
    maxEffort: limits.maxEffort ?? CYPHER.limits.maxEffort
  };
}

/**
 * Target number for a task difficulty.
 * @param {number} difficulty
 * @param {TaskLimits} [limits]
 * @returns {number}
 */
export function targetNumber(difficulty, limits) {
  return clampDifficulty(difficulty, limits) * 3;
}

/**
 * Clamp a difficulty to the 0–10 range (0–15 with really impossible tasks).
 * @param {number} difficulty
 * @param {TaskLimits} [limits]
 * @returns {number}
 */
export function clampDifficulty(difficulty, limits) {
  return clamp(Math.trunc(difficulty), 0, limitsOf(limits).maxDifficulty);
}

/**
 * Pool cost of applying levels of Effort, before Edge: 3 for the first level, 2 for each after.
 * @param {number} levels
 * @returns {number}
 */
export function effortCost(levels) {
  if (levels <= 0) return 0;
  return 3 + (levels - 1) * 2;
}

/**
 * Total Pool cost of an action after Edge, which applies once per action. A negative Edge is a weakness
 * (GM's Guide p. 49, INT-32): an action that spends points costs that many more; one that costs nothing
 * stays free.
 * @param {number} baseCost  Ability cost plus Effort cost.
 * @param {number} edge
 * @returns {number}
 */
export function applyEdge(baseCost, edge) {
  if (baseCost <= 0) return 0;
  return Math.max(baseCost - edge, 0);
}

/**
 * @typedef {object} EffortChoice
 * @property {number} [ease=0]    Levels spent easing the task.
 * @property {number} [damage=0]  Levels spent adding damage (attacks only).
 * @property {number} [ability=0] Levels spent on the ability's own options (p. 46).
 * @property {number} [free=0]    Free levels from abilities, included in the levels above.
 */

/**
 * Check a choice of Effort against the character's Effort score.
 * Free levels cost nothing and don't count toward the score, but no task takes more than 6 levels
 * (`limits.maxEffort`; Superheroics lifts it for its Pool). A Superheroics push (`push`, p. 130) adds
 * free levels, as long as the task's levels stay within the Pool's Effort limit (`score`).
 * @param {EffortChoice & {push?: number}} effort
 * @param {number} score   The character's Effort score (Effort + rank for the Superheroics Pool).
 * @param {TaskLimits} [limits]
 * @returns {{levels: number, paid: number, free: number, valid: boolean, reason: string|null}}
 */
export function validateEffort(
  { ease = 0, damage = 0, ability = 0, free = 0, push = 0 } = {},
  score,
  limits
) {
  const levels = Math.max(ease, 0) + Math.max(damage, 0) + Math.max(ability, 0);
  const pushed = Math.max(push, 0);
  const freeLevels = Math.min(Math.max(free, 0) + pushed, levels);
  const paid = levels - freeLevels;
  let reason = null;
  if (levels > limitsOf(limits).maxEffort) reason = "maxEffort";
  // INT-30: with a push, every level of the task counts against the Pool's Effort limit.
  else if (pushed > 0 && levels > score) reason = "pushLimit";
  else if (paid > score) reason = "effortScore";
  return { levels, paid, free: freeLevels, valid: !reason, reason };
}

/**
 * @typedef {object} TaskInput
 * @property {number|null} difficulty     Difficulty set by the GM (or the opponent's level), or null
 *                                        if the GM didn't announce it (p. 7).
 * @property {number} [skill=0]           Skill steps (−1 for an inability, at most 3).
 * @property {number} [assets=0]          Asset steps (at most 2).
 * @property {EffortChoice} [effort]
 * @property {number} [ease=0]            Other easing that isn't an asset, such as armor on a block.
 * @property {number} [hinder=0]          Hindering steps (wounds, armor on a dodge, the situation).
 */

/**
 * Resolve the final difficulty of a task. Skills ease at most 3 steps, assets 2 and Effort 6,
 * so the three together never ease a task by more than 11 steps. With no announced difficulty only
 * the steps are known: the task always rolls, and the GM judges the result.
 * @param {TaskInput} input
 * @returns {{base: number|null, steps: number, difficulty: number|null, target: number|null, routine: boolean, impossible: boolean}}
 */
export function resolveTask(
  { difficulty, skill = 0, assets = 0, effort = {}, ease = 0, hinder = 0 },
  taskLimits
) {
  const limits = { ...CYPHER.limits, ...limitsOf(taskLimits) };
  const base = difficulty === null ? null : clampDifficulty(difficulty, limits);
  const effortSteps = clamp(effort.ease ?? 0, 0, limits.maxEffort);
  const steps =
    clamp(skill, -1, limits.maxSkillSteps) +
    clamp(assets, 0, limits.maxAssetSteps) +
    effortSteps +
    Math.max(ease, 0) -
    Math.max(hinder, 0);
  if (base === null)
    return { base, steps, difficulty: null, target: null, routine: false, impossible: false };
  const final = clampDifficulty(base - steps, limits);
  const target = targetNumber(final, limits);
  return { base, steps, difficulty: final, target, routine: final === 0, impossible: target > 20 };
}

/**
 * The difficulty picked in the task dialog: the empty choice means it wasn't announced.
 * @param {string|number|null} [value]
 * @returns {number|null}
 */
export function pickedDifficulty(value) {
  return value === "" || value === null ? null : Math.max(Math.trunc(Number(value) || 0), 0);
}

/**
 * Asset steps after choosing another skill in the task dialog: the permanent assets of the old skill
 * leave, those of the new one arrive, and what the player added by hand stays (INT-21).
 * @param {number} assets  Asset steps in the dialog.
 * @param {number} [from=0]  Permanent assets of the skill being left.
 * @param {number} [to=0]    Permanent assets of the skill being chosen.
 * @returns {number}
 */
export function swapSkillAssets(assets, from = 0, to = 0) {
  return clamp(assets - from + to, 0, CYPHER.limits.maxAssetSteps);
}

/**
 * Pool cost of a task: ability cost plus paid Effort, with Edge subtracted once.
 * @param {object} options
 * @param {number} [options.abilityCost=0]
 * @param {number} [options.effortLevels=0]  Paid levels of Effort (free levels excluded).
 * @param {number} [options.edge=0]  Negative for a weakness (INT-32).
 * @returns {number}
 */
export function taskCost({ abilityCost = 0, effortLevels = 0, edge = 0 } = {}) {
  return applyEdge(Math.max(abilityCost, 0) + effortCost(effortLevels), edge);
}

/**
 * Graduated success (GM's Guide p. 52): the difficulty a die actually beats, when it is not the one rolled
 * against. The die is read against the task as rolled (easing included) and the result is given back on
 * the scale the GM set the difficulty on, so the GM can ask what that difficulty would have achieved.
 * @param {object} options
 * @param {number|null} options.die          The d20 result; null for a routine task.
 * @param {number|null} options.difficulty   Final difficulty; null if not announced.
 * @param {number|null} [options.base]       Difficulty before easing; the final one when missing.
 * @param {TaskLimits} [limits]
 * @returns {{beaten: number, steps: number}|null}  `steps` above (+) or below (−) the difficulty rolled.
 */
export function graduatedDifficulty({ die, difficulty, base = difficulty }, limits) {
  if (!Number.isInteger(die) || difficulty === null || difficulty === undefined) return null;
  const reached = clampDifficulty(Math.floor(die / 3), limits);
  const steps = reached - difficulty;
  if (!steps) return null;
  return { beaten: Math.max((base ?? difficulty) + steps, 0), steps };
}

/**
 * Special effects of a d20 result.
 * @param {number} die
 * @returns {{intrusion: boolean, damage: number, effect: "minor"|"major"|null, free: boolean}}
 */
export function specialRoll(die) {
  const special = CYPHER.specialRolls[die] ?? {};
  return {
    intrusion: !!special.intrusion,
    damage: special.damage ?? 0,
    effect: special.effect ?? null,
    free: !!special.free
  };
}

/**
 * Whether a d20 result is a die-roll GM intrusion. A natural 1 always is; in Horror Mode (GM's Guide p. 127)
 * every die up to the range is too, treated exactly like a 1 (INT-28: no XP, no Intrusion button).
 * @param {number} die
 * @param {number} [range=0]  The Horror Mode range the task was rolled under; under 2 means off.
 * @returns {boolean}
 */
export function horrorIntrusion(die, range = 0) {
  if (specialRoll(die).intrusion) return true;
  return range >= 2 && die >= 1 && die <= range;
}

/**
 * Whether the card of a task with no announced difficulty has to wait for the GM's verdict: only when
 * it decides a wound (a defense, a treatment) or answers a GM's roll request. Any other roll just shows
 * its number, and an attack the damage of a hit too (`cardSuccess`); the GM can still rule on it.
 * @param {object} task  The stored task data.
 * @returns {boolean}
 */
export function verdictNeeded(task) {
  return !!task.defensePending || !!task.treatPending || !!task.request;
}

/**
 * The success an attack card's damage goes by. With no announced difficulty and no verdict it is that of
 * a hit: the GM says at the table whether it hit, and only the damage of a hit needs a click.
 * @param {object} task              The stored task data.
 * @param {boolean|null} success     The outcome's success; null until the GM rules.
 * @returns {boolean|null}
 */
export function cardSuccess(task, success) {
  return success === null && !verdictNeeded(task) ? true : success;
}

/**
 * Outcome of a d20 roll against a target number. A routine task always succeeds;
 * a target above 20 is impossible even on a 20. With no announced difficulty there is no target: the
 * GM's verdict decides, and until then success is null. A failed task has no minor or major effect
 * (INT-01); the other special results depend only on the die.
 * @param {number} die
 * @param {number|null} target
 * @param {"success"|"failure"|null} [verdict=null]
 * @param {number} [horrorRange=0]  The Horror Mode range stored on the task (INT-28); 0 when off.
 * @returns {{success: boolean|null, margin: number|null, horror: boolean} & ReturnType<typeof specialRoll>}
 *   `horror` marks an intrusion that only the Horror Mode range makes (the die is not a 1).
 */
export function rollOutcome(die, target, verdict = null, horrorRange = 0) {
  const special = specialRoll(die);
  const intrusion = horrorIntrusion(die, horrorRange);
  const specials = { ...special, intrusion, horror: intrusion && !special.intrusion };
  const ruled = verdict ? verdict === "success" : null;
  const success = target === null ? ruled : target <= 0 || die >= target;
  if (success === false) specials.effect = null;
  return { success, margin: target === null ? null : die - target, ...specials };
}

/**
 * Damage dealt by a damaging attack that hits.
 * The special-roll bonus applies only when the player takes damage instead of a minor or major effect.
 * @param {object} options
 * @param {number} options.base               Base damage (weapon or ability).
 * @param {number} [options.effortLevels=0]   Levels of Effort spent on damage.
 * @param {number} [options.die]              The d20 result.
 * @param {boolean} [options.useEffect=false] Whether the player chose the minor/major effect.
 * @param {number} [options.bonus=0]          Other flat bonuses.
 * @returns {number}
 */
export function attackDamage({ base, effortLevels = 0, die, useEffect = false, bonus = 0 }) {
  const special = specialRoll(die);
  const rollBonus = special.effect && useEffect ? 0 : special.damage;
  return Math.max(base + Math.max(effortLevels, 0) * CYPHER.effortDamage + rollBonus + bonus, 0);
}

/**
 * Damage a task deals, as shown on its chat card: nothing unless it's a damaging attack that hit.
 * A routine attack has no die, so no special-roll bonus.
 * @param {object} options
 * @param {number|null} options.damage        Base damage of the task, Effort included (null if not an attack).
 * @param {boolean} options.success
 * @param {number|null} [options.die]         The d20 result, if rolled.
 * @param {boolean} [options.useEffect=false] Whether the player takes the minor/major effect instead of the bonus.
 * @returns {number|null}
 */
export function hitDamage({ damage, success, die = null, useEffect = false }) {
  if (damage === null || damage === undefined || !success) return null;
  return attackDamage({ base: damage, die: die ?? 0, useEffect });
}

/**
 * PC initiative score: the d20 plus 3 per step eased (or minus 3 per step hindered),
 * so it can be compared directly with NPC initiative.
 * @param {number} die
 * @param {number} [steps=0]
 * @returns {number}
 */
export function pcInitiative(die, steps = 0) {
  return die + steps * CYPHER.initiativeStep;
}

/**
 * Net steps an initiative roll is eased: skill, assets and Speed Effort ease it like any task,
 * and hindrances (such as wounds) count against it.
 * @param {Omit<TaskInput, "difficulty">} [input]
 * @param {TaskLimits} [limits]
 * @returns {number}
 */
export function initiativeSteps({ skill = 0, assets = 0, effort = {}, ease = 0, hinder = 0 } = {}, limits) {
  return resolveTask({ difficulty: 0, skill, assets, effort, ease, hinder }, limits).steps;
}

/**
 * Roll formula for a PC's initiative: the d20 with ±3 per step, so it compares directly with NPCs.
 * @param {number} [steps=0]
 * @returns {string}
 */
export function initiativeFormula(steps = 0) {
  const modifier = steps * CYPHER.initiativeStep;
  if (!modifier) return "1d20";
  return `1d20 ${modifier > 0 ? "+" : "-"} ${Math.abs(modifier)}`;
}

/**
 * The combatants a Roll All rolled without their wounds (Pre-check rule rows off).
 * @param {{name: string, hindrance: number}[]} entries
 * @returns {{name: string, steps: number}[]}
 */
export function woundedInitiative(entries) {
  return entries.filter(e => e.hindrance > 0).map(e => ({ name: e.name, steps: e.hindrance }));
}

/**
 * NPC initiative: their target number, or the target number of their initiative modification
 * ("initiative as level 4") when they have one; the first such row counts.
 * @param {number} level
 * @param {TaskLimits} [limits]
 * @param {Array<{task: string, level: number}>} [modifications]
 * @returns {number}
 */
export function npcInitiative(level, limits, modifications = []) {
  const modified = modifications.find(mod => mod.task === "initiative");
  return targetNumber(modified ? modified.level : level, limits);
}

/**
 * @param {number} value
 * @param {number} min
 * @param {number} max
 * @returns {number}
 */
function clamp(value, min, max) {
  return Math.min(Math.max(Number(value) || 0, min), max);
}
