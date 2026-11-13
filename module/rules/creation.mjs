/**
 * Pure helpers for character creation: Pool totals, the 6 extra points, focus picks and the warnings
 * the creation wizard shows. Nothing here refuses a choice: the GM may allow exceptions.
 * No Foundry globals: covered by unit tests.
 */
import { CYPHER } from "../config.mjs";

const STATS = Object.keys(CYPHER.stats);

/**
 * Pool maximums: the core 8 in each stat, plus fixed bonuses (type, descriptors) and the extra points.
 * @param {object} options
 * @param {number} [options.base]                         Starting value of each Pool.
 * @param {Array<Record<string, number>>} [options.bonuses]  Pool bonuses by stat.
 * @param {Record<string, number>} [options.extra]         The extra points, by stat.
 * @returns {Record<string, number>}
 */
export function poolTotals({ base = CYPHER.coreCharacter.pool, bonuses = [], extra = {} } = {}) {
  return Object.fromEntries(
    STATS.map(stat => [
      stat,
      base + (extra[stat] ?? 0) + bonuses.reduce((sum, bonus) => sum + (bonus?.[stat] ?? 0), 0)
    ])
  );
}

/**
 * Pool points a sentence item gives to a Pool of the player's choice ("+2 to your Speed or Might
 * Pool"), with the Pool chosen for each; an invalid or missing choice takes the first Pool offered.
 * @param {Array<{points: number, stats: Iterable<string>}>} [poolChoices]
 * @param {string[]} [chosen]   Stat chosen for each entry.
 * @returns {Record<string, number>}
 */
export function poolChoiceBonuses(poolChoices = [], chosen = []) {
  const bonuses = Object.fromEntries(Object.keys(CYPHER.stats).map(stat => [stat, 0]));
  poolChoices.forEach(({ points, stats }, index) => {
    const offered = [...(stats ?? [])];
    const stat = offered.includes(chosen[index]) ? chosen[index] : offered[0];
    if (stat in bonuses) bonuses[stat] += points;
  });
  return bonuses;
}

/**
 * Extra Pool points still to spend; negative when too many were spent.
 * @param {Record<string, number>} extra
 * @returns {number}
 */
export function extraPointsLeft(extra = {}) {
  return CYPHER.creation.extraPoints - STATS.reduce((sum, stat) => sum + (extra[stat] ?? 0), 0);
}

/**
 * A Pool with one set of extra points swapped for another.
 * @param {{max: number, value: number}} pool
 * @param {number} [previous]  Extra points the Pool already holds.
 * @param {number} [next]      Extra points it should hold.
 * @returns {{max: number, value: number}}
 */
export function replaceExtraPoints({ max, value }, previous = 0, next = 0) {
  const change = next - previous;
  return { max: Math.max(max + change, 0), value: Math.max(value + change, 0) };
}

/**
 * Focus abilities a character of this tier holds: 2 at tier 1 and one more for each tier after it.
 * @param {number} tier
 * @returns {number}
 */
export function focusPicksNeeded(tier) {
  return CYPHER.creation.focusPicks + Math.max(tier - 1, 0);
}

/** Skill names compare without case or surrounding spaces. */
const skillKey = name =>
  String(name ?? "")
    .trim()
    .toLowerCase();

/**
 * @typedef {object} CreationPlan
 * @property {string[]} descriptors          Names (or ids) of the chosen descriptors.
 * @property {boolean} secondDescriptor      Whether the species gives a second descriptor (Human).
 * @property {string|null} type
 * @property {string|null} focus
 * @property {Record<string, number>} extra  The 6 extra Pool points, by stat.
 * @property {string[]} coreSkills           The 2 core skills.
 * @property {string} thirdSkill             Optional 3rd skill, taken with an inability.
 * @property {string} inability
 * @property {string[]} grantedSkills        Skills trained by the descriptor, type, focus or species.
 * @property {string[]} focusPicks           Tier 1 focus abilities chosen.
 * @property {"bundle"|"manual"} equipmentRoute
 * @property {Array<{price: string}>} equipment  Items bought by hand.
 * @property {boolean} [realWorld]           Descriptor + profession, with no type or focus (p. 40).
 * @property {string} [profession]
 * @property {string} [professionSkill]      The skill the profession trains.
 * @property {{stat: string, edge: string}} [weakness]  The optional weakness trade (GM's Guide p. 49).
 * @property {Record<string, number>} [sentenceEdge]    Edge the sentence gives, by stat.
 */

/**
 * Warnings for a character being created. Each is a key under CYPHER.Creation.Warning.
 * @param {CreationPlan} plan
 * @returns {string[]}
 */
export function creationWarnings(plan) {
  const warnings = new Set();
  const descriptors = (plan.descriptors ?? []).filter(Boolean);
  if (!descriptors.length) warnings.add("missingDescriptor");
  else if (plan.secondDescriptor && descriptors.length < 2) warnings.add("missingSecondDescriptor");
  if (plan.realWorld) {
    if (!skillKey(plan.profession)) warnings.add("missingProfession");
    if (!skillKey(plan.professionSkill)) warnings.add("missingProfessionSkill");
  } else {
    if (!plan.type) warnings.add("missingType");
    if (!plan.focus) warnings.add("missingFocus");
  }

  if (extraPointsLeft(plan.extra) !== 0) warnings.add("extraPoints");

  // Weakness (GM's Guide p. 49): 1 in a stat with Edge 0, for +1 Edge in one of the other two stats.
  const weakness = cleanWeakness(plan.weakness);
  if (weakness.stat) {
    if (!weakness.edge) warnings.add("weaknessNoEdge");
    if ((plan.sentenceEdge?.[weakness.stat] ?? 0) > 0) warnings.add("weaknessWithEdge");
  }

  // Starting skills must all differ, and the core character can't be specialized at tier 1 (p. 20).
  const profession = plan.realWorld ? [plan.professionSkill] : [];
  const chosen = [...(plan.coreSkills ?? []), plan.thirdSkill, ...profession].map(skillKey).filter(Boolean);
  if (new Set(chosen).size < chosen.length) warnings.add("duplicateSkill");
  // INT-13: a core skill the sentence already trains would make it specialized at tier 1.
  const granted = new Set((plan.grantedSkills ?? []).map(skillKey));
  if (chosen.some(skill => granted.has(skill))) warnings.add("overlappingSkill");
  if (skillKey(plan.thirdSkill) && !skillKey(plan.inability)) warnings.add("thirdSkillNoInability");

  if (plan.focus && (plan.focusPicks ?? []).length !== CYPHER.creation.focusPicks) warnings.add("focusPicks");

  if (plan.equipmentRoute === "manual") {
    const counts = {};
    for (const { price } of plan.equipment ?? []) counts[price] = (counts[price] ?? 0) + 1;
    const over = Object.entries(CYPHER.creation.equipment).some(
      ([price, most]) => (counts[price] ?? 0) > most
    );
    const other = Object.keys(counts).some(price => price && !(price in CYPHER.creation.equipment));
    if (over || other) warnings.add("bundleCount");
  }
  return [...warnings];
}

/**
 * A weakness trade with only what is valid: a known stat, and an Edge stat that is another known stat.
 * @param {{stat?: string, edge?: string}} [weakness]
 * @returns {{stat: string, edge: string}}
 */
export function cleanWeakness(weakness = {}) {
  const stat = STATS.includes(weakness?.stat) ? weakness.stat : "";
  const edge = stat && STATS.includes(weakness?.edge) && weakness.edge !== stat ? weakness.edge : "";
  return { stat, edge };
}

/**
 * Change to each stat's Edge when the wizard's weakness trade goes from `previous` to `next`, so running
 * the wizard again replaces the trade instead of adding it twice. A weakness is −1 Edge (INT-32).
 * @param {{stat?: string, edge?: string}} [previous]
 * @param {{stat?: string, edge?: string}} [next]
 * @returns {Record<string, number>}
 */
export function weaknessEdgeDelta(previous = {}, next = {}) {
  const delta = Object.fromEntries(STATS.map(stat => [stat, 0]));
  const apply = (trade, sign) => {
    const { stat, edge } = cleanWeakness(trade);
    if (stat) delta[stat] -= sign;
    if (edge) delta[edge] += sign;
  };
  apply(previous, -1);
  apply(next, 1);
  return delta;
}

/**
 * Change to each wound box maximum when the Action Wounds bonus goes from `previous` to `next`, so
 * rerunning the wizard replaces the bonus instead of adding it again.
 * @param {Record<string, number>} [previous]
 * @param {Record<string, number>} [next]
 * @returns {{minor: number, moderate: number, major: number}}
 */
export function woundBonusDelta(previous = {}, next = {}) {
  return Object.fromEntries(
    ["minor", "moderate", "major"].map(key => [key, (next[key] ?? 0) - (previous[key] ?? 0)])
  );
}

/** Skill levels from worst to best. */
const SKILL_ORDER = Object.keys(CYPHER.skillLevels);

/**
 * One step better: being trained in a skill twice makes you specialized (p. 20). Training never goes
 * past specialized: expert only comes from an ability that expressly allows it.
 * @param {string} level  A key of CYPHER.skillLevels.
 * @returns {string}
 */
export function raiseSkillLevel(level) {
  const index = SKILL_ORDER.indexOf(level);
  const cap = SKILL_ORDER.indexOf("specialized");
  return index >= cap ? level : SKILL_ORDER[index + 1];
}

/**
 * One step worse, undoing raiseSkillLevel.
 * @param {string} level  A key of CYPHER.skillLevels.
 * @returns {string}
 */
export function lowerSkillLevel(level) {
  return SKILL_ORDER[Math.max(SKILL_ORDER.indexOf(level) - 1, 0)];
}

/**
 * The bundle choices ("<slot>:<index>" → item UUID) without those of one slot: a new type or focus
 * has a different bundle, so the old picks no longer apply.
 * @param {Record<string, string>} choices
 * @param {string} slot
 * @returns {Record<string, string>}
 */
export function withoutSlotChoices(choices, slot) {
  return Object.fromEntries(Object.entries(choices).filter(([key]) => !key.startsWith(`${slot}:`)));
}

/**
 * The type weapon the wizard offers first: the bundle's weapons with the bundle, a weapon of the
 * player's choice when they assemble their equipment by hand.
 * @param {"bundle"|"manual"} equipmentRoute
 * @returns {"bundle"|"choice"}
 */
export function defaultWeaponRoute(equipmentRoute) {
  return equipmentRoute === "bundle" ? "bundle" : "choice";
}

/**
 * The weapons a type gives: its weapons of the player's choice, or the weapons its bundle names
 * instead (a type benefit, on either equipment route). A type with no weapon of choice gives its bundle
 * weapons, if any. A choice entry carries `choice` (its key in
 * the plan's bundle choices and its filter) and the UUID picked for it, if any.
 * @param {{weaponChoices?: number, bundleWeapons?: object[]}|null} type   The type's system data.
 * @param {"bundle"|"choice"} route
 * @param {Record<string, string>} picks   The plan's bundle choices.
 * @returns {Array<{uuid: string|null, quantity: number, choice?: {key: string, choose: object}}>}
 */
export function typeWeaponGrants(type, route, picks) {
  const count = type?.weaponChoices ?? 0;
  const bundleWeapons = [...(type?.bundleWeapons ?? [])];
  // With no weapon of choice (a homebrew type), its bundle weapons are simply given.
  if ((route === "bundle" || !count) && bundleWeapons.length) {
    return bundleWeapons.map((entry, index) => {
      if (entry.uuid || !entry.choose?.type) return { uuid: entry.uuid, quantity: entry.quantity };
      const key = `type:bundleWeapon:${index}`;
      return { uuid: picks[key] ?? null, quantity: entry.quantity, choice: { key, choose: entry.choose } };
    });
  }
  return Array.from({ length: count }, (_, index) => {
    const key = `type:weapon:${index}`;
    return {
      uuid: picks[key] ?? null,
      quantity: 1,
      choice: { key, choose: { type: "weapon", weights: [], families: [] } }
    };
  });
}

/**
 * Skills the wizard raised that go back to their old level when it runs again. A skill that was
 * deleted, or that is no longer at the level the wizard gave it (raised by hand since), is left alone.
 * @param {Array<{id: string, from: string, to: string}>} raised  The last run's records.
 * @param {Array<{id: string, system: {level: string}}>} skills   The actor's skills.
 * @returns {Array<{id: string, level: string}>}
 */
export function skillsToRestore(raised = [], skills = []) {
  const restore = [];
  for (const { id, from, to } of raised) {
    const skill = skills.find(s => s.id === id);
    if (skill && skill.system.level === to) restore.push({ id, level: from });
  }
  return restore;
}

const BACKGROUND_PARAGRAPH = /<p data-creation-background>[\s\S]*?<\/p>/g;

/**
 * Put the wizard's background paragraph at the start of the biography, replacing the one a previous
 * run wrote (or, with `label`, the unmarked one older runs put first). Other text is kept.
 * @param {string} biography
 * @param {string} paragraph  The inner HTML of the paragraph; empty removes it.
 * @param {string} [label]    The localized "Background" label that opens an older, unmarked paragraph.
 * @returns {string}
 */
export function replaceBackground(biography = "", paragraph = "", label = "") {
  let rest = (biography ?? "").replace(BACKGROUND_PARAGRAPH, "");
  const legacy = `<p><strong>${label}:</strong>`;
  if (label && rest.startsWith(legacy) && rest.includes("</p>")) {
    rest = rest.slice(rest.indexOf("</p>") + "</p>".length);
  }
  return paragraph ? `<p data-creation-background>${paragraph}</p>${rest}` : rest;
}
