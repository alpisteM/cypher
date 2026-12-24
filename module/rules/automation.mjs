/**
 * Pure helpers for the Automation settings: which side effects the GM turned on, and what a pending
 * write amounts to when its card button is clicked. No Foundry globals: covered by unit tests.
 */
import { CYPHER } from "../config.mjs";
import { applyEdge } from "./task.mjs";
import { defenseOutcome } from "./combat.mjs";
import { attackWounds, poolDamageLands, shieldAllowed } from "./defense-card.mjs";

/** The automation groups, in the menu's order. Each one is a world setting `automation.<key>`. */
export const AUTOMATION_KEYS = Object.freeze([...CYPHER.automationKeys]);

/**
 * The groups the Assisted level turns on: a click of yours carries its consequences to your own sheet.
 * A recovery's points are a die result the player divides among the Pools: they wait for the card's button.
 */
const ASSISTED_ON = new Set([
  "spendCosts",
  "characterOptions",
  "advanceTier",
  "useCyphers",
  "endEffects",
  "applyEffects"
]);

/**
 * Each level's value for every group. Manual turns every group off (everything waits for a button);
 * Assisted (the default) applies your own actions and leaves die results on card buttons; Automated turns
 * every group on. At every level each value can be edited by hand and no button is ever required.
 */
export const AUTOMATION_PRESETS = Object.freeze({
  manual: Object.freeze(Object.fromEntries(AUTOMATION_KEYS.map(key => [key, false]))),
  assisted: Object.freeze(Object.fromEntries(AUTOMATION_KEYS.map(key => [key, ASSISTED_ON.has(key)]))),
  automated: Object.freeze(Object.fromEntries(AUTOMATION_KEYS.map(key => [key, true])))
});

/** The Automation menu's sections, each with its groups in menu order. */
export const AUTOMATION_SECTIONS = Object.freeze({
  own: ["spendCosts", "characterOptions", "advanceTier", "useCyphers", "endEffects", "applyEffects"],
  results: ["recoveryResults", "defenseResults", "treatmentResults", "ruleRows", "depletion", "markDefeated"],
  chained: ["damageOnHit", "promptDefense", "openRollRequests", "effectsOnTargets", "followUps"]
});

/**
 * Every group's flag from stored values: a stored boolean wins, a missing one takes its Assisted value.
 * Keys that are no longer groups (the old `cypherUpkeep`) are ignored.
 * @param {Record<string, unknown>} stored
 * @returns {Record<string, boolean>}
 */
export function automationFlags(stored = {}) {
  return Object.fromEntries(
    AUTOMATION_KEYS.map(key => {
      const value = stored?.[key];
      return [
        key,
        typeof value === "boolean" ? value : value === undefined ? AUTOMATION_PRESETS.assisted[key] : false
      ];
    })
  );
}

/**
 * A level's value for every group.
 * @param {"manual"|"assisted"|"automated"} level
 * @returns {Record<string, boolean>}
 */
export function levelPreset(level) {
  return { ...(AUTOMATION_PRESETS[level] ?? AUTOMATION_PRESETS.assisted) };
}

/**
 * The level the groups make up: derived, never stored. Custom when they match neither preset.
 * @param {Record<string, boolean>} flags
 * @returns {"manual"|"assisted"|"automated"|"custom"}
 */
export function automationLevel(flags = {}) {
  for (const level of ["manual", "assisted", "automated"]) {
    if (AUTOMATION_KEYS.every(key => !!flags[key] === AUTOMATION_PRESETS[level][key])) return level;
  }
  return "custom";
}

/**
 * What a card's Spend button spends now. A roll of 20 makes the action free (even after a reroll), and
 * a cost already spent is not spent again.
 * @param {{cost: number, pending: boolean, free: boolean}} task
 * @returns {number}
 */
export function pendingCost({ cost = 0, pending = false, free = false }) {
  return pending && !free ? Math.max(cost, 0) : 0;
}

/**
 * What a roll does with its cost, from the dialog's Spend from Pool box. Checked: the cost is subtracted
 * at the roll, and a Pool that can't pay refuses the roll. Unchecked: nothing is subtracted, the cost
 * waits for the card's Spend button, and a Pool that can't pay only warns (the GM may allow it).
 * A Pool at 0 gives no Effort and pays for no ability (p. 290), even when Edge covers the whole cost;
 * free levels of Effort don't come from the Pool, so they still work (INT-39).
 * @param {object} options
 * @param {number} options.cost         Points to spend, after Edge.
 * @param {number} [options.base=cost]  The same cost before Edge (free levels of Effort left out).
 * @param {number} options.value        What the Pool holds.
 * @param {boolean} options.spend
 * @returns {{subtract: boolean, refuse: boolean, warn: "emptyPool"|"notEnoughPoints"|null, pending: boolean}}
 *   `warn` is the key of the warning to show.
 */
export function spendPlan({ cost = 0, base = cost, value = 0, spend }) {
  const warn = base > 0 && value <= 0 ? "emptyPool" : cost > value ? "notEnoughPoints" : null;
  const costs = cost > 0;
  if (spend) return { subtract: costs && !warn, refuse: !!warn, warn, pending: false };
  return { subtract: false, refuse: false, warn, pending: costs };
}

/**
 * Whether a character can pay an ability's cost now, from any one of the Pools that pay it. The same rule
 * as the roll (`spendPlan`), which charges Might when no Pool is set; no cost is always payable.
 * @param {{value: number, pools: Iterable<string>}} cost
 * @param {Record<string, {value: number, edge: number}>} pools  The character's Pools.
 * @returns {boolean}
 */
export function canPay({ value: base, pools: paidBy }, pools) {
  if (!(base > 0)) return true;
  const stats = [...paidBy];
  if (!stats.length) stats.push("might");
  return stats.some(stat => {
    const { value, edge } = pools[stat];
    return !spendPlan({ cost: applyEdge(base, edge), base, value, spend: true }).refuse;
  });
}

/**
 * What a card's Refund button gives back now: the cost spent at the roll, unless a 20 or an earlier
 * Refund already gave it back, or it was never spent.
 * @param {{cost: number, pending: boolean, free: boolean, refunded?: boolean, costRefunded?: boolean}} task
 * @returns {number}
 */
export function refundAmount({
  cost = 0,
  pending = false,
  free = false,
  refunded = false,
  costRefunded = false
}) {
  return !pending && !free && !refunded && !costRefunded ? Math.max(cost, 0) : 0;
}

/**
 * What a defense left to apply by hand: the wound that gets through, whether a shield may take it
 * instead, and the Pool damage. The same answer `rollDefense` and `deferredDefense` give: a successful
 * block reduces the wound one step (and an equipped, unbroken shield may take it), a dodge or a stat
 * defense avoids it, no defense takes it all. Pool damage comes with any hit (INT-20).
 * @param {object} options
 * @param {"block"|"dodge"|"shield"|"stat"|"none"} options.defense
 * @param {string|null} [options.wound]                     Severity of the incoming wound.
 * @param {boolean} options.success                         Whether the defense roll succeeded.
 * @param {{stat: string, amount: number}|null} [options.poolDamage]
 * @param {boolean} [options.shieldUsable=false]            Whether a shield could take the wound now.
 * @returns {{wound: string|null, shield: boolean, poolDamage: {stat: string, amount: number}|null,
 *   outcome: "avoided"|"reduced"|"taken"}}
 */
export function defenseApplication({
  defense,
  wound = null,
  success,
  poolDamage = null,
  shieldUsable = false,
  count = 1,
  onDodge = null,
  ignoreArmor = false
}) {
  const held = defense !== "none" && !!success;
  const isBlock = defense === "block" || defense === "shield";
  const result = { defense, success: held };
  const wounds = attackWounds({ wound, count, onDodge }, result);
  // The outcome is the main wound's; an onDodge wound comes on top (INT-24).
  const taken = attackWounds({ wound, count }, result)[0] ?? null;
  const outcome = defenseOutcome(wound ?? null, taken, held);
  const shield = isBlock && held && !!taken && !!shieldUsable && shieldAllowed(count);
  const lands = poolDamageLands({ outcome, ignoreArmor, defense, success: held });
  const pool = poolDamage?.amount > 0 && lands ? { ...poolDamage } : null;
  return { wound: wounds[0] ?? null, wounds, shield, poolDamage: pool, outcome };
}

/**
 * The apply choices a pending defense still offers. Take wound and Shield takes it are alternatives
 * (one click spends both); the Pool damage is separate, and waits while the shield could still avoid it.
 * @param {{wound: string|null, shield: boolean, poolDamage: object|null}} result  From `defenseApplication`.
 * @param {{wound?: boolean, pool?: boolean}} [done]
 * @returns {Array<"wound"|"shield"|"pool">}
 */
export function openDefenseChoices(result, done = {}) {
  const choices = [];
  if (!done.wound && result.wound) choices.push("wound");
  if (!done.wound && result.shield) choices.push("shield");
  if (!done.pool && result.poolDamage && (!result.shield || done.wound)) choices.push("pool");
  return choices;
}

/**
 * What a pending defense's `done` becomes after a choice. The shield avoids the attack entirely, so its
 * Pool damage goes too (INT-20).
 * @param {{wound?: boolean, pool?: boolean}} [done]
 * @param {"wound"|"shield"|"pool"} choice
 * @returns {{wound: boolean, pool: boolean, poolTaken: boolean}}
 */
export function defenseDone(done = {}, choice) {
  return {
    wound: !!done.wound || choice === "wound" || choice === "shield",
    pool: !!done.pool || choice === "pool" || choice === "shield",
    // The Pool damage was taken (not avoided by the shield): the card says so afterwards.
    poolTaken: !!done.poolTaken || choice === "pool"
  };
}

/**
 * The success a result row's apply buttons use: the defense card's current one, so a reroll counts.
 * Null while that card awaits the GM's verdict, so no button offers a wound yet. With no card (not
 * defending, or a deleted card), the success stored on the row.
 * @param {{found: boolean, success?: boolean|null, stored?: boolean}} options
 * @returns {boolean|null}
 */
export function rowSuccess({ found, success, stored }) {
  if (!found) return !!stored;
  return typeof success === "boolean" ? success : null;
}

/**
 * @typedef {object} UndoEntry  One write made with no click, kept on its card (`flags.cypher.undo`).
 * @property {string} id
 * @property {string} actor                  The UUID of the actor written to.
 * @property {string} [target]               The card target it came from (Damage on hit).
 * @property {"hit"|"damage"} kind           A character's hit given back with `restoreHit`, or damage to an
 *   NPC given back with `healthWithoutHit` ("fields" on older cards).
 * @property {{wounds: Record<string, number>, pool: number}} [hit]
 * @property {string} [stat]                 The Pool the hit damaged.
 * @property {{key: string, data: object}} line  The card's past-tense line. For damage, its data holds the
 *   health `before` and `after`.
 * @property {boolean} [shield]              A shield took the hit: its track is fixed by hand.
 * @property {string} [row]                  The result card flag whose row holds the same hit.
 * @property {string} [rowId]                That row's id: a row reset and answered again is another one.
 * @property {boolean} undone
 */

/**
 * An NPC's health with one hit given back, keeping whatever happened to it since.
 * @param {{value: number, max: number}} health  The health now.
 * @param {{before: number, after: number}} hit  The health around the hit.
 * @returns {number}
 */
export function healthWithoutHit({ value, max }, { before, after }) {
  return Math.max(value, Math.min(value + Math.max(before - after, 0), Math.max(max, before)));
}

/**
 * The entry an Undo button reverses: one that exists and was not undone yet.
 * @param {UndoEntry[]|undefined} entries
 * @param {string} id
 * @returns {UndoEntry|null}
 */
export function openUndo(entries, id) {
  return entries?.find(entry => entry.id === id && !entry.undone) ?? null;
}

/**
 * Whether a measured hit changed anything (see `hitTaken`): only then does an automatic apply leave an
 * Undo on its card.
 * @param {{wounds: Record<string, number>, pool: number}|null} hit
 * @returns {boolean}
 */
export function hitLanded(hit) {
  return !!hit && (hit.pool > 0 || Object.values(hit.wounds ?? {}).some(value => value > 0));
}

/**
 * The targets an attack's damage lands on with no click (Damage on hit): only once the success is known,
 * only once per card, never when the card offers a choice (a 19 or 20 with an effect alternative), and
 * only on NPCs. A character chooses its Pool and a vehicle's part is the attacker's choice,
 * so they keep the Apply damage button.
 * @param {object} options
 * @param {boolean} options.enabled   The setting, stored on the card at the roll.
 * @param {boolean|null} options.success
 * @param {boolean} options.choice    Whether the card offers the effect alternative.
 * @param {boolean} options.applied   Whether it was already applied on its own.
 * @param {{uuid: string, type: "character"|"npc"|"vehicle"}[]} options.targets
 * @returns {string[]}  The UUIDs to apply to now.
 */
export function autoDamage({ enabled, success, choice, applied, targets = [] }) {
  if (!enabled || success !== true || choice || applied) return [];
  return targets.filter(target => target.type === "npc").map(target => target.uuid);
}

/**
 * What a manual Apply damage click deals to one target. A target Damage on hit already hit takes only
 * what the damage grew by since (a reroll that raised it, or the 19/20 effect's extra), so the button
 * never hits it twice. Cards from before the applied amount was stored leave such a target out.
 * @param {object} options
 * @param {number} options.amount            The damage the button deals now.
 * @param {string} options.uuid              The target.
 * @param {string[]} [options.appliedTo]     Targets Damage on hit wrote to.
 * @param {number|null} [options.appliedAmount]  The damage it wrote.
 * @returns {number}
 */
export function manualDamageAmount({ amount, uuid, appliedTo = [], appliedAmount = null }) {
  if (!appliedTo.includes(uuid)) return amount;
  if (typeof appliedAmount !== "number") return 0;
  return Math.max(amount - appliedAmount, 0);
}

/**
 * How much an attack's damage grew since Damage on hit wrote it (a reroll into a higher die): what the
 * Apply damage button still adds to the targets it hit. 0 when nothing was written, or on cards from
 * before the written amount was stored.
 * @param {{task: {damageApplied?: boolean, damageAppliedAmount?: number}, damage: number|null}} options
 * @returns {number}
 */
export function damageRaised({ task, damage }) {
  if (!task?.damageApplied || typeof task.damageAppliedAmount !== "number" || damage === null) return 0;
  return Math.max(damage - task.damageAppliedAmount, 0);
}

/**
 * Whether an attack card still shows its Apply damage buttons after the damage was applied on its own:
 * yes while a target is left for them (a character, a vehicle, or an NPC or object the automatic write
 * didn't reach), when the damage grew since (a reroll), or when the card now offers the effect
 * alternative (a reroll into a 19 or 20).
 * @param {object} options
 * @param {boolean} options.applied
 * @param {boolean} options.choice
 * @param {{uuid?: string, type: string}[]} [options.targets]
 * @param {string[]} [options.appliedTo]  Targets the automatic write reached.
 * @param {number} [options.raised=0]     How much the damage grew since it was written.
 * @returns {boolean}
 */
export function applyButtonsShown({ applied, choice, targets = [], appliedTo = null, raised = 0 }) {
  if (!applied || choice || raised > 0) return true;
  return targets.some(
    target =>
      target.type === "character" ||
      target.type === "vehicle" ||
      (!!appliedTo && !!target.uuid && !appliedTo.includes(target.uuid))
  );
}

/**
 * The one user whose client opens a roll on its own for a character (Prompt for defense, Open requested
 * rolls): the active player it is assigned to; else the first active non-GM owner, by id; else nobody,
 * and the card's buttons stay. A GM is never prompted: the GM watching is not the one acting.
 * @param {object} options
 * @param {string} options.actorId   The character's id.
 * @param {string[]} options.owners  Ids of the users who own it.
 * @param {{id: string, active: boolean, isGM: boolean, characterId: string|null}[]} options.users
 * @returns {string|null}
 */
export function promptUserId({ actorId, owners = [], users = [] }) {
  const players = users.filter(user => user.active && !user.isGM);
  const assigned = players.find(user => user.characterId === actorId);
  if (assigned) return assigned.id;
  const owner = players
    .filter(user => owners.includes(user.id))
    .map(user => user.id)
    .sort()[0];
  return owner ?? null;
}
