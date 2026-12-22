/**
 * Pure Active Effect helpers: which effects a recovery ends, when an item's passive effect is not in
 * use, and a Pool against a maximum an effect lowered. No Foundry globals: covered by unit tests.
 */
import { CYPHER } from "../config.mjs";
import { isAttackRoll, ruleRow } from "./attack.mjs";

/** The recoveries that end effects, shortest first. The one-action recovery ends none. */
const THRESHOLDS = Object.freeze(Object.keys(CYPHER.recoveryExpiry));

/**
 * The expiry events a recovery fires: its own and those of every shorter threshold, since an effect
 * lasts "until you use a ten-minute or longer recovery". The one-action recovery fires none.
 * @param {string} key  Key in `CYPHER.recoveries`.
 * @returns {string[]}
 */
export function recoveryExpiryEvents(key) {
  const index = THRESHOLDS.indexOf(key);
  return THRESHOLDS.slice(0, index + 1).map(threshold => CYPHER.recoveryExpiry[threshold].event);
}

/**
 * The effects a recovery ends: those whose end is one of its events. An effect that also has a duration
 * still running keeps going, as in core (the event only ends it once the duration is reached).
 * @template {{expiry?: string|null, remaining?: number|null}} T
 * @param {T[]} effects  Each with its `duration.expiry` and `duration.remaining`.
 * @param {string} key   The recovery used.
 * @returns {T[]}
 */
export function endedByRecovery(effects, key) {
  const events = recoveryExpiryEvents(key);
  return effects.filter(
    ({ expiry, remaining }) => events.includes(expiry) && !(Number.isFinite(remaining) && remaining > 0)
  );
}

/**
 * Why an item's passive effect does not reach its owner: the item is not equipped (only for types that
 * can be), a shield is broken, or an artifact is depleted. Everything else is always in use.
 * @param {{type: string, system: object}} item
 * @returns {"unequipped"|"broken"|"depleted"|null}
 */
export function suppressionReason({ type, system = {} }) {
  if (system.equipped === false) return "unequipped";
  if (type === "equipment" && system.shield && system.broken) return "broken";
  if (type === "artifact" && system.depleted) return "depleted";
  return null;
}

/**
 * A Pool's current value against a maximum an effect lowered (INT-34): never above that maximum while
 * it is lowered. With the maximum as stored or raised, the value is left alone: raising it adds no
 * points, and a stored value above its maximum (Perfected Form, p. 227) stays.
 * @param {object} pool
 * @param {number} pool.value      The stored value.
 * @param {number} pool.max        The maximum after effects.
 * @param {number} pool.sourceMax  The stored maximum.
 * @returns {number}
 */
export function clampedPool({ value, max, sourceMax }) {
  return max < sourceMax ? Math.min(value, Math.max(max, 0)) : value;
}

/**
 * Where an effect is listed and why: Active, or Inactive with the reason. A reason from the item comes
 * first (the switch cannot bring the effect back), then an ended duration, then the switch.
 * @param {object} effect
 * @param {boolean} effect.disabled
 * @param {string|null} [effect.reason]   From `suppressionReason`.
 * @param {boolean} [effect.expired]
 * @returns {{active: boolean, reason: "unequipped"|"broken"|"depleted"|"expired"|"off"|null}}
 */
export function effectState({ disabled, reason = null, expired = false }) {
  const why = reason ?? (expired ? "expired" : disabled ? "off" : null);
  return { active: !why, reason: why };
}

/** The rule change types an effect may carry, each turned into a task row. */
export const RULE_CHANGE_TYPES = Object.freeze(["ease", "hinder", "asset", "damage"]);

/**
 * Whether a fixed scope fits the roll, and the stats its row is limited to. A tag (any other text) is
 * not a fixed scope: `null`.
 * @param {string} scope
 * @param {object} context  What the roll is (see `RollContext` in superhero.mjs) plus `itemId`.
 * @param {string|null} itemId  The item that holds the effect.
 * @returns {{match: boolean, stats: string[]|null}|null}
 */
function fixedScope(scope, context, itemId) {
  const { kind = "stat", melee = false } = context;
  const stats = Object.keys(CYPHER.stats);
  if (scope === "all") return { match: true, stats: null };
  // A stat row keeps its stat: the dialog hides it when the player switches to another one.
  if (stats.includes(scope)) return { match: true, stats: [scope] };
  if (scope === "defense") return { match: kind === "defense", stats: null };
  // Block and dodge (p. 306), not a stat defense such as Might defense against poison.
  if (scope === "defense:block" || scope === "defense:dodge") {
    return { match: kind === "defense" && context.defense === scope.slice(8), stats: null };
  }
  if (scope.startsWith("defense:") && stats.includes(scope.slice(8))) {
    return { match: kind === "defense", stats: [scope.slice(8)] };
  }
  if (scope === "attack") return { match: isAttackRoll(context), stats: null };
  if (scope === "attack:ability") return { match: kind === "ability" && isAttackRoll(context), stats: null };
  if (scope.startsWith("attack:")) return attackScope(scope.slice(7).split(":"), context, melee);
  if (scope === "initiative") return { match: kind === "initiative", stats: null };
  if (scope === "item") return { match: !!itemId && context.itemId === itemId, stats: null };
  return null;
}

/**
 * An attack scope: every condition must fit the weapon used. A condition is `melee`, `ranged`, a weight
 * (`light`, `medium`, `heavy`) or a family (`CYPHER.weaponFamilies`), so `attack:light:melee` is "light
 * melee weapons" and `attack:axe` is "axes". The roll cannot tell a throw from a melee swing, so a scope
 * with `thrown` gives an unticked row the player ticks when throwing. An unknown condition never fits.
 * @param {string[]} conditions
 * @param {object} context  The attack's `melee`, `weight` and `families`.
 * @param {boolean} melee
 * @returns {{match: boolean, stats: null, unticked?: boolean}}
 */
function attackScope(conditions, context, melee) {
  const families = new Set(context.families ?? []);
  const fits = condition => {
    if (condition === "melee") return melee;
    if (condition === "ranged") return context.melee === false;
    if (condition in CYPHER.weaponWeights) return context.weight === condition;
    if (condition in CYPHER.weaponFamilies) return families.has(condition);
    return false;
  };
  const match = context.kind === "attack" && conditions.length > 0 && conditions.every(fits);
  return { match, stats: null, unticked: conditions.includes("thrown") };
}

/**
 * Rule changes collected from effects (`cypher.ease`, `cypher.hinder`, `cypher.asset`, `cypher.damage`)
 * as task rows. A fixed scope that does not fit the roll gives no row; one that fits gives a checked row
 * (`presetRules` unticks it with Pre-check rule rows off). A tag gives a checked row when it names the
 * picked skill and an unticked one otherwise. Damage rows only on attacks that deal damage. Nothing is summed without a row.
 * @param {Array<{type: string, key: string, value: string|number, name: string, itemId?: string|null,
 *   effectId?: string}>} changes
 * @param {object} context  The roll context, with `itemId` for a roll made with an item.
 * @returns {import("./attack.mjs").TaskRule[]}
 */
export function effectRules(changes = [], context = {}) {
  const rows = [];
  changes.forEach((change, index) => {
    const type = String(change.type ?? "").replace(/^cypher\./, "");
    if (!RULE_CHANGE_TYPES.includes(type)) return;
    const value = Math.trunc(Number(change.value));
    if (!Number.isFinite(value) || value <= 0) return;
    if (type === "damage" && (!isAttackRoll(context) || context.noDamage)) return;
    const scope = String(change.key ?? "")
      .trim()
      .toLowerCase();
    if (!scope) return;
    const fixed = fixedScope(scope, context, change.itemId ?? null);
    if (fixed && !fixed.match) return;
    const checked = fixed
      ? !fixed.unticked
      : scope ===
        String(context.skillName ?? "")
          .trim()
          .toLowerCase();
    const field = { ease: "ease", hinder: "hinder", asset: "assets", damage: "damage" }[type];
    const name = `${type.charAt(0).toUpperCase()}${type.slice(1)}`;
    rows.push(
      ruleRow("effect", {
        id: `effect-${change.effectId ?? "x"}-${index}`,
        [field]: value,
        checked,
        stats: fixed?.stats ?? null,
        reason: `CYPHER.Rule.Effect.${name}`,
        source: change.name,
        data: { name: change.name, value, scope: change.key }
      })
    );
  });
  return rows;
}

/** Who a template (an item's effect applied on use) goes to. */
export const EFFECT_TARGETS = Object.freeze(["self", "other"]);

/**
 * Who an item's template goes to: `flags.cypher.target`, yourself unless it says another creature.
 * @param {object} [flags]  The effect's flags.
 * @returns {"self"|"other"}
 */
export function templateTarget(flags = {}) {
  return flags?.cypher?.target === "other" ? "other" : "self";
}

/**
 * The data of the copy a template puts on an actor when its item is used: the template as it is, no
 * longer passive, with the item as its origin, the template's id (so using the item again replaces the
 * copy) and the item's name for when the item is gone (a used cypher).
 * @param {object} template  The template's data (`toObject()`).
 * @param {{uuid: string, name: string}} item
 * @returns {object}
 */
export function templateCopy(template, item) {
  const { _id, ...data } = plainCopy(template);
  delete data._stats;
  const cypher = { ...(data.flags?.cypher ?? {}) };
  delete cypher.target;
  return {
    ...data,
    transfer: false,
    disabled: false,
    origin: item.uuid,
    flags: { ...data.flags, cypher: { ...cypher, template: _id, sourceName: item.name } }
  };
}

/** A deep copy of plain data. */
function plainCopy(data) {
  return JSON.parse(JSON.stringify(data ?? {}));
}

/**
 * The effects on an actor a new copy of a template replaces: earlier copies of the same template from
 * the same item. Copies do not stack.
 * @param {{id: string, origin?: string|null, template?: string|null}[]} effects
 * @param {{origin: string, template: string}} copy
 * @returns {string[]}  Their ids.
 */
export function replacedCopies(effects, { origin, template }) {
  return effects.filter(effect => effect.origin === origin && effect.template === template).map(e => e.id);
}

/**
 * The targets a template for another creature reaches with no click (Effects on targets): once the
 * task's success is known (at once when the use rolls nothing), once per template.
 * @param {object} options
 * @param {boolean} options.enabled             The setting, stored on the card at the use.
 * @param {boolean|null} options.success        The task's success; null while unknown.
 * @param {boolean} options.rolled              Whether the use made a task roll.
 * @param {boolean} options.applied             Whether the template was already applied.
 * @param {string[]} [options.targets]          The targets stored at the use.
 * @returns {string[]}
 */
export function autoEffectTargets({ enabled, success, rolled, applied, targets = [] }) {
  if (!enabled || applied || (rolled && success !== true)) return [];
  return [...targets];
}
