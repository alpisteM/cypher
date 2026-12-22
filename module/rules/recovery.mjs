/**
 * Pure recovery, rest, rally and treatment helpers. No Foundry globals: covered by unit tests.
 *
 * Pools are `{ might: {value, max}, speed: {value, max}, intellect: {value, max} }`;
 * wound tracks are as in wounds.mjs.
 */
import { CYPHER } from "../config.mjs";
import { superheroicsRecovery } from "./superhero.mjs";
import { healWounds, SEVERITIES } from "./wounds.mjs";

/**
 * The wound a treatment card can heal (Apply treatment results off): the pending treatment, once the
 * task's current outcome is a success.
 * @param {{treatPending?: {severity: string, patientName: string}|null}} task
 * @param {boolean|null} success
 * @returns {{severity: string, patientName: string}|null}
 */
export function healChoice(task, success) {
  if (!task.treatPending || success !== true) return null;
  return { severity: task.treatPending.severity, patientName: task.treatPending.patientName };
}

/**
 * What a healing task does once rolled. With Apply treatment results on, a success heals at once.
 * Anything else leaves the treatment on the card, a failure too: a reroll can still succeed (p. 314).
 * @param {object} options
 * @param {boolean} options.apply            Whether a success heals without a click.
 * @param {boolean|null} options.success
 * @param {{uuid: string, name: string}} options.patient
 * @param {string} options.severity
 * @returns {{heal: boolean, patch: object}}  `patch` goes on the task card.
 */
export function settleTreatment({ apply, success, patient, severity }) {
  if (apply && success === true) {
    return { heal: true, patch: { treated: { patientName: patient.name, severity } } };
  }
  return {
    heal: false,
    patch: { treatPending: { patient: patient.uuid, patientName: patient.name, severity } }
  };
}

/** Recoveries in the order they are usually taken. */
export const RECOVERIES = Object.freeze(Object.keys(CYPHER.recoveries));

/** Faces of the recovery die. */
const RECOVERY_DIE = 6;

/**
 * Points restored by a recovery: 1d6 + tier, plus any bonus.
 * @param {number} die    The d6 result.
 * @param {number} tier
 * @param {number} [bonus=0]
 * @returns {number}
 */
export function recoveryPoints(die, tier, bonus = 0) {
  return Math.max(die + tier + bonus, 0);
}

/**
 * The dice expression for a recovery roll: 1d6 + tier, plus any bonus (rules module 07, p. 302).
 * @param {number} tier
 * @param {number} [bonus=0]
 * @returns {string}  "1d6", "1d6+N" or "1d6-N", where N = tier + bonus.
 */
export function recoveryFormula(tier, bonus = 0) {
  const modifier = tier + bonus;
  if (modifier === 0) return "1d6";
  return modifier > 0 ? `1d6+${modifier}` : `1d6-${-modifier}`;
}

/**
 * The first recovery not yet used today.
 * @param {Record<string, boolean>} used
 * @returns {string|null}
 */
export function nextRecovery(used) {
  return RECOVERIES.find(key => !used[key]) ?? null;
}

/**
 * The recoveries still available.
 * @param {object} used
 * @returns {string[]}
 */
export function unusedRecoveries(used) {
  return RECOVERIES.filter(key => !used[key]);
}

/**
 * Split recovered points among the Pools. An explicit allocation is applied as given (capped by
 * each Pool's maximum and the points available); without one, each point goes to the Pool missing
 * the most, in stat order on ties.
 * @param {object} pools
 * @param {number} points
 * @param {Record<string, number>} [allocation]
 * @returns {{pools: object, restored: Record<string, number>, leftover: number}}
 */
export function distributeRecovery(pools, points, allocation) {
  const result = clonePools(pools);
  const restored = Object.fromEntries(Object.keys(result).map(stat => [stat, 0]));
  let remaining = Math.max(points, 0);

  const give = (stat, amount) => {
    const pool = result[stat];
    const taken = Math.min(Math.max(pool.max - pool.value, 0), Math.max(amount, 0), remaining);
    pool.value += taken;
    restored[stat] += taken;
    remaining -= taken;
  };

  if (allocation) {
    for (const [stat, amount] of Object.entries(allocation)) if (result[stat]) give(stat, Math.trunc(amount));
  } else {
    while (remaining > 0) {
      const [stat, missing] = Object.entries(result)
        .map(([key, pool]) => [key, pool.max - pool.value])
        .reduce((best, entry) => (entry[1] > best[1] ? entry : best));
      if (missing <= 0) break;
      give(stat, 1);
    }
  }
  return { pools: result, restored, leftover: remaining };
}

/**
 * The allocation when there is no choice to make: only one Pool has room for the points.
 * @param {object} pools
 * @param {number} points
 * @returns {Record<string, number>|null}  Null when several Pools have room, or none does.
 */
export function soleAllocation(pools, points) {
  const open = Object.keys(pools).filter(stat => pools[stat].max > pools[stat].value);
  return open.length === 1 ? { [open[0]]: points } : null;
}

/**
 * Points the Pools can still take.
 * @param {object} pools
 * @returns {number}
 */
export function recoveryRoom(pools) {
  return Object.values(pools).reduce((room, pool) => room + Math.max(pool.max - pool.value, 0), 0);
}

/**
 * Place recovery points the player has chosen where to put. With no allocation, the points go in only
 * when a single Pool can take them, and otherwise wait for the player's choice. Points that no Pool
 * has room for are lost (p. 302).
 * @param {object} pools
 * @param {number} pending                 Points waiting to be placed.
 * @param {Record<string, number>|null} [allocation]
 * @returns {{pools: object, restored: Record<string, number>, pending: number, lost: number}}
 */
export function placeRecovery(pools, pending, allocation) {
  const chosen = allocation ?? soleAllocation(pools, pending) ?? {};
  const placed = distributeRecovery(pools, pending, chosen);
  const left = Math.min(placed.leftover, recoveryRoom(placed.pools));
  return { pools: placed.pools, restored: placed.restored, pending: left, lost: placed.leftover - left };
}

/**
 * Points still to place in a choice of Pools. Negative when too many were chosen.
 * @param {object} pools
 * @param {number} pending
 * @param {Record<string, number>} allocation
 * @returns {number}
 */
export function allocationLeft(pools, pending, allocation) {
  const chosen = Object.values(allocation).reduce((sum, amount) => sum + amount, 0);
  return Math.min(pending, recoveryRoom(pools)) - chosen;
}

/** Whether rerolling can still improve a recovery: the best die isn't the highest face yet. */
export function canRerollRecovery(dice) {
  return Math.max(...dice) < RECOVERY_DIE;
}

/**
 * Result of rerolling a recovery: the best of all the rolls counts (p. 314).
 * @param {object} options
 * @param {number[]} options.dice  Every d6 rolled so far, including the reroll.
 * @param {number} options.tier
 * @param {number} [options.bonus=0]
 * @param {number} options.points  Points the recovery gave before this reroll.
 * @returns {{die: number, points: number, extra: number}}
 */
export function rerollRecovery({ dice, tier, bonus = 0, points }) {
  const die = Math.max(...dice);
  const total = recoveryPoints(die, tier, bonus);
  return { die, points: total, extra: Math.max(total - points, 0) };
}

/**
 * Wounds removed by resting during a recovery.
 * - Ten minutes: all minor wounds.
 * - One hour: one moderate wound, or (option "minor") all minor wounds.
 * - Ten hours: all moderate wounds, plus one major wound if the difficulty 6 Might task succeeded;
 *   with option "minor", one moderate wound stays and all minor wounds are removed instead.
 * @param {string} recovery
 * @param {object} track
 * @param {object} [options]
 * @param {"moderate"|"minor"} [options.choice="moderate"]
 * @param {boolean} [options.majorSuccess=false]
 * @returns {object} The new wound track.
 */
export function restWounds(recovery, track, { choice = "moderate", majorSuccess = false } = {}) {
  let result = track;
  const all = severity => (result = healWounds(result, severity, result[severity].value));
  switch (recovery) {
    case "tenMinutes":
      all("minor");
      break;
    case "oneHour":
      if (choice === "minor") all("minor");
      else result = healWounds(result, "moderate", 1);
      break;
    case "tenHours":
      if (choice === "minor") {
        all("minor");
        result = healWounds(result, "moderate", Math.max(result.moderate.value - 1, 0));
      } else all("moderate");
      if (majorSuccess) result = healWounds(result, "major", 1);
      break;
    default:
      result = healWounds(result, "minor", 0);
  }
  return result;
}

/**
 * Everything a recovery gives, worked out against the character as they are now: the Superheroics
 * points, the roll's points and the wounds its rest removes. Read the Pools after the rest's Might task,
 * which may have spent Effort from them (INT-40).
 * @param {object} options
 * @param {string} options.key
 * @param {number} options.points
 * @param {Record<string, {value: number, max: number}>} options.pools
 * @param {object} options.wounds
 * @param {object} [options.superhero]
 * @param {Record<string, number>|null} [options.allocation]
 * @param {"moderate"|"minor"|null} [options.choice]
 * @param {boolean} [options.majorSuccess=false]
 * @returns {ReturnType<typeof placeRecovery> & {superheroics: object|null, wounds: object, removed: Record<string, number>}}
 */
export function settleRecovery({
  key,
  points,
  pools,
  wounds,
  superhero,
  allocation,
  choice,
  majorSuccess = false
}) {
  // Superheroics (p. 130): rank points only into its Pool, placed before the roll's points (INT-31).
  const bonus = superheroicsRecovery(pools, superhero);
  const placed = placeRecovery(bonus?.pools ?? pools, points, allocation ?? undefined);
  const healed = restWounds(key, wounds, { choice: choice ?? undefined, majorSuccess });
  return {
    ...placed,
    superheroics: bonus && {
      stat: bonus.stat,
      points: bonus.points,
      restored: bonus.restored,
      lost: bonus.lost
    },
    wounds: healed,
    removed: Object.fromEntries(
      Object.entries(healed).map(([severity, box]) => [severity, wounds[severity].value - box.value])
    )
  };
}

/**
 * The wound option a one- or ten-hour rest should use when the character's wounds leave no real choice.
 * @param {string} recovery
 * @param {object} track
 * @returns {"moderate"|"minor"|null}  null when the player has to choose between moderate and minor wounds.
 */
export function restChoice(recovery, track) {
  if (!["oneHour", "tenHours"].includes(recovery) || !track.minor.value) return "moderate";
  if (!track.moderate.value) return "minor";
  return null;
}

/**
 * Might cost to rally one wound, or null if that severity can't be rallied.
 * @param {string} severity
 * @param {object} [options]
 * @param {boolean} [options.majorRally=false]  Superheroic games allow rallying major wounds.
 * @returns {number|null}
 */
export function rallyCost(severity, { majorRally = false } = {}) {
  if (!SEVERITIES.includes(severity)) throw new Error(`Unknown wound severity: ${severity}`);
  if (severity === "major" && !majorRally) return null;
  return CYPHER.rally[severity];
}

/**
 * Rally to remove one wound by spending Might. Never needs a roll; Edge doesn't apply.
 * @param {number} might    Current Might Pool.
 * @param {object} track
 * @param {string} severity
 * @param {object} [options]
 * @param {boolean} [options.majorRally=false]
 * @returns {{ok: true, might: number, wounds: object, cost: number} | {ok: false, reason: string}}
 */
export function rally(might, track, severity, options = {}) {
  const cost = rallyCost(severity, options);
  if (cost === null) return { ok: false, reason: "cannotRally" };
  if (track[severity].value <= 0) return { ok: false, reason: "noWound" };
  if (might < cost) return { ok: false, reason: "notEnoughMight" };
  return { ok: true, might: might - cost, wounds: healWounds(track, severity, 1), cost };
}

/** The compendium key of the healing skill, the same in every translation. */
const HEALING_KEY = "skill/healing";

/**
 * A healing skill's name, for one typed by hand: a word that starts with "heal" or, in Brazilian
 * Portuguese, "cura". Not "health", nor "procurar" (to search) or "curadoria" (curating).
 */
const HEALING_NAME = /(?<!\p{L})(?:heal(?!th)|cura(?!doria))/iu;

/**
 * The skill a treatment uses (p. 303): the compendium's healing skill, else the first one named like it.
 * Only the dialog's starting choice; the player can pick another.
 * @template {{name: string, key?: string}} S
 * @param {S[]} skills  `key` is the item's `flags.cypher.key`.
 * @returns {S|null}
 */
export function healingSkill(skills) {
  return (
    skills.find(skill => skill.key === HEALING_KEY) ??
    skills.find(skill => HEALING_NAME.test(skill.name ?? "")) ??
    null
  );
}

/**
 * Treatment of one wound: the difficulty of the Intellect (healing) task and the time it takes.
 * @param {string} severity
 * @param {string} [genre="standard"]
 * @param {object} [options]
 * @param {boolean} [options.actionTreatment=false]  The optional Wound Treatment rule (p. 35) replaces
 *   the genre's times.
 * @returns {{difficulty: number, time: string}}
 */
export function treatment(severity, genre = "standard", { actionTreatment = false } = {}) {
  const index = SEVERITIES.indexOf(severity);
  if (index < 0) throw new Error(`Unknown wound severity: ${severity}`);
  const times = actionTreatment
    ? CYPHER.actionTreatment
    : (CYPHER.genres[genre] ?? CYPHER.genres.standard).treatment;
  return { difficulty: CYPHER.treatment[severity], time: times[index] };
}

/**
 * @param {object} pools
 * @returns {object}
 */
function clonePools(pools) {
  return Object.fromEntries(
    Object.entries(pools).map(([stat, pool]) => [stat, { value: pool.value, max: pool.max }])
  );
}
