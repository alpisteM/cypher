/**
 * Vehicles as sets of parts, each part an object (level = Armor and health). Pure rules, no Foundry globals.
 * See docs/rules/15-vehicles.md (Cypher_dev).
 */
import { damageObject } from "./combat.mjs";

/**
 * A part's current level and state.
 * @param {object} part
 * @param {number} part.originalLevel  The part's own level, or the vehicle's.
 * @param {number} [part.lost=0]       Levels lost to damage (may exceed the original level after a level change).
 * @param {number} [part.excess=0]     Damage taken at level 0.
 * @returns {{current: number, state: "intact"|"damaged"|"broken"|"destroyed"}}
 */
export function partState({ originalLevel, lost = 0, excess = 0 }) {
  const current = Math.max(originalLevel - lost, 0);
  let state = "intact";
  if (current === 0) state = excess >= originalLevel ? "destroyed" : "broken";
  else if (lost > 0) state = "damaged";
  return { current, state };
}

/**
 * Damage to one part of a vehicle. The vehicle's Armor reduces the damage first, then the part takes
 * it as an object (INT-26). Ignoring Armor skips only the vehicle Armor, never the part's level.
 * @param {object} part  `{originalLevel, lost, excess}`
 * @param {number} amount
 * @param {object} [options]
 * @param {number} [options.armor=0]
 * @param {boolean} [options.ignoreArmor=false]
 * @returns {{lost: number, excess: number, current: number, before: string, after: string, taken: number}}
 *   `taken` is the levels lost this hit, or the damage added to `excess` at level 0.
 */
export function damageVehiclePart(part, amount, { armor = 0, ignoreArmor = false } = {}) {
  const { originalLevel, lost = 0, excess = 0 } = part;
  const start = partState({ originalLevel, lost, excess });
  // INT-26: vehicle Armor first, then the part's level.
  const damage = Math.max(amount - (ignoreArmor ? 0 : Math.max(armor, 0)), 0);
  const hit = damageObject({ level: start.current, originalLevel, excess }, damage);
  // Keep a `lost` above the original level when the part was already at 0.
  const newLost = start.current === 0 ? lost : originalLevel - hit.level;
  const taken = start.current === 0 ? hit.excess - excess : start.current - hit.level;
  const end = partState({ originalLevel, lost: newLost, excess: hit.excess });
  return {
    lost: newLost,
    excess: hit.excess,
    current: end.current,
    before: start.state,
    after: end.state,
    taken
  };
}

/**
 * The parts an attack can hit: only the shields while any shield is not broken (INT-27), otherwise
 * every part that is not destroyed.
 * @param {Array<{kind: string, state: string}>} parts
 * @returns {Array<object>}
 */
export function targetableParts(parts = []) {
  // INT-27: any shield that is not broken blocks the other parts.
  const shields = parts.filter(p => p.kind === "shields" && p.state !== "broken" && p.state !== "destroyed");
  if (shields.length) return shields;
  return parts.filter(p => p.state !== "destroyed");
}

const down = p => p.state === "broken" || p.state === "destroyed";

/**
 * The consequences that hold for the vehicle now, as keys (the sheet localizes them).
 * @param {Array<{kind: string, state: string}>} parts
 * @returns {string[]} Among `bodyBroken`, `destroyed`, `controlLost`, `controlHindered`, `powerBroken`,
 *   `computerBroken`, `weaponBroken`, `shieldsDown`.
 */
export function vehicleStatus(parts = []) {
  const of = kind => parts.filter(p => p.kind === kind);
  const status = [];
  const bodies = of("body");
  if (bodies.length && bodies.every(p => p.state === "destroyed")) status.push("destroyed");
  else if (bodies.some(down)) status.push("bodyBroken");
  const controls = of("control");
  // INT-27: some but not all controls broken = control hindered by two steps.
  if (controls.length && controls.every(down)) status.push("controlLost");
  else if (controls.some(down)) status.push("controlHindered");
  if (of("power").some(down)) status.push("powerBroken");
  if (of("computer").some(down)) status.push("computerBroken");
  if (of("weapon").some(down)) status.push("weaponBroken");
  if (of("shields").some(down)) status.push("shieldsDown");
  return status;
}

/**
 * What a hit that changed a part's state announces.
 * @param {string} kind
 * @param {string} before
 * @param {string} after
 * @returns {{hint: string, mightRoll: boolean}|null}  `null` unless the part became broken or destroyed.
 */
export function stateChange(kind, before, after) {
  if (before === after || (after !== "broken" && after !== "destroyed")) return null;
  const mightRoll = after === "broken" && (kind === "body" || kind === "weapon");
  return { hint: `${kind}.${after}`, mightRoll };
}

/**
 * Whether breaking a part of this kind leaves a moving vehicle out of control: a body or power source
 * always, a control only once every control part is broken or destroyed (INT-27).
 * @param {string} kind
 * @param {Array<{kind: string, state: string}>} parts  The vehicle's parts after the hit.
 * @returns {boolean}
 */
export function outOfControl(kind, parts = []) {
  if (kind === "body" || kind === "power") return true;
  return kind === "control" && vehicleStatus(parts).includes("controlLost");
}
