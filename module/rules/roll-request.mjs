/**
 * Pure rules of a roll request: what stays concealed, when a consequence settles and how a deferred
 * defense turns out. No Foundry globals: covered by unit tests.
 */
import { defenseOutcome } from "./combat.mjs";
import { attackWounds, getResult, poolDamageLands, shieldAllowed } from "./defense-card.mjs";
import { clampDifficulty } from "./task.mjs";

/** Difficulty a request starts at with no target; the GM changes it in the window. */
const DEFAULT_DIFFICULTY = 3;

/**
 * Who a request window lists. Marked characters start checked; with none, the selected tokens do. An
 * unlinked token's actor has its own UUID but its base actor's id: list that character once.
 * @param {object} actors                     Each list holds objects with id, uuid and name.
 * @param {object[]} actors.owned             Characters with a player owner.
 * @param {object[]} actors.controlled        Characters of the selected tokens.
 * @param {object[]} [actors.marked]          Characters marked on the Party Sheet.
 * @returns {{uuid: string, name: string, checked: boolean}[]}
 */
export function rollRequestWho({ owned, controlled, marked = [] }) {
  const markedIds = new Set(marked.map(actor => actor.id));
  const tokens = controlled.filter(actor => !markedIds.has(actor.id));
  const tokenIds = new Set(tokens.map(actor => actor.id));
  const rest = owned.filter(actor => !markedIds.has(actor.id) && !tokenIds.has(actor.id));
  const actors = new Map([...rest, ...tokens, ...marked].map(actor => [actor.uuid, actor]));
  const checked = new Set((marked.length ? marked : controlled).map(actor => actor.uuid));
  return [...actors.values()]
    .map(({ uuid, name }) => ({ uuid, name, checked: checked.has(uuid) }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

/**
 * Whether a task's difficulty and outcome are still withheld from the player.
 * @param {{visibility: string, revealed: boolean}} [request]
 * @returns {boolean}
 */
export function isConcealed(request) {
  return !!request && request.visibility !== "visible" && !request.revealed;
}

/**
 * Whether a consequence applies on the roll; otherwise it waits for the GM's Reveal.
 * @param {string} visibility
 * @returns {boolean}
 */
export function settlesOnRoll(visibility) {
  return visibility === "visible";
}

/**
 * Whether a task card can still be rerolled: a Reveal settles a concealed request.
 * @param {{visibility: string, revealed: boolean}} [request]
 * @returns {boolean}
 */
export function rerollOpen(request) {
  return !request || request.visibility === "visible" || !request.revealed;
}

/**
 * Whether the player rolled another Pool than the one requested. A hazard requests none.
 * @param {{requestedStat?: string|null}} [request]
 * @param {string} stat
 * @returns {boolean}
 */
export function poolChanged(request, stat) {
  return !!request?.requestedStat && request.requestedStat !== stat;
}

/**
 * Starting difficulty of a request: the target's level (p. 291), or an average task.
 * @param {number} [level]
 * @param {import("./task.mjs").TaskLimits} [limits]  Up to 15 with really impossible tasks.
 * @returns {number}
 */
export function requestDifficulty(level, limits) {
  return Number.isFinite(level) ? clampDifficulty(level, limits) : DEFAULT_DIFFICULTY;
}

/**
 * Whether a card action runs on this client or goes to the active GM. An action that writes runs on one
 * client only, whose write queue stops a second click, here or on another client, from repeating it. With
 * no GM connected, who can do it alone still does.
 * @param {object} options
 * @param {boolean} [options.activeGMOnly=false]  The action is reserved for the active GM.
 * @param {boolean} [options.hasActiveGM=true]    A GM is connected.
 * @param {boolean} options.isActiveGM            This user is the active GM.
 * @param {boolean} options.local                 This user can otherwise do it alone.
 * @returns {boolean}
 */
export function runsOnThisClient({ activeGMOnly = false, hasActiveGM = true, isActiveGM, local }) {
  return activeGMOnly && hasActiveGM ? isActiveGM : local;
}

/**
 * Whether a request can be sent. With no characters chosen it is open: anyone with one can answer.
 * @param {object} request
 * @param {string[]} request.actors
 * @param {boolean} request.pickedPool   A Pool is chosen or, on a hazard, Block or Dodge.
 * @param {{wound?: string|null, poolDamage?: {stat?: string|null, amount?: number}}|null} [request.hazard]
 * @returns {{valid: boolean, reason?: "noPool"|"noConsequence"|"noDamagePool"}}
 */
export function validateRequest({ pickedPool, hazard }) {
  if (!pickedPool) return { valid: false, reason: "noPool" };
  if (hazard && !hazard.wound && !(hazard.poolDamage?.amount > 0)) {
    return { valid: false, reason: "noConsequence" };
  }
  if (hazard?.poolDamage?.amount > 0 && !hazard.poolDamage.stat) {
    return { valid: false, reason: "noDamagePool" };
  }
  return { valid: true };
}

/**
 * The characters a request card has a row for: those chosen, or on an open request who answered.
 * @param {{actors: string[], results?: Record<string, object>}} card
 * @returns {string[]}  Actor UUIDs.
 */
export function requestRows({ actors, results = {} }) {
  return actors.length ? actors : Object.values(results).map(result => result.actor);
}

/**
 * Whether the request card shows its difficulty to everyone. A concealed one waits for every row to
 * be revealed, so an open one never does: someone may still answer. A task card revealed earlier
 * shows it to whoever reads that card.
 * @param {{visibility: string, actors: string[], results?: Record<string, object>}} card
 * @returns {boolean}
 */
export function announcesDifficulty({ visibility, actors, results }) {
  if (settlesOnRoll(visibility)) return true;
  return actors.length > 0 && actors.every(uuid => getResult(results, uuid)?.revealed);
}

/**
 * Which rows of a request the GM can reveal now. Unanswered, pending and revealed rows are skipped; a
 * row whose task card was deleted is reported instead. Not defending has no card and is always ready.
 * @param {Record<string, object>} [results]
 * @param {(id: string) => boolean} messageExists
 * @returns {{ready: string[], missing: string[]}}  Actor UUIDs.
 */
export function revealableActors(results = {}, messageExists) {
  const ready = [];
  const missing = [];
  for (const result of Object.values(results)) {
    if (result.pending || result.revealed) continue;
    if (result.messageId && !messageExists(result.messageId)) missing.push(result.actor);
    else if (result.messageId || result.defense) ready.push(result.actor);
  }
  return { ready, missing };
}

/**
 * Whether the card offers Reveal all: with a single row waiting, that row's own Reveal is enough.
 * @param {boolean} deferred   The request settles at Reveal.
 * @param {{ready: string[], missing: string[]}} revealable  From `revealableActors`.
 * @returns {boolean}
 */
export function showRevealAll(deferred, { ready, missing }) {
  return deferred && ready.length + missing.length > 1;
}

/**
 * How a defense rolled earlier turns out at Reveal. A shield counts as a block and takes the wound
 * the block would have let through, if it can.
 * @param {object} options
 * @param {"block"|"dodge"|"shield"|"stat"|"none"} options.defense
 * @param {string|null} options.wound          Severity of the incoming wound.
 * @param {boolean} options.success            Whether the defense roll succeeded.
 * @param {boolean} [options.shieldUsable=false]
 * @param {number} [options.count=1]          Wounds the attack inflicts.
 * @param {string|null} [options.onDodge=null]  Wound taken even on a successful dodge (INT-24).
 * @param {boolean} [options.ignoreArmor=false]  Pool damage that ignores Armor (GM p. 156).
 * @returns {{wound: string|null, wounds: string[], outcome: "avoided"|"reduced"|"taken", shield: boolean, poolDamage: boolean}}
 */
export function deferredDefense({
  defense,
  wound,
  success,
  shieldUsable = false,
  count = 1,
  onDodge = null,
  ignoreArmor = false
}) {
  const held = defense !== "none" && success;
  const result = { defense, success: held };
  let wounds = attackWounds({ wound, count, onDodge }, result);
  // The outcome is the main wound's; an onDodge wound comes on top (INT-24).
  let taken = attackWounds({ wound, count }, result)[0] ?? null;
  const shield = defense === "shield" && held && !!taken && shieldUsable && shieldAllowed(count);
  if (shield) {
    taken = null;
    wounds = [];
  }
  const outcome = shield ? "avoided" : defenseOutcome(wound ?? null, taken, held);
  // INT-20: Pool damage comes with any hit, i.e. unless the attack was avoided entirely; Pool damage
  // that ignores Armor lands through a block or dodge (GM p. 156).
  const poolDamage =
    (ignoreArmor || !shield) && poolDamageLands({ outcome, ignoreArmor, defense, success: held });
  return { wound: wounds[0] ?? null, wounds, outcome, shield, poolDamage };
}
