/**
 * The vehicle part card: posted when a hit breaks or destroys a part of a vehicle, with the rule's
 * consequence as a hint and, for a broken body or weapon, a GM-only button that opens the roll request
 * set to the occupants' Might roll.
 */
import RollRequest from "./applications/roll-request.mjs";
import { registerCardActions } from "./chat.mjs";
import { SYSTEM_ID } from "./settings.mjs";

const { renderTemplate } = foundry.applications.handlebars;

const TEMPLATE = "systems/cypher/templates/chat/vehicle-part.hbs";

/** Kinds whose break can leave a moving vehicle out of control. */
const OUT_OF_CONTROL = new Set(["body", "control", "power"]);

/**
 * The localized hint for a part kind in a state. A destroyed part without its own text reads as broken.
 * @param {string} kind
 * @param {string} state  `broken` or `destroyed`.
 * @returns {string}
 */
export function partHint(kind, state) {
  const key = `CYPHER.Vehicle.Hint.${kind}.${state}`;
  return game.i18n.has(key)
    ? game.i18n.localize(key)
    : game.i18n.localize(`CYPHER.Vehicle.Hint.${kind}.broken`);
}

/**
 * Register the card's GM action. Called during init, after registerChat.
 */
export function registerVehicleCard() {
  registerCardActions({
    vehicleMightRoll: {
      allowed: (_message, user) => user.isGM,
      local: (_message, user) => user.isGM,
      async run(message) {
        const flag = message.getFlag(SYSTEM_ID, "vehiclePart");
        const actor = flag && (await fromUuid(flag.actor));
        const part = actor?.system.parts?.find(p => p.id === flag.partId);
        if (!actor || !part) throw new Error("CYPHER.Warning.targetMissing");
        return requestMightRoll(actor, part);
      }
    }
  });
}

/**
 * Post the card for a part that just became broken or destroyed.
 * @param {Actor} actor     The vehicle.
 * @param {object} part     The part (with its derived `name`, `kind`).
 * @param {{hint: string, mightRoll: boolean}} change  From `stateChange`.
 * @returns {Promise<ChatMessage>}
 */
export async function postVehiclePartCard(actor, part, change) {
  const t = key => game.i18n.localize(key);
  const [kind, state] = change.hint.split(".");
  const content = await renderTemplate(TEMPLATE, {
    title: game.i18n.format("CYPHER.Vehicle.CardTitle", {
      vehicle: actor.name,
      part: part.name || t(CONFIG.CYPHER.vehicleParts[kind])
    }),
    state,
    stateLine: game.i18n.format("CYPHER.Vehicle.CardState", {
      kind: t(CONFIG.CYPHER.vehicleParts[kind]),
      state: t(`CYPHER.Vehicle.State.${state}`)
    }),
    hint: partHint(kind, state),
    outOfControl: state === "broken" && OUT_OF_CONTROL.has(kind) ? t("CYPHER.Vehicle.OutOfControl") : "",
    mightRoll: change.mightRoll
  });
  return ChatMessage.implementation.create({
    content,
    speaker: ChatMessage.implementation.getSpeaker({ actor }),
    flags: { [SYSTEM_ID]: { vehiclePart: { actor: actor.uuid, partId: part.id, ...change } } }
  });
}

/**
 * Open the roll request set to the Might roll for a broken body or weapon (GM only): a hazard with a
 * Might defense, difficulty 5, a moderate wound on a failure. The GM still picks who rolls.
 * @param {Actor} actor  The vehicle.
 * @param {object} part
 * @returns {RollRequest|null}
 */
export function requestMightRoll(actor, part) {
  const name = part.name || game.i18n.localize(CONFIG.CYPHER.vehicleParts[part.kind]);
  return RollRequest.open({
    preset: {
      label: game.i18n.format("CYPHER.Vehicle.MightRollLabel", { vehicle: actor.name, part: name }),
      difficulty: 5,
      hazard: { stat: "might", wound: "moderate" }
    }
  });
}
