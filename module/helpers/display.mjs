/**
 * Pure display helpers for sheets and the visual theme. No Foundry globals: covered by unit tests.
 */
import { CYPHER } from "../config.mjs";
import { cypherSpace } from "../rules/cypher.mjs";

/**
 * Add a delta to a value and clamp the result to [min, max]. A value that is not a number counts as 0.
 * @param {number} value
 * @param {number} delta
 * @param {object} [options]
 * @param {number} [options.min=0]
 * @param {number} [options.max=Infinity]
 * @returns {number}
 */
export function stepValue(value, delta, { min = 0, max = Infinity } = {}) {
  const base = typeof value === "number" && Number.isFinite(value) ? value : 0;
  return Math.min(Math.max(base + delta, min), max);
}

/**
 * The share of a maximum as a whole percentage, clamped to 0-100 (for progress rings).
 * @param {number} value
 * @param {number} max
 * @returns {number}
 */
export function ringPercent(value, max) {
  if (!(max > 0) || !Number.isFinite(value)) return 0;
  const percent = Math.round((value / max) * 100);
  return Math.min(Math.max(percent, 0), 100);
}

/**
 * One entry per weapon or armor weight, saying whether the character can freely use it.
 * @param {Record<string, {label: string, short: string}>} weights
 * @param {Iterable<string>} used            Weights recorded on the character.
 * @param {object} [options]
 * @param {string[]} [options.always=[]]     Weights everyone freely uses (not stored, not toggled).
 * @returns {{key: string, label: string, short: string, on: boolean, fixed: boolean}[]}
 */
export function freeUseRows(weights, used, { always = [] } = {}) {
  const list = new Set(used);
  return Object.entries(weights).map(([key, { label, short }]) => {
    const fixed = always.includes(key);
    return { key, label, short, fixed, on: fixed || list.has(key) };
  });
}

/**
 * Split a list into groups by one of its columns, in the order the column's values have in the rules;
 * a group with no row is left out. Rows keep their order inside a group.
 * @template T
 * @param {T[]} rows
 * @param {(row: T) => string} keyOf
 * @param {string[]} order  Every value of the column.
 * @returns {{key: string, rows: T[]}[]}
 */
export function groupRows(rows, keyOf, order) {
  const groups = Map.groupBy(rows, keyOf);
  const known = order.filter(key => groups.has(key));
  const others = [...groups.keys()].filter(key => !order.includes(key));
  return [...known, ...others].map(key => ({ key, rows: groups.get(key) }));
}

/** Selector value that stands for every Pool in an ability's cost. Never stored. */
export const ANY_POOL = "any";

/**
 * Whether a cost can be paid from every Pool.
 * @param {Iterable<string>} pools   Pools that pay the cost.
 * @param {string[]} stats           Every Pool key.
 * @returns {boolean}
 */
export function isAnyPool(pools, stats) {
  const list = new Set(pools);
  return stats.every(stat => list.has(stat));
}

/**
 * The Pools to store for a selection in the cost selector. "Any" becomes every Pool; picking a Pool
 * while "Any" was already selected replaces it.
 * @param {string[]} selected   Values chosen in the selector.
 * @param {string[]} stats      Every Pool key.
 * @param {boolean} wasAny      Whether "Any" was selected before this change.
 * @returns {string[]}
 */
export function resolveCostPools(selected, stats, wasAny) {
  if (!selected.includes(ANY_POOL)) return selected;
  const others = selected.filter(value => value !== ANY_POOL);
  return wasAny && others.length ? others : stats;
}

/**
 * The parts of an ability's cost to show, or null when it has none.
 * @param {{value: number, plus: boolean, pools: Iterable<string>}} cost
 * @param {string[]} stats   Every Pool key, in display order.
 * @returns {{value: number, plus: boolean, pools: string[], any: boolean}|null}
 */
export function abilityCostParts({ value, plus, pools }, stats) {
  if (!value && !plus) return null;
  const list = new Set(pools);
  return {
    value,
    plus,
    pools: stats.filter(stat => list.has(stat)),
    any: isAnyPool(list, stats)
  };
}

/**
 * Whether an ability has something to use on the sheet. A perpetual ability is always on, so it has
 * no action, unless it has a cost to pay (a hand-made ability starts perpetual, whatever its cost).
 * @param {{activation: string, cost: {value: number, plus: boolean}}} system
 * @returns {boolean}
 */
export function abilityIsUsable({ activation, cost, attack }) {
  return activation !== "perpetual" || !!cost.value || !!cost.plus || !!attack?.enabled;
}

/** The visual family of each Item type. */
export const ITEM_FAMILIES = Object.freeze({
  descriptor: "sentence",
  type: "sentence",
  focus: "sentence",
  species: "sentence",
  ability: "ability",
  skill: "skill",
  cypher: "cypher",
  artifact: "cypher",
  equipment: "equipment",
  weapon: "equipment",
  armor: "equipment",
  creatureAbility: "skill"
});

/** Sheet parts in the order each family shows them. */
const FAMILY_PARTS = Object.freeze({
  sentence: ["header", "grants", "description", "effects"],
  ability: ["header", "details", "description", "effects"],
  skill: ["header", "details", "description", "effects"],
  cypher: ["header", "details", "description", "effects"],
  equipment: ["header", "details", "description", "effects"]
});

/**
 * @param {string} type   Item type.
 * @returns {string|undefined}
 */
export function itemFamily(type) {
  return ITEM_FAMILIES[type];
}

/**
 * Sheet parts in the order of a family, keeping only those in the family's list that are present.
 * @param {object} parts   Part descriptors by id.
 * @param {string} family
 * @returns {object}
 */
export function orderParts(parts, family) {
  return Object.fromEntries(FAMILY_PARTS[family].filter(id => id in parts).map(id => [id, parts[id]]));
}

/**
 * What to call a cypher: the book's default, nonphysical, is just a cypher; only the others say so.
 * @param {{kind: string, powerBoost: boolean}} cypher
 * @returns {string}  Localization key.
 */
export function cypherKindLabel({ kind, powerBoost }) {
  if (powerBoost) return "CYPHER.CypherKind.PowerBoostCypher";
  return kind === "manifest" ? "CYPHER.CypherKind.ManifestCypher" : "CYPHER.CypherKind.Cypher";
}

/**
 * The book's short icon of a manifest cypher's power level.
 * @param {string} powerLevel   Key in `cypherPowerLevels`, or empty.
 * @returns {string|null}       Localization key.
 */
export function powerIcon(powerLevel) {
  if (!powerLevel) return null;
  return `CYPHER.CypherPower.Icon.${powerLevel[0].toUpperCase()}${powerLevel.slice(1)}`;
}

/**
 * Pool bonuses the player chooses where to put, as Play mode chips.
 * @param {Array<{points: number, stats: Iterable<string>}>} [poolChoices]
 * @param {(stat: string) => string} statLabel
 * @returns {Array<{text: string}>}
 */
export function poolChoiceChips(poolChoices = [], statLabel) {
  return poolChoices.map(({ points, stats }) => ({
    text: `+${points} ${[...stats].map(statLabel).join(" / ")}`
  }));
}

/**
 * The Pool choice rows of the item sheet's form as stored data. A row with every Pool unticked keeps
 * the Pools it had, or goes if it had none, so a stored row always offers at least one.
 * A ticked `superheroics` box marks a superhero type's Superheroics points (p. 130).
 * @param {Record<number, {points: *, stats?: string[], superheroics?: boolean}>} rows
 * @param {Array<{points: number, stats: Iterable<string>}>} previous  The stored rows.
 * @returns {Array<{points: number, stats: string[], superheroics?: boolean}>}
 */
export function readPoolChoices(rows, previous = []) {
  return Object.keys(rows)
    .map(Number)
    .sort((a, b) => a - b)
    .map(index => {
      const { points, stats, superheroics } = rows[index];
      return {
        points: Math.max(Number(points) || 1, 1),
        stats: stats?.length ? [...stats] : [...(previous[index]?.stats ?? [])],
        ...(superheroics ? { superheroics: true } : {})
      };
    })
    .filter(row => row.stats.length);
}

/**
 * A new choice for a bundle or a focus's equipment: one weapon of any kind.
 * @returns {{uuid: null, quantity: number, choose: {type: string, weights: string[], families: string[]}}}
 */
export function newGrantChoice() {
  return { uuid: null, quantity: 1, choose: { type: "weapon", weights: [], families: [] } };
}

/**
 * A choice row of the item sheet's form as stored data. Weapons and armor have a weight, and only
 * weapons have families.
 * @param {{type: string, weights?: string[], families?: string[]}} row
 * @returns {{type: string, weights: string[], families: string[]}}
 */
export function readGrantChoice({ type, weights, families }) {
  return {
    type,
    weights: type === "weapon" || type === "armor" ? [...(weights ?? [])] : [],
    families: type === "weapon" ? [...(families ?? [])] : []
  };
}

/**
 * A field's stored value as Play mode text; empty when there is nothing worth showing.
 * @param {*} value                     Stored value: scalar, or a Set or array of them.
 * @param {object} options
 * @param {object|string[]|Function} [options.choices]  The field's choices, as a data field holds them.
 * @param {Function} options.localize   Turns a label key into text.
 * @param {string} options.yes          Text of a true boolean; false is empty.
 * @returns {string}
 */
export function factText(value, { choices, localize, yes }) {
  if (value === true) return yes;
  if (value === false || value === null || value === undefined) return "";
  const labels = typeof choices === "function" ? choices() : choices;
  const label = entry => {
    const choice = Array.isArray(labels) ? undefined : labels?.[entry];
    return choice ? localize(choice) : String(entry);
  };
  if (typeof value === "object") return [...value].map(label).join(", ");
  return label(value);
}

/**
 * Where an equipment family sheet shows each field: number blocks on top, the rest in a compact row.
 * The quantity is not here: the header shows it, as on every physical item.
 * @param {string} type   "weapon", "armor" or "equipment".
 * @returns {{blocks: string[], rest: string[]}}
 */
export function equipmentLayout(type) {
  return {
    weapon: {
      blocks: ["damage", "weight", "range"],
      rest: ["price", "families", "equipped", "inabilityCancelled"]
    },
    armor: { blocks: ["weight"], rest: ["price", "equipped"] },
    equipment: { blocks: [], rest: ["price", "shield", "equipped"] }
  }[type];
}

/**
 * Where a task's steps come from, one part per source: what eased it and what hindered it, each with
 * its steps (always positive). Sources at zero are left out. Sums to the net steps of `resolveTask`, so
 * asset rows past the asset limit are left out.
 * @param {object} sources
 * @param {string} [sources.skillName]
 * @param {string} [sources.skillLevel]    Key in `skillLevels`.
 * @param {number} [sources.assets=0]
 * @param {number} [sources.effortEase=0]
 * @param {number} [sources.ease=0]        Other easing, entered by hand.
 * @param {number} [sources.hinder=0]      Other hindering, entered by hand.
 * @param {number} [sources.wounds=0]
 * @param {import("../rules/attack.mjs").TaskRule[]} [sources.rules=[]]  The rules that apply.
 * @param {object} options
 * @param {(key: string, data?: object) => string} options.t   Turns a label key into text.
 * @param {Record<string, {label: string, steps: number}>} options.skillLevels
 * @returns {{eased: {label: string, steps: number}[], hindered: {label: string, steps: number}[]}}
 */
export function stepParts(
  { skillName, skillLevel, assets = 0, effortEase = 0, ease = 0, hinder = 0, wounds = 0, rules = [] },
  { t, skillLevels }
) {
  const level = skillLevels[skillLevel];
  const skill = { label: level && `${skillName} (${t(level.label)})`, steps: level?.steps ?? 0 };
  let assetRoom = Math.max(CYPHER.limits.maxAssetSteps - assets, 0);
  const ruleAssets = rules.map(rule => {
    const steps = Math.min(rule.assets, assetRoom);
    assetRoom -= steps;
    return { label: t(rule.source), steps };
  });
  const counted = parts => parts.filter(part => part.steps > 0);
  return {
    eased: counted([
      skill,
      { label: t("CYPHER.Task.SourceAssets"), steps: assets },
      { label: t("CYPHER.Task.SourceEffort"), steps: effortEase },
      ...ruleAssets,
      ...rules.map(rule => ({ label: t(rule.source), steps: rule.ease })),
      { label: t("CYPHER.Task.SourceOther"), steps: ease }
    ]),
    hindered: counted([
      { label: skill.label, steps: -skill.steps },
      ...rules.map(rule => ({ label: t(rule.source), steps: rule.hinder })),
      { label: t("CYPHER.Task.SourceWounds"), steps: wounds },
      { label: t("CYPHER.Task.SourceOther"), steps: hinder }
    ])
  };
}

/**
 * Where a task's steps come from, as up to two rows: what eased it and what hindered it. Shown on the
 * card; the parts are those of `stepParts`.
 * @param {Parameters<typeof stepParts>[0]} sources
 * @param {Parameters<typeof stepParts>[1]} options
 * @returns {{label: string, value: string}[]}
 */
export function stepSources(sources, options) {
  const { eased, hindered } = stepParts(sources, options);
  const row = (key, parts) =>
    parts.length
      ? [
          {
            label: options.t(key, { steps: parts.reduce((sum, part) => sum + part.steps, 0) }),
            value: parts.map(part => `${part.label} ${part.steps}`).join(" · ")
          }
        ]
      : [];
  return [...row("CYPHER.Task.Eased", eased), ...row("CYPHER.Task.Hindered", hindered)];
}

/**
 * The collapsed list on a task's chat card: the base difficulty when it changed, where the steps came from, the rest of the Effort, rules with
 * no steps and the cost. Values at zero are left out. Tasks stored before the choices were recorded have
 * no list; rules stored before they carried their steps show as plain rules.
 * @param {object} task                 The task data on the roll or the flag.
 * @param {object} options
 * @param {(key: string, data?: object) => string} options.t   Turns a label key into text.
 * @param {Record<string, string>} options.stats               Label key of each Pool.
 * @param {Record<string, {label: string, steps: number}>} options.skillLevels
 * @param {boolean} [options.spent=false]  The cost was spent: its row says so (the card has no other line).
 * @returns {{summary: string, rows: {label: string, value: string}[]}|null}
 */
export function taskChoices(task, { t, stats, skillLevels, spent = false }) {
  const { choices } = task;
  if (!choices) return null;
  const { ease = 0, damage = 0, ability = 0, free = 0 } = task.effort ?? {};
  const rules = choices.rules ?? [];
  const hasSteps = rule => rule.source && (rule.ease > 0 || rule.hinder > 0 || rule.assets > 0);
  const counts = [
    ["CYPHER.Task.EffortDamage", damage],
    ["CYPHER.Task.EffortAbility", ability],
    ["CYPHER.Task.FreeEffort", Math.min(free, ease + damage + ability)]
  ];
  // The card shows only the final difficulty; where it started goes here.
  const eased = task.base != null && task.difficulty != null && task.base !== task.difficulty;
  const rows = [
    ...(eased ? [{ label: t("CYPHER.Task.BaseDifficulty"), value: String(task.base) }] : []),
    ...stepSources(
      {
        skillName: task.skill,
        skillLevel: choices.skillLevel,
        assets: choices.assets,
        effortEase: ease,
        ease: choices.ease,
        hinder: choices.hinder,
        wounds: choices.woundHindrance,
        rules: rules.filter(hasSteps)
      },
      { t, skillLevels }
    ),
    ...counts
      .filter(([, value]) => value > 0)
      .map(([key, value]) => ({ label: t(key), value: String(value) })),
    ...rules
      .filter(rule => !hasSteps(rule))
      .map(rule => ({ label: t("CYPHER.Task.Rule"), value: t(rule.reason, rule.data) })),
    ...(task.cost > 0
      ? [
          {
            label: t(spent ? "CYPHER.Task.SpentLabel" : "CYPHER.Task.CostLabel"),
            value: `${task.cost} ${t(stats[task.stat])}`
          }
        ]
      : [])
  ];
  return rows.length ? { summary: t("CYPHER.Task.Details"), rows } : null;
}

/**
 * The card line listing the detected rule rows the player left unticked.
 * @param {object} task
 * @param {(key: string, data?: object) => string} t
 * @returns {string|null}
 */
export function untickedLine(task, t) {
  const unticked = task.choices?.unticked;
  if (!unticked?.length) return null;
  return t("CYPHER.Task.NotTicked", { rules: unticked.map(r => t(r.reason, r.data)).join("; ") });
}

/**
 * What a card says was spent: a pending cost paid by its Spend button, or a cost spent at the roll with
 * Spend from Pool (cards from before the box say nothing).
 * @param {object} task
 * @param {{free?: boolean}} outcome
 * @returns {{amount: number, stat: string}|null}  Null when the cost is still pending, was refunded, is
 *   free or nil.
 */
export function spentLine(task, outcome) {
  if (!(task.cost > 0) || outcome?.free) return null;
  // Spent by the card's Spend button, or at the roll with Spend from Pool (until a Refund).
  const atRoll = task.spend === true && !task.costPending && !task.refunded && !task.costRefunded;
  if (task.costPending !== false && !atRoll) return null;
  return { amount: task.cost, stat: task.stat };
}

/**
 * Every die of a roll that keeps the best of several.
 * @param {number[]} dice
 * @param {(die: number) => string} [keeps]  Localized "keeps N".
 * @returns {string}
 */
export function diceLine(dice, keeps = die => `keeps ${die}`) {
  if (dice.length === 1) return String(dice[0]);
  return `${dice.join(", ")} (${keeps(Math.max(...dice))})`;
}

/**
 * One slot per cypher carried, or per point of cypher limit, whichever is greater. A slot is lit
 * when a cypher fills it; a slot past the limit is marked over.
 * @param {number} count   Cyphers carried.
 * @param {number} limit   Cypher limit.
 * @returns {Array<{lit: boolean, over: boolean}>}
 */
export function cypherSlots(count, limit) {
  const space = cypherSpace(count, limit);
  const total = Math.max(space.count, space.limit);
  return Array.from({ length: total }, (_, index) => ({
    lit: index < space.count,
    over: index >= space.limit
  }));
}

/**
 * "I am a [descriptor] [species] [type] who [focus]". The species is optional and left out when absent.
 * A Real World character says "[descriptor] [profession]" with no focus (p. 40); a type or focus given
 * later still shows, after the profession.
 * Several active foci are joined with "and" in `foci` (GM's Guide p. 43); `focus` stays the first.
 * @param {{descriptors: object[], species: object|null, type: object|null, focus: object|null,
 *   foci?: object[], profession?: string, realWorld?: boolean}} sentence
 * @param {(type: string) => string} blank    What to call a word not chosen yet.
 * @returns {{intro: string, is: string, words: object[], focus: object|null, foci: object[]}}
 */
export function sentenceParts(sentence, blank) {
  const word = type => ({ type, item: sentence[type], label: sentence[type]?.name ?? blank(type) });
  const descriptors = sentence.descriptors.length
    ? sentence.descriptors.map((item, index) => ({
        ...word("descriptor"),
        item,
        label: item.name,
        and: index > 0
      }))
    : [word("descriptor")];
  const profession = sentence.profession?.trim();
  const words = [
    ...descriptors,
    ...(sentence.species ? [word("species")] : []),
    ...(profession ? [{ type: "profession", profession: true, item: null, label: profession }] : []),
    ...(sentence.type || !profession ? [word("type")] : [])
  ];
  const focus = sentence.realWorld && !sentence.focus ? null : word("focus");
  const active = sentence.foci ?? (sentence.focus ? [sentence.focus] : []);
  const foci = active.length
    ? active.map((item, index) => ({ ...word("focus"), item, label: item.name, and: index > 0 }))
    : focus
      ? [focus]
      : [];
  return {
    intro: /^[aeiou]/i.test(words[0].label) ? "CYPHER.Sheet.SentenceAn" : "CYPHER.Sheet.SentenceA",
    // The same words after the character's name instead of "I".
    is: /^[aeiou]/i.test(words[0].label) ? "CYPHER.Sheet.SentenceIsAn" : "CYPHER.Sheet.SentenceIsA",
    words,
    focus,
    foci
  };
}
