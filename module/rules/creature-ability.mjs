/**
 * Pure helpers for creature abilities and the follow-ups of NPC attacks: what an ability's defense
 * puts on the attack card, and what a defender's row on that card still offers. No Foundry globals:
 * covered by unit tests.
 */
import { hitLanded } from "./automation.mjs";

/** The fields of an NPC attack that an ability's defense fills in. */
const HAZARD_KEYS = ["wound", "count", "onDodge", "ignoreArmor", "level", "area", "stat"];

/**
 * An ability's defense as the attack the card is built from.
 * @param {{name: string, id: string, defense: object}} ability
 * @returns {object}
 */
export function abilityHazard({ id, name, defense }) {
  const hazard = { id, name };
  for (const key of HAZARD_KEYS) hazard[key] = defense[key];
  hazard.onDodge = defense.onDodge || null;
  hazard.poolDamage = { stat: defense.poolDamage?.stat ?? "", amount: defense.poolDamage?.amount ?? 0 };
  return hazard;
}

/**
 * Whether an item can follow another on a defender: an attack, or an action that calls for a defense.
 * @param {{kind: string, defense: {roll: boolean}}} system
 * @returns {boolean}
 */
export function canFollow(system) {
  return system?.kind === "attack" || (system?.kind === "action" && !!system.defense?.roll);
}

/** The fields of a legacy NPC attack that become the item's defense. */
const LEGACY_DEFENSE = ["wound", "count", "onDodge", "ignoreArmor", "level", "area", "stat"];

/**
 * The creature ability item an NPC's legacy attack (`system.attacks`, before 0.2) becomes: an attack whose
 * defense holds the attack's fields, with the same id so cards and links that named it still find it.
 * @param {object} attack  A legacy attack row.
 * @param {number} index  Its place in the list, for the item's sort.
 * @param {string} unnamed  The name of an attack that had none (localized by the caller).
 * @returns {object}  Item creation data.
 */
export function attackItemData(attack, index, unnamed) {
  const defense = { roll: true };
  for (const key of LEGACY_DEFENSE) if (attack[key] !== undefined) defense[key] = attack[key];
  defense.onDodge = attack.onDodge || "";
  defense.poolDamage = { stat: attack.poolDamage?.stat ?? "", amount: attack.poolDamage?.amount ?? 0 };
  return {
    // A malformed id (not 16 letters and digits) would make Foundry drop the item: a new one is made.
    ...(/^[a-zA-Z0-9]{16}$/.test(attack.id ?? "") ? { _id: attack.id } : {}),
    name: attack.name || unnamed,
    type: "creatureAbility",
    sort: (index + 1) * 100000,
    system: { kind: "attack", defense, then: [...(attack.then ?? [])], thenOn: attack.thenOn ?? "damage" }
  };
}

/** `@Ability[itemId]{label}`: a link in an NPC's text that uses one of its creature abilities. */
export const ABILITY_PATTERN = /@Ability\[([^\]]+)\](?:\{([^}]*)\})?/g;

/**
 * The ids of the abilities a text links with `@Ability[...]`.
 * @param {...string} texts  HTML or Markdown.
 * @returns {Set<string>}
 */
export function linkedAbilityIds(...texts) {
  const ids = new Set();
  for (const text of texts)
    for (const match of String(text ?? "").matchAll(ABILITY_PATTERN)) ids.add(match[1]);
  return ids;
}

/**
 * The follow-ups an item names that the NPC still has, in the item's order, leaving out the items of the
 * chain that led to this use (itself included), so follow-ups never loop (A → B → A).
 * @param {string[]} then  Item ids.
 * @param {Array<{id: string, name: string, system: object}>} abilities  The NPC's creature abilities.
 * @param {string[]} [chain]  Ids of the items already used in this chain.
 * @returns {{id: string, name: string}[]}
 */
export function followUpsOf(then = [], abilities = [], chain = []) {
  const byId = new Map(abilities.map(item => [item.id, item]));
  const used = new Set(chain);
  return [...new Set(then)]
    .filter(id => !used.has(id))
    .map(id => byId.get(id))
    .filter(item => item && canFollow(item.system))
    .map(({ id, name }) => ({ id, name }));
}

/**
 * Whether a row still waits on something: a defense being rolled, a verdict, or a row whose hit went to
 * someone else or was given back.
 * @param {object} result  The row as it stands now (`currentResult`).
 * @returns {boolean}
 */
function settled(result) {
  return (
    !!result && !result.pending && !result.awaiting && !result.takenBy && !result.undone && !!result.outcome
  );
}

/**
 * Whether the defender failed the defense: the hazard got through in full (INT-37).
 * @param {object} result  The row as it stands now (`currentResult`).
 * @returns {boolean}
 */
export function defenseFailed(result) {
  return settled(result) && result.outcome === "taken";
}

/**
 * Whether an attack's follow-ups start on this row. `damage`: the attack hurt the defender (a wound or
 * Pool damage is on the sheet). `touch`: also when it was blocked rather than dodged, since a touch
 * attack's extra effects still apply on a successful block (p. 306; INT-37).
 * @param {object} result  The row as it stands now (`currentResult`).
 * @param {"damage"|"touch"} thenOn
 * @returns {boolean}
 */
export function followUpReady(result, thenOn = "damage") {
  if (!settled(result)) return false;
  if (hitLanded(result.hit)) return true;
  if (thenOn !== "touch") return false;
  return result.outcome === "taken" || ["block", "shield"].includes(result.defense);
}

/**
 * What a defender's row on an attack card still offers: the ability's effects (after a failed defense)
 * and the attack's follow-ups (once their trigger is met), leaving out those already done.
 * @param {object} result  The row as it stands now (`currentResult`), with `effectsApplied` and `followed`.
 * @param {{effects?: object[], then?: {id: string, name: string}[], thenOn?: string}} card
 * @returns {{effects: boolean, followUps: {id: string, name: string}[]}}
 */
export function rowExtras(result, card) {
  const effects = !!card.effects?.length && !result?.effectsApplied && defenseFailed(result);
  const followed = new Set(result?.followed ?? []);
  const followUps =
    card.then?.length && followUpReady(result, card.thenOn)
      ? card.then.filter(entry => !followed.has(entry.id))
      : [];
  return { effects, followUps };
}
