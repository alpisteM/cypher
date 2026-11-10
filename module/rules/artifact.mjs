/**
 * Artifact depletion (docs/rules/10-artifacts.md). No Foundry globals.
 */

import { CYPHER } from "../config.mjs";

const NEVER = text => ({ never: true, unknown: text });

/**
 * Parse a depletion text such as "1 in 1d6", "1–2 in 1d10" or "1 in 1d00" (a d100). A dash means
 * the artifact never depletes and "automatic" that its first use depletes it (GM's Guide p. 130);
 * a note after either, or after the die, is ignored. Empty text also never depletes (INT-19). Text
 * that can't be parsed never depletes, but is flagged `unknown` so the sheet can warn. Never throws.
 * @param {string|null|undefined} text
 * @returns {{never: true, unknown: boolean}|{automatic: true}|{min: number, max: number, die: string}}
 */
export function parseDepletion(text) {
  const clean = String(text ?? "").trim();
  if (/^[-–—]|^$/.test(clean)) return { never: true, unknown: false };
  if (/^automatic\b/i.test(clean)) return { automatic: true };
  const match = clean.match(/^(\d+)\s*(?:[-–—]\s*(\d+))?\s+in\s+(\d*)d(\d+)\b/i);
  if (!match) return NEVER(true);
  const min = Number(match[1]);
  const max = match[2] === undefined ? min : Number(match[2]);
  const count = match[3] === "" ? 1 : Number(match[3]);
  const faces = match[4] === "00" ? 100 : Number(match[4]);
  if (max < min || count < 1 || faces < 1) return NEVER(true);
  if (count > CYPHER.depletionLimits.count || faces > CYPHER.depletionLimits.faces) return NEVER(true);
  return { min, max, die: `${count}d${faces}` };
}

/**
 * Whether a depletion roll spends the artifact: the result falls within the range.
 * @param {number} result
 * @param {{never?: boolean, min?: number, max?: number}} depletion  A parseDepletion result.
 * @returns {boolean}
 */
export function isDepleted(result, depletion) {
  return !depletion.never && result >= (depletion.min ?? 1) && result <= depletion.max;
}

/**
 * Result of rerolling a depletion roll: the better result counts (p. 314), and any roll outside the
 * range is better than one inside it.
 * @param {number[]} dice  Every roll so far, including the reroll.
 * @param {{never?: boolean, min?: number, max?: number}} depletion  A parseDepletion result.
 * @returns {{die: number, depleted: boolean}}
 */
export function rerollDepletion(dice, depletion) {
  const kept = dice.find(die => !isDepleted(die, depletion));
  return kept === undefined ? { die: dice[0], depleted: true } : { die: kept, depleted: false };
}
