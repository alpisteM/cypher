/**
 * Pure helpers for changing a character's sentence after creation: replacing, switching or adding a
 * descriptor or focus (GM's Guide p. 42–43). A switched-to focus only offers abilities of a tier
 * lower than the character's, including through "Other → Focus" (INT-25).
 * No Foundry globals: covered by unit tests.
 */
import { focusPicksNeeded } from "./creation.mjs";

/** The marks an embedded focus can carry: the focus switched to, and the focus left behind. */
export const FOCUS_ROLES = Object.freeze({ switched: "switched", former: "former" });

/**
 * The modes the drop dialog offers.
 * @param {"descriptor"|"focus"} kind
 * @param {number} held       Active items of that kind (former foci excluded).
 * @param {number} expected   1, or 2 for a descriptor with a `secondDescriptor` species.
 * @returns {string[]}        `[]` when the item is simply added.
 */
export function changeModes(kind, held, expected) {
  if (held < expected) return [];
  return kind === "focus" ? ["replace", "switch", "additional"] : ["replace", "additional"];
}

/**
 * How many focus abilities a dropped focus asks for, and from which tiers.
 * @param {"new"|"replace"|"switch"|"additional"} mode
 * @param {number} tier
 * @returns {{count: number, maxTier: number, onlyTier: number|null}}
 */
export function changePicks(mode, tier) {
  if (mode === "switch") return { count: tier > 1 ? 1 : 0, maxTier: tier - 1, onlyTier: null };
  if (mode === "additional") return { count: 2, maxTier: 1, onlyTier: 1 };
  return { count: focusPicksNeeded(tier), maxTier: tier, onlyTier: null };
}

/**
 * The book makes a switch or an additional focus on reaching a new tier: warn (never block) when no
 * free focus pick is pending.
 * @param {string} mode
 * @param {number} pendingFocus
 * @returns {boolean}
 */
export function needsTimingWarning(mode, pendingFocus) {
  return (mode === "switch" || mode === "additional") && pendingFocus < 1;
}

/**
 * The highest ability tier a focus offers: below the character's tier for a switched-to focus
 * (INT-25), up to it otherwise.
 * @param {string|null} role
 * @param {number} tier
 * @returns {number}
 */
export function focusTierLimit(role, tier) {
  return role === FOCUS_ROLES.switched ? tier - 1 : tier;
}

/**
 * @template {{role: string|null}} T
 * @param {T[]} foci
 * @returns {{active: T[], former: T[]}}
 */
export function splitFoci(foci) {
  const active = [];
  const former = [];
  for (const focus of foci) (focus.role === FOCUS_ROLES.former ? former : active).push(focus);
  return { active, former };
}

/**
 * The foci a later focus pick may come from, with each one's tier limit. Former foci never offer.
 * @param {{id: string, role: string|null}[]} foci
 * @param {number} tier
 * @returns {{id: string, maxTier: number}[]}
 */
export function focusPickSources(foci, tier) {
  return splitFoci(foci).active.map(focus => ({ id: focus.id, maxTier: focusTierLimit(focus.role, tier) }));
}

/**
 * The held items a Replace or Switch may target: every active one, never a former focus.
 * @template {{role: string|null}} T
 * @param {"descriptor"|"focus"} kind
 * @param {T[]} held
 * @returns {T[]}
 */
export function replaceTargets(kind, held) {
  return kind === "focus" ? splitFoci(held).active : [...held];
}
