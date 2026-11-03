import { CYPHER } from "../config.mjs";

/**
 * The character's values that change the game, flattened by path. Hand edits to these go to chat.
 * @param {object} system  The character's source data.
 * @returns {Record<string, number|boolean>}
 */
export function trackedValues(system) {
  const values = {};
  for (const key of ["tier", "xp", "effort", "cypherLimit", "resourcePoints"]) values[key] = system[key];
  for (const stat of Object.keys(CYPHER.stats)) {
    for (const key of ["value", "max", "edge"]) values[`pools.${stat}.${key}`] = system.pools[stat][key];
  }
  for (const severity of Object.keys(CYPHER.wounds)) {
    for (const key of ["value", "max"]) values[`wounds.${severity}.${key}`] = system.wounds[severity][key];
  }
  for (const key of [...Object.keys(CYPHER.recoveries), "bonus"]) {
    values[`recoveries.${key}`] = system.recoveries[key];
  }
  for (const key of Object.keys(CYPHER.advancements)) {
    values[`advancements.${key}`] = system.advancements[key];
  }
  return values;
}

/**
 * What differs between two sets of tracked values.
 * @param {Record<string, number|boolean>} before
 * @param {Record<string, number|boolean>} after
 * @returns {{path: string, from: number|boolean, to: number|boolean}[]}
 */
export function sheetChanges(before, after) {
  return Object.keys(after)
    .filter(path => before[path] !== after[path])
    .map(path => ({ path, from: before[path], to: after[path] }));
}

/**
 * Add new changes to those waiting to be posted: a value keeps its first "from", and one that ends
 * where it began drops out.
 * @param {{path: string, from: *, to: *}[]} pending
 * @param {{path: string, from: *, to: *}[]} changes
 * @returns {{path: string, from: *, to: *}[]}
 */
export function mergeChanges(pending, changes) {
  const merged = new Map(pending.map(change => [change.path, change]));
  for (const change of changes) {
    const from = merged.get(change.path)?.from ?? change.from;
    merged.set(change.path, { path: change.path, from, to: change.to });
  }
  return [...merged.values()].filter(change => change.from !== change.to);
}

/**
 * The name of a tracked value.
 * @param {string} path
 * @param {(key: string, data?: object) => string} t
 * @returns {string}
 */
function changeLabel(path, t) {
  const [group, key, field] = path.split(".");
  if (group === "pools") {
    const pool = t(CYPHER.stats[key]);
    if (field === "value") return pool;
    return t(field === "max" ? "CYPHER.SheetLog.PoolMax" : "CYPHER.SheetLog.PoolEdge", { pool });
  }
  if (group === "wounds") {
    const wound = t(CYPHER.wounds[key].label);
    return t(field === "max" ? "CYPHER.SheetLog.WoundMax" : "CYPHER.SheetLog.Wounds", { wound });
  }
  if (group === "recoveries") {
    return t(
      key === "bonus" ? "CYPHER.Actor.Character.FIELDS.recoveries.bonus.label" : CYPHER.recoveries[key]
    );
  }
  if (group === "advancements") return t(CYPHER.advancements[key]);
  return t(`CYPHER.Actor.Character.FIELDS.${group}.label`);
}

/**
 * A change as one line for the chat card, such as "Might: 11 → 8".
 * @param {{path: string, from: *, to: *}} change
 * @param {(key: string, data?: object) => string} t
 * @returns {string}
 */
export function changeLine({ path, from, to }, t) {
  const words = path.startsWith("recoveries.")
    ? { true: "CYPHER.SheetLog.Used", false: "CYPHER.SheetLog.Available" }
    : { true: "CYPHER.SheetLog.Bought", false: "CYPHER.SheetLog.NotBought" };
  const shown = value => (typeof value === "boolean" ? t(words[value]) : value);
  return t("CYPHER.SheetLog.Change", { label: changeLabel(path, t), from: shown(from), to: shown(to) });
}
