/**
 * An attack's damage from its task card: the Apply damage button, and Damage on hit.
 */
import { askForm, pickList, poolChoices } from "../applications/dialogs.mjs";
import { autoDamage, healthWithoutHit, manualDamageAmount } from "../rules/automation.mjs";
import { resolveTargets } from "../rules/combat.mjs";
import { cardSuccess, hitDamage } from "../rules/task.mjs";
import { targetableParts } from "../rules/vehicle.mjs";
import { SYSTEM_ID } from "../settings.mjs";
import { owns, queueCardWrite, queueWrite, registerCardActions, runAction } from "./card-actions.mjs";
import { messageTask, patchTask } from "./task-message.mjs";
import { addUndo, updateUndoLine } from "./undo-card.mjs";

/** Register the card's action. Called during init. */
export function registerDamage() {
  registerCardActions(ACTIONS);
}

/**
 * What a damage target is, for Damage on hit.
 * @param {Actor|null} actor
 * @returns {"character"|"npc"|"vehicle"|null}
 */
export function targetType(actor) {
  if (!actor) return null;
  return ["character", "npc", "vehicle"].includes(actor.type) ? actor.type : null;
}

/**
 * A task card's stored targets with their type.
 * @param {object} task
 * @returns {{uuid: string, type: string|null}[]}
 */
export function typedTargets(task) {
  return (task.targets ?? []).map(uuid => ({ uuid, type: targetType(fromUuidSync(uuid)?.actor ?? null) }));
}

/**
 * Damage on hit (Automated): apply a character's attack damage to its targeted NPCs and objects once the
 * card has a known success, with an Undo line per target. Called on the one client that wrote the card
 * (the attacker at the roll, the GM at a verdict, whoever rerolled); the card's `damageApplied` keeps it
 * to once. The Apply damage button stays for everything this leaves out.
 * @param {ChatMessage} message
 * @returns {Promise<void>}
 */
export async function autoApplyDamage(message) {
  notifyDamage(await applyKnownDamage(message));
}

/**
 * Damage on hit without the notice, for an action that runs on the GM's client for someone else.
 * @param {ChatMessage} message
 * @returns {Promise<object[]>}  For `notifyDamage`.
 */
export async function applyKnownDamage(message) {
  // The same moments decide a template for another creature (Effects on targets, effect-cards.mjs).
  Hooks.callAll(`${SYSTEM_ID}.taskKnown`, message);
  const found = messageTask(message);
  if (!found?.task.autoDamage) return [];
  const { task, outcome, die } = found;
  const damage = hitDamage({ damage: task.damage, success: outcome.success, die });
  if (damage === null) return [];
  const uuids = autoDamage({
    enabled: true,
    success: outcome.success,
    choice: !!outcome.effect,
    applied: !!task.damageApplied,
    targets: typedTargets(task)
  });
  if (!uuids.length) return [];
  try {
    return await runAction("applyDamage", message, {
      targets: uuids,
      stats: {},
      parts: {},
      effect: false,
      auto: true
    });
  } catch (error) {
    // No GM to write to the NPCs: the Apply damage button stays.
    ui.notifications.warn(error.message, { localize: true });
    return [];
  }
}

/**
 * Applying the damage of an attack with no announced difficulty says it hit: the card keeps that as the
 * GM's Success verdict, with all that follows from one. Must not run inside the card's damage queue.
 * @param {ChatMessage} message
 * @returns {Promise<object[]>}  What Damage on hit applied on its own, for `notifyDamage`.
 */
async function ruleHit(message) {
  const ruled = await queueCardWrite(message, async () => {
    const { task, outcome } = messageTask(message);
    if (outcome.success !== null || !cardSuccess(task, null)) return false;
    await patchTask(message, { verdict: "success" });
    return true;
  });
  return ruled ? applyKnownDamage(message) : [];
}

/**
 * The open Undo entry of an automatic damage write to one target on a card, if any.
 * @param {ChatMessage} message
 * @param {string} actorUuid
 * @returns {object|null}
 */
function openDamageUndo(message, actorUuid) {
  const entries = message.getFlag(SYSTEM_ID, "undo") ?? [];
  return entries.find(entry => entry.actor === actorUuid && entry.kind !== "hit" && !entry.undone) ?? null;
}

/**
 * Ask which Pool takes damage for a character target (Might by default).
 * @param {Actor} actor
 * @returns {Promise<string|null>}  The stat, or null when cancelled.
 */
async function askPool(actor) {
  const result = await askForm({
    title: game.i18n.format("CYPHER.Card.DamagePool", { name: actor.name }),
    harm: true,
    content: `<p>${game.i18n.localize("CYPHER.Card.DamagePoolLabel")}</p>${poolChoices("stat")}`,
    ok: "CYPHER.Card.ApplyDamageShort"
  });
  return result?.stat ?? null;
}

/**
 * Ask which part of a vehicle takes damage. Only the parts an attack can hit are offered (the shields
 * while one stands); the first body is checked. With a single choice no dialog opens.
 * @param {Actor} actor  The vehicle.
 * @returns {Promise<string|null>}  The part id, or null when cancelled or nothing can be hit.
 */
async function askPart(actor) {
  const parts = targetableParts(actor.system.parts);
  if (!parts.length) {
    ui.notifications.warn(game.i18n.format("CYPHER.Warning.vehicleNoPart", { name: actor.name }));
    return null;
  }
  if (parts.length === 1) return parts[0].id;
  const checked = (parts.find(part => part.kind === "body") ?? parts[0]).id;
  const rows = parts.map(part => {
    const { id, name, kind, current, originalLevel } = part;
    const type = game.i18n.localize(CONFIG.CYPHER.vehicleParts[kind]);
    const bars = Array.from(
      { length: originalLevel },
      (_, i) => `<i class="${i < current ? "on" : ""}"></i>`
    );
    return {
      value: id,
      label: name || type,
      hint: name && name !== type ? type : "",
      extra: `<span class="cy-bars" inert>${bars.join("")}</span><b class="value">${current}</b>`,
      checked: id === checked
    };
  });
  const result = await askForm({
    title: game.i18n.format("CYPHER.Card.DamagePart", { name: actor.name }),
    harm: true,
    content: pickList("part", rows),
    ok: "CYPHER.Card.ApplyDamageShort"
  });
  return result?.part ?? null;
}

/**
 * Deal an attack's damage to its targets. One at a time per card (see the action), so a second click sees
 * what the first one left.
 * @param {ChatMessage} message
 * @param {object} data
 * @param {string[]} data.targets
 * @param {Record<string, string>} [data.stats]  The Pool of each character.
 * @param {Record<string, string>} [data.parts]  The part of each vehicle.
 * @param {boolean} [data.effect]  The 19/20 effect was chosen over the bonus.
 * @param {boolean} [data.auto]    Damage on hit, not a click.
 * @returns {Promise<object[]>}  What each target took, for `notifyDamage`.
 */
async function dealDamage(message, { targets, stats = {}, parts = {}, effect, auto = false }) {
  const { task, outcome, die } = messageTask(message);
  const amount = hitDamage({ damage: task.damage, success: outcome.success, die, useEffect: effect });
  if (amount === null || (auto && !task.autoDamage)) return [];
  // Damage on hit: marked first, through the card's write queue, so a second trigger (a verdict
  // clicked again) finds it applied and no other queued patch of the task drops the mark.
  if (auto) {
    const marked = await queueCardWrite(message, async () => {
      if (messageTask(message).task.damageApplied) return false;
      await patchTask(message, {
        damageApplied: true,
        damageAppliedTo: targets,
        damageAppliedAmount: amount
      });
      return true;
    });
    if (!marked) return [];
  }
  const results = [];
  const undo = [];
  const raised = [];
  const written = [];
  try {
    for (const uuid of targets) {
      const actor = (await fromUuid(uuid))?.actor;
      if (!actor) {
        results.push({ name: "?", missing: true });
        continue;
      }
      const type = targetType(actor);
      // Only NPCs are applied to on their own (see `autoDamage`).
      if (auto && type !== "npc") continue;
      // A target Damage on hit already hit is owed only what the damage grew by since.
      let dealt = auto
        ? amount
        : manualDamageAmount({
            amount,
            uuid,
            appliedTo: task.damageAppliedTo ?? [],
            appliedAmount: task.damageAppliedAmount ?? null
          });
      if (!(dealt > 0)) continue;
      // It goes back to before that hit and takes the whole damage once, so its Armor counts once;
      // its Undo line then covers the whole hit.
      const entry = auto ? null : openDamageUndo(message, actor.uuid);
      let before = actor.system.health?.value;
      if (entry) {
        before = healthWithoutHit(actor.system.health, entry.line.data);
        await actor.update({ "system.health.value": before });
        dealt = amount;
      }
      const result =
        actor.type === "character"
          ? await actor.applyDamage(dealt, { stat: stats[uuid] ?? "might" })
          : await actor.applyDamage(dealt, { ignoreArmor: !!task.ignoreArmor, partId: parts[uuid] });
      if (!result) continue;
      written.push(uuid);
      if (entry) {
        raised.push({
          id: entry.id,
          data: { ...entry.line.data, amount, before, after: actor.system.health.value }
        });
      }
      if (auto) {
        undo.push({
          actor: actor.uuid,
          // The card's target (a token for an unlinked NPC), so Undo frees it for Apply damage.
          target: uuid,
          kind: "damage",
          line: {
            key: "CYPHER.Undo.Line.Damage",
            data: {
              amount,
              name: actor.name,
              before,
              after: actor.system.health.value
            }
          }
        });
      }
      results.push({
        name: actor.name,
        character: actor.type === "character",
        vehicle: actor.type === "vehicle",
        stat: stats[uuid],
        ...result
      });
    }
  } finally {
    for (const entry of undo) await addUndo(message, entry);
    for (const { id, data } of raised) await updateUndoLine(message, id, data);
    // The raised damage is applied now: the card stops offering the difference.
    if (raised.length)
      await queueCardWrite(message, () => patchTask(message, { damageAppliedAmount: amount }));
    // A write that failed or reached fewer targets: the mark keeps only those it reached, so the
    // button stays for the rest (and for all of them when it reached none).
    if (auto && written.length < targets.length) {
      await queueCardWrite(message, () =>
        patchTask(message, { damageApplied: written.length > 0, damageAppliedTo: written })
      );
    }
  }
  return results;
}

/**
 * Say what an attack's damage did, to the user who dealt it.
 * @param {object[]} [results]  From `dealDamage`.
 */
export function notifyDamage(results = []) {
  for (const result of results) {
    if (result.missing) {
      ui.notifications.warn(game.i18n.format("CYPHER.Warning.targetMissing", { name: result.name }));
    } else if (result.vehicle) {
      const key = result.destroyed
        ? "CYPHER.Notify.DamageVehicleDestroyed"
        : result.broken
          ? "CYPHER.Notify.DamageVehicleBroken"
          : "CYPHER.Notify.DamageVehiclePart";
      ui.notifications.info(game.i18n.format(key, result));
    } else if (result.character) {
      const stat = game.i18n.localize(CONFIG.CYPHER.stats[result.stat]);
      const key = result.wound ? "CYPHER.Notify.DamagePoolWound" : "CYPHER.Notify.DamagePool";
      const wound = result.wound ? game.i18n.localize(CONFIG.CYPHER.wounds[result.wound].label) : "";
      ui.notifications.info(game.i18n.format(key, { name: result.name, stat, wound }));
    } else {
      // A player sees the damage, never the NPC's health left.
      const taken = game.user.isGM ? "CYPHER.Notify.DamageTaken" : "CYPHER.Notify.DamageTakenHidden";
      const key = result.defeated ? "CYPHER.Notify.DamageDefeated" : taken;
      ui.notifications.info(game.i18n.format(key, result));
    }
  }
}

/** @type {Record<string, import("./card-actions.mjs").CardAction>} */
const ACTIONS = {
  /**
   * Apply an attack's damage to the targets stored on the card (or the selected tokens when none were
   * stored). With no announced difficulty the click also says that it hit. Characters take it from a Pool chosen by the clicking user.
   */
  applyDamage: {
    activeGMOnly: true,
    once: true,
    async collect(button, message) {
      const found = messageTask(message);
      const task = found?.task;
      const selected = [...game.user.targets].map(token => token.document.uuid);
      // Targets Damage on hit already hit only take what the damage grew by since, if anything.
      const effect = button.dataset.effect === "true";
      const amount = found
        ? hitDamage({
            damage: task.damage,
            success: cardSuccess(task, found.outcome.success),
            die: found.die,
            useEffect: effect
          })
        : null;
      const targets = resolveTargets(task?.targets, selected).filter(
        uuid =>
          manualDamageAmount({
            amount: amount ?? 0,
            uuid,
            appliedTo: task?.damageAppliedTo ?? [],
            appliedAmount: task?.damageAppliedAmount ?? null
          }) > 0
      );
      if (!targets.length) {
        ui.notifications.warn("CYPHER.Warning.noTargets", { localize: true });
        return null;
      }
      // Choose the Pool for each character here: the run may happen on the GM's client.
      const stats = {};
      // And the part of each vehicle; a vehicle with nothing left to hit is dropped with a warning.
      const parts = {};
      for (const uuid of [...targets]) {
        const actor = fromUuidSync(uuid)?.actor;
        if (actor?.type === "vehicle") {
          if (!targetableParts(actor.system.parts).length) {
            ui.notifications.warn(game.i18n.format("CYPHER.Warning.vehicleNoPart", { name: actor.name }));
            targets.splice(targets.indexOf(uuid), 1);
            continue;
          }
          const partId = await askPart(actor);
          if (!partId) return null;
          parts[uuid] = partId;
          continue;
        }
        if (actor?.type !== "character") continue;
        const stat = await askPool(actor);
        if (!stat) return null;
        stats[uuid] = stat;
      }
      if (!targets.length) return null;
      return { targets, stats, parts, effect };
    },
    allowed: (message, user) => user.isGM || message.author?.id === user.id,
    local: (_message, user, { targets }) => targets.every(uuid => owns(fromUuidSync(uuid)?.actor, user)),
    async run(message, data) {
      const applied = data.auto ? [] : await ruleHit(message);
      const dealt = await queueWrite(`${message.id}.damage`, () => dealDamage(message, data));
      return [...applied, ...dealt];
    },
    notify: results => notifyDamage(results)
  }
};
