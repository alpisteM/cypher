/**
 * Pure Active Effect helpers: which effects a recovery ends, when an item's passive effect is not in
 * use, and a Pool against a maximum an effect lowered. No Foundry globals: covered by unit tests.
 */
import { CYPHER } from "../config.mjs";
import { ruleRow } from "./attack.mjs";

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
  if (scope.startsWith("defense:") && stats.includes(scope.slice(8))) {
    return { match: kind === "defense", stats: [scope.slice(8)] };
  }
  if (scope === "attack") return { match: kind === "attack", stats: null };
  if (scope === "attack:melee") return { match: kind === "attack" && melee, stats: null };
  if (scope === "attack:ranged") return { match: kind === "attack" && context.melee === false, stats: null };
  if (scope === "initiative") return { match: kind === "initiative", stats: null };
  if (scope === "item") return { match: !!itemId && context.itemId === itemId, stats: null };
  return null;
}

/**
 * Rule changes collected from effects (`cypher.ease`, `cypher.hinder`, `cypher.asset`, `cypher.damage`)
 * as task rows. A fixed scope that does not fit the roll gives no row; one that fits gives a checked row
 * (`presetRules` unticks it with Pre-check rule rows off). A tag gives a checked row when it names the
 * picked skill and an unticked one otherwise. Damage rows only on attacks. Nothing is summed without a row.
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
    if (type === "damage" && context.kind !== "attack") return;
    const scope = String(change.key ?? "")
      .trim()
      .toLowerCase();
    if (!scope) return;
    const fixed = fixedScope(scope, context, change.itemId ?? null);
    if (fixed && !fixed.match) return;
    const checked = fixed
      ? true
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
