import { allocationLeft, recoveryRoom, soleAllocation } from "../rules/recovery.mjs";
import { splitPoints } from "./points-dialog.mjs";

/**
 * Ask how to split a recovery's points among the Pools, as the player likes (p. 302).
 * @param {Actor} actor
 * @param {string} title     The recovery's name.
 * @param {number} pending   Points waiting to be placed.
 * @returns {Promise<Record<string, number>|null|undefined>}  The allocation; null when there is no
 *   choice to make; undefined if the player closed the window.
 */
export async function askRecovery(actor, title, pending) {
  const { pools } = actor.system;
  if (!recoveryRoom(pools) || soleAllocation(pools, pending)) return null;
  const points = allocationLeft(pools, pending, {});
  return (await splitPoints({ title, ok: "CYPHER.RecoveryCard.Apply", points, pools })) ?? undefined;
}
