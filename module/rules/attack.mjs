import { CYPHER } from "../config.mjs";

/**
 * @typedef {{key: string, ease: number, hinder: number, assets: number, checked: boolean,
 *   stats: string[]|null, reason: string, data?: object, detected?: boolean}} TaskRule
 * `stats` null = applies to any stat; `reason` is an i18n key; `data` is format data for it.
 * `xp`, on a row that has it, is what the roll costs when the row is checked.
 * `source` names where the steps come from in a breakdown: an i18n key or an item's name.
 * `damage`, on a row that has it, is added to an attack's damage when the row is checked (power shifts).
 */

const has = (collection, value) => (collection ? new Set(collection).has(value) : false);

/**
 * Light weapons are always freely used; heavier ones need the weight or a family from the type. A weapon
 * whose inability is cancelled (Real World, p. 39) is freely used too, with no easing from training.
 */
export function freelyUsesWeapon(
  { weight, families = [], inabilityCancelled = false },
  { weapons = [], typeFamilies = [] } = {}
) {
  if (inabilityCancelled || weight === "light" || has(weapons, weight)) return true;
  const known = new Set(typeFamilies ?? []);
  return (families ?? []).some(family => known.has(family));
}

/**
 * The weapon an artifact's weapon block makes it (Magic Sword, GM's Guide p. 135: "functions as a normal
 * weapon of its kind"), or null when the block is off. Shaped like a weapon's data.
 * @param {{enabled: boolean, weight: string, damage: number|null, range: string, families?: Iterable<string>}} block
 * @returns {{weight: string, damage: number|null, range: string, families: Set<string>,
 *   inabilityCancelled: boolean, effectiveDamage: number}|null}
 */
export function artifactWeapon(block) {
  if (!block?.enabled) return null;
  const { weight, damage, range, families } = block;
  return {
    weight,
    damage,
    range,
    families: new Set(families ?? []),
    inabilityCancelled: false,
    effectiveDamage: damage ?? CYPHER.weaponWeights[weight]?.damage ?? 0
  };
}

/**
 * The weapon data an item attacks with: a weapon's own, a weapon artifact's block, or null.
 * @param {{type: string, system: object}} item
 * @returns {object|null}
 */
export function weaponStats(item) {
  if (item?.type === "weapon") return item.system;
  if (item?.type === "artifact") return item.system.attack ?? null;
  return null;
}

/**
 * Whether an attack with a weapon is melee: one with immediate range, unless it shoots (a projectile or
 * energy weapon such as a shotgun, immediate range, p. 240).
 * @param {{range: string, families?: Iterable<string>}} weapon
 * @returns {boolean}
 */
export function isMeleeWeapon({ range, families = [] }) {
  return (
    range === "immediate" && ![...(families ?? [])].some(family => CYPHER.rangedFamilies.includes(family))
  );
}

export function freelyUsesArmor(weight, armorWeights = []) {
  return has(armorWeights, weight);
}

export const ruleRow = (key, fields) => {
  const name = `${key.charAt(0).toUpperCase()}${key.slice(1)}`;
  return {
    key,
    ease: 0,
    hinder: 0,
    assets: 0,
    checked: false,
    stats: null,
    reason: `CYPHER.Rule.${name}`,
    source: `CYPHER.RuleSource.${name}`,
    ...fields
  };
};

/** Task rows for an attack with a weapon; the dialog shows them as checkboxes. */
export function weaponRules(weapon, proficiency) {
  const rules = [];
  const free = freelyUsesWeapon(weapon, proficiency);
  if (weapon.weight === "light") rules.push(ruleRow("light", { ease: 1, checked: true }));
  else if (weapon.weight === "heavy") rules.push(ruleRow("heavy", { checked: true }));
  if (!free) rules.push(ruleRow("notFreelyUsed", { hinder: 1, checked: true }));
  rules.push(...attackRules());
  return rules;
}

/**
 * Task rows any attack can use: a weapon's start unticked, an ability's as its data says.
 * @param {{area?: boolean, ignoreArmor?: boolean}} [attack]  An ability's attack data.
 * @returns {TaskRule[]}
 */
export function attackRules({ area = false, ignoreArmor = false } = {}) {
  return [
    ruleRow("area", { checked: area }),
    ruleRow("ignoreArmor", { checked: ignoreArmor }),
    ruleRow("luckyShot", { hinder: CYPHER.luckyShotHinder, xp: CYPHER.xp.luckyShot })
  ];
}

/**
 * Whether a roll is an attack: one with a weapon, or an ability that attacks.
 * @param {import("./superhero.mjs").RollContext} context
 * @returns {boolean}
 */
export function isAttackRoll({ kind, attack = false } = {}) {
  return kind === "attack" || (kind === "ability" && attack);
}

/**
 * Armor worn but not freely used hinders every Speed task by its steps (INT-18: dodge already carries
 * the armor hindrance, so it is never doubled).
 */
export function armorSpeedRule(armor, armorWeights, { defense } = {}) {
  if (!armor || defense === "dodge") return null;
  if (freelyUsesArmor(armor.weight, armorWeights)) return null;
  return ruleRow("armorNotFreelyUsed", { hinder: armor.steps, stats: ["speed"], checked: true });
}

/**
 * Task rows for a block or a dodge. Armor eases block rolls and hinders dodge rolls by its steps; dodging
 * an area attack is hindered by one more step. The rows are tied to the defense's stat (INT-18): on
 * another stat the roll is no longer that defense.
 * @param {"block"|"dodge"} defense
 * @param {object} [options]
 * @param {{steps: number}} [options.armor]  The worn armor's data.
 * @param {string} [options.armorName]
 * @param {boolean} [options.area=false]     Whether the attack is an area attack.
 * @returns {TaskRule[]}
 */
export function defenseRules(defense, { armor, armorName, area = false } = {}) {
  const stats = [CYPHER.defenses[defense].stat];
  const isBlock = defense === "block";
  const rules = [];
  if (armor) {
    rules.push(
      ruleRow(isBlock ? "armorBlock" : "armorDodge", {
        [isBlock ? "ease" : "hinder"]: armor.steps,
        stats,
        checked: true,
        source: armorName,
        data: { name: armorName, steps: armor.steps }
      })
    );
  }
  if (area && !isBlock) rules.push(ruleRow("areaDodge", { hinder: 1, stats, checked: true }));
  return rules;
}

/**
 * Task rows any defense can use, left to the player: guarding eases every defense (p. 309). A drawn
 * attack (hindered by 2, p. 308) is rare and goes in Other hindering steps by hand.
 * @param {string} stat  The defense's stat.
 * @returns {TaskRule[]}
 */
export function cooperativeDefenseRules(stat) {
  const stats = [stat];
  return [ruleRow("guarding", { ease: 1, stats })];
}

/**
 * What worn armor does to rolls, for the sheet: the steps on block and dodge, and those on every Speed
 * task when the armor is not freely used.
 * @returns {{steps: number, speed: number}|null}  Null with no armor.
 */
export function armorEffects(armor, armorWeights) {
  if (!armor) return null;
  return { steps: armor.steps, speed: armorSpeedRule(armor, armorWeights)?.hinder ?? 0 };
}

/**
 * Which way a row moves the difficulty, for its colour in the dialog.
 * @param {TaskRule} rule
 * @returns {"eases"|"hinders"|null}  Null for a row with no steps.
 */
export function ruleEffect({ ease = 0, hinder = 0, assets = 0 }) {
  if (ease > 0 || assets > 0) return "eases";
  return hinder > 0 ? "hinders" : null;
}

/**
 * The wound hindrance as a task row (one step per wound step), so the player sees it and can leave it
 * out like any other detected rule.
 * @param {number} hindrance  Steps from the character's wounds.
 * @returns {TaskRule|null}   Null with no wound hindrance.
 */
export function woundRule(hindrance) {
  if (!(hindrance > 0)) return null;
  return ruleRow("wounds", { hinder: hindrance, checked: true, data: { steps: hindrance } });
}

/**
 * The rows the dialog shows. The rows the system detects (weapon, armor, area, wounds) arrive checked.
 * With the Pre-check rule rows automation off they still show, but unchecked and marked `detected`, so
 * the player ticks what applies and the card can list what was left out. Rows that are always the
 * table's call (guarding, lucky shot) are unchecked either way.
 * @param {TaskRule[]} rules
 * @param {boolean} detected  Whether the detected rows arrive checked.
 * @returns {TaskRule[]}
 */
export function presetRules(rules, detected) {
  return detected
    ? rules
    : rules.map(rule => (rule.checked ? { ...rule, checked: false, detected: true } : rule));
}

/** The detected rows the player left unticked that apply to `stat`, as `{reason, data}` for the card. */
export function untickedRules(rules, stat) {
  return rules
    .filter(rule => rule.detected && !rule.checked && (!rule.stats || rule.stats.includes(stat)))
    .map(({ reason, data }) => ({ reason, data }));
}

/** The checked rows that apply to `stat`. */
export function activeRules(rules, stat) {
  return rules.filter(rule => rule.checked && (!rule.stats || rule.stats.includes(stat)));
}

/** Sums the checked rows that apply to `stat`. */
export function applyRules(rules, stat) {
  const total = {
    ease: 0,
    hinder: 0,
    assets: 0,
    xp: 0,
    damage: 0,
    area: false,
    ignoreArmor: false,
    difficulty: null
  };
  for (const rule of activeRules(rules, stat)) {
    total.ease += rule.ease;
    total.hinder += rule.hinder;
    total.assets += rule.assets;
    total.xp += rule.xp ?? 0;
    total.damage += rule.damage ?? 0;
    if (rule.key === "area") total.area = true;
    if (rule.key === "ignoreArmor") total.ignoreArmor = true;
    // A target's modification replaces the difficulty; the highest ticked one wins.
    if (rule.difficulty != null) total.difficulty = Math.max(total.difficulty ?? 0, rule.difficulty);
  }
  return total;
}

/** Which NPC modifications apply to an attack roll, and which to any other task. */
const MODIFICATION_TASKS = {
  attack: ["mightDefense", "speedDefense", "intellectDefense"],
  other: ["perception", "stealth", "interaction", "other"]
};

/**
 * A targeted NPC's modifications as task rows, always unticked: the player ticks the one that applies and
 * it sets the task's difficulty to that level. The NPC's own attack modification is never offered (it is
 * the NPC's roll).
 * @param {Array<{id: string, task: string, level: number, label: string}>} list
 * @param {{attack: boolean}} options  Whether the roll is an attack.
 * @returns {TaskRule[]}
 */
export function modificationRules(list = [], { attack }) {
  const tasks = MODIFICATION_TASKS[attack ? "attack" : "other"];
  return list
    .filter(mod => tasks.includes(mod.task))
    .map(({ id, task, level, label }) =>
      ruleRow("targetModification", {
        id: `mod-${id}`,
        difficulty: level,
        checked: false,
        data: { task, level, label }
      })
    );
}

export function effortDamagePerLevel(area) {
  return area ? CYPHER.effortDamageArea : CYPHER.effortDamage;
}
