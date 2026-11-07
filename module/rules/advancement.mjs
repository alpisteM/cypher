/**
 * Pure helpers for character advancement: buying advancements, reaching a new tier, resource points
 * and the free abilities of each tier. No Foundry globals: covered by unit tests.
 */
import { CYPHER } from "../config.mjs";

/**
 * @typedef {object} AdvancementState
 * @property {number} xp
 * @property {number} tier
 * @property {number} effort
 * @property {Record<string, boolean>} advancements  Bought this tier, by key of CYPHER.advancements.
 */

/**
 * Whether a character can buy an advancement. The book's limits refuse it; tier restrictions that
 * abilities can bring forward only warn.
 * @param {AdvancementState} state
 * @param {string} key                 A key of CYPHER.advancements.
 * @param {object} [choice]
 * @param {string} [choice.variant]    Skill advancement: a key of CYPHER.skillAdvancements.
 * @param {boolean} [choice.combat]    Skill advancement in an attack or defense skill.
 * @param {boolean} [choice.attack]    Training in an ability that is an attack.
 * @param {string} [choice.option]     Other advancement: a key of CYPHER.advancementOthers.
 * @returns {{ok: boolean, reason: string|null, warnings: string[]}}
 */
export function canBuyAdvancement(state, key, choice = {}) {
  const refuse = reason => ({ ok: false, reason, warnings: [] });
  if (!(key in CYPHER.advancements)) return refuse("unknownAdvancement");
  if (state.advancements?.[key]) return refuse(key === "other" ? "otherTaken" : "alreadyBought");
  // Four per tier (p. 315): with Advance tier off, the tier waits for its button, not a fifth purchase.
  if (tierComplete(state.advancements)) return refuse("tierComplete");
  if (key === "effort" && state.effort >= CYPHER.limits.maxEffort) return refuse("maxEffort");
  if ((state.xp ?? 0) < CYPHER.advancementCost) return refuse("notEnoughXP");

  const tiers = CYPHER.advancementTiers;
  const warnings = [];
  if (key === "skill") {
    const { variant, combat, attack } = choice;
    let minimum = 0;
    if (variant === "specialize") minimum = combat ? tiers.specializeCombat : tiers.specialize;
    else if (variant === "train" && combat) minimum = tiers.combat;
    else if (variant === "ability" && attack) minimum = tiers.combat;
    if (state.tier < minimum) warnings.push("skillTier");
  }
  if (key === "other" && choice.option === "genre" && state.tier < tiers.genre) warnings.push("genreTier");
  return { ok: true, reason: null, warnings };
}

/**
 * Whether the advancements bought this tier reach the next tier.
 * @param {Record<string, boolean>} advancements
 * @returns {boolean}
 */
export function tierComplete(advancements = {}) {
  const bought = Object.keys(CYPHER.advancements).filter(key => advancements[key]).length;
  return bought >= CYPHER.advancementsPerTier;
}

/**
 * Resource points gained with each advancement bought at this tier (INT-14: the tier at purchase).
 * @param {number} tier
 * @returns {number}
 */
export function resourcePointsFor(tier) {
  return CYPHER.resourcePoints.find(entry => tier >= entry.tier)?.points ?? 0;
}

/**
 * Free abilities on reaching a tier: one focus ability at every new tier (none without a focus), and one
 * genre ability at tiers 3, 6, 9… A Real World character gets a genre skill at tiers 3 and 6 only (p. 40).
 * @param {number} tier  The tier just reached.
 * @param {{realWorld?: boolean, hasFocus?: boolean}} [options]
 * @returns {{focus: number, genre: number}}
 */
export function freeAbilitiesAt(tier, { realWorld = false, hasFocus = true } = {}) {
  const genre = realWorld ? CYPHER.realWorldGenreTiers.includes(tier) : tier % CYPHER.genreAbilityEvery === 0;
  return {
    focus: hasFocus && tier > CYPHER.tiers.min ? 1 : 0,
    genre: genre ? 1 : 0
  };
}
