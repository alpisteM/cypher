import { partHint, requestMightRoll } from "../../../chat/vehicle-card.mjs";
import { promptDamage } from "../../../combat-damage.mjs";
import { targetableParts } from "../../../rules/vehicle.mjs";
import BaseActorSheet from "./actor-sheet.mjs";

/** Part kinds whose broken state calls for the occupants' Might roll. */
const MIGHT_KINDS = new Set(["body", "weapon"]);

/** Lines of the folding reference, in order (`CYPHER.Vehicle.Reference.<key>` and `<key>Value`). */
const REFERENCE = [
  "Attack",
  "Exposed",
  "Obstacle",
  "Tight",
  "Turn",
  "Speed",
  "Brakes",
  "Regain",
  "Collision"
];

/**
 * Vehicle sheet: a quick damage box and the parts grouped by kind, each with its level, state and the
 * rule hint once broken. The part arithmetic lives in the rules and the actor.
 */
export default class BaseVehicleSheet extends BaseActorSheet {
  /** @override */
  static DEFAULT_OPTIONS = {
    actions: {
      applyDamage: BaseVehicleSheet.#onApplyDamage,
      damagePart: BaseVehicleSheet.#onDamagePart,
      addPart: BaseVehicleSheet.#onAddPart,
      removePart: BaseVehicleSheet.#onRemovePart,
      stepLost: BaseVehicleSheet.#onStepLost,
      stepExcess: BaseVehicleSheet.#onStepExcess,
      requestMight: BaseVehicleSheet.#onRequestMight
    }
  };

  /** Which folds are open, kept across re-renders. */
  #open = new Set();

  /**
   * Edit mode unlocks the name, level, Armor and the part list; Play mode keeps the damage controls.
   * Opens in Edit mode until the vehicle has parts.
   * @override
   */
  _initialMode() {
    return this.actor.system.parts.length ? "play" : "edit";
  }

  /**
   * A user with limited permission sees only the portrait, the name and the Description.
   * @override
   */
  _configureRenderParts(options) {
    return this._splitLimited(super._configureRenderParts(options));
  }

  /** @override */
  async _onRender(context, options) {
    await super._onRender(context, options);
    for (const fold of this.element.querySelectorAll("details[data-fold]")) {
      fold.addEventListener("toggle", event => {
        if (event.target.open) this.#open.add(fold.dataset.fold);
        else this.#open.delete(fold.dataset.fold);
      });
    }
    // The damage box and the new part's kind are action arguments, never part of the form.
    for (const control of this.element.querySelectorAll("[data-argument]")) {
      control.addEventListener("change", event => event.stopPropagation());
    }
    this.#argument("amount")?.addEventListener("keydown", event => {
      if (event.key !== "Enter") return;
      event.preventDefault();
      this.#applyTypedDamage();
    });
  }

  /** @override */
  async _prepareContext(options) {
    const context = await super._prepareContext(options);
    const { system } = this.actor;
    const { CYPHER } = CONFIG;
    const t = key => game.i18n.localize(key);
    const source = this.actor._source.system.parts;
    const kindLabel = kind => t(CYPHER.vehicleParts[kind]);
    const open = targetableParts(system.parts);
    const targets = new Set(open.map(part => part.id));
    const rows = system.parts.map((part, index) => {
      const down = part.state === "broken" || part.state === "destroyed";
      return {
        ...part,
        index,
        source: source[index],
        kindLabel: kindLabel(part.kind),
        stateLabel: t(`CYPHER.Vehicle.State.${part.state}`),
        atZero: part.current === 0,
        target: targets.has(part.id),
        hint: down ? partHint(part.kind, part.state) : "",
        mightRoll: game.user.isGM && part.state === "broken" && MIGHT_KINDS.has(part.kind)
      };
    });
    const groups = Object.keys(CYPHER.vehicleParts)
      .map(kind => ({ kind, label: kindLabel(kind), rows: rows.filter(row => row.kind === kind) }))
      .filter(group => group.rows.length);
    const preferred = (open.find(part => part.kind === "body") ?? open[0])?.id;
    return Object.assign(context, {
      locked: this.locked,
      groups,
      targets: open.map(part => ({
        id: part.id,
        label: `${part.name || kindLabel(part.kind)} (${part.current}/${part.originalLevel})`,
        selected: part.id === preferred
      })),
      kinds: Object.entries(CYPHER.vehicleParts).map(([key, label]) => ({ key, label: t(label) })),
      status: system.status.map(key => t(`CYPHER.Vehicle.Status.${key}`)),
      reference: REFERENCE.map(key => ({
        label: t(`CYPHER.Vehicle.Reference.${key}`),
        value: t(`CYPHER.Vehicle.Reference.${key}Value`)
      })),
      open: Object.fromEntries([...this.#open].map(key => [key, true])),
      enriched: {
        description: await this._enrich(system.description),
        notes: await this._enrich(system.notes)
      }
    });
  }

  /**
   * A control that holds an action's argument: `amount`, `part` and `ignoreArmor` for the damage,
   * `kind` for a new part.
   * @param {string} name
   * @returns {HTMLInputElement|HTMLSelectElement|null}
   */
  #argument(name) {
    return this.element.querySelector(`[data-argument="${name}"]`);
  }

  /**
   * Apply the amount typed in the damage box to the chosen part (CypherActor#applyDamage posts the card).
   */
  async #applyTypedDamage() {
    const input = this.#argument("amount");
    const amount = Number.parseInt(input?.value);
    if (!(amount > 0)) return;
    const partId = this.#argument("part")?.value || undefined;
    const ignoreArmor = !!this.#argument("ignoreArmor")?.checked;
    input.value = "";
    await this.actor.applyDamage(amount, { partId, ignoreArmor });
  }

  /**
   * Change one part of the stored array and save the whole array once.
   * @param {string} partId
   * @param {(part: object) => object|null} change  The new part, or null to remove it.
   */
  async #changePart(partId, change) {
    const parts = foundry.utils.deepClone(this.actor._source.system.parts);
    const index = parts.findIndex(part => part.id === partId);
    if (index < 0) return;
    const next = change(parts[index]);
    if (next) parts[index] = next;
    else parts.splice(index, 1);
    await this.actor.update({ "system.parts": parts });
  }

  /**
   * The part a control belongs to.
   * @param {HTMLElement} target
   * @returns {object|undefined}  The prepared part (with `originalLevel`, `current`).
   */
  #part(target) {
    const { partId } = target.closest("[data-part-id]").dataset;
    return this.actor.system.parts.find(part => part.id === partId);
  }

  /* -------------------------------------------- */
  /*  Actions                                     */
  /* -------------------------------------------- */

  /**
   * @this {BaseVehicleSheet}
   */
  static async #onApplyDamage() {
    await this.#applyTypedDamage();
  }

  /**
   * Ask how much damage hits this part, and apply it.
   * @this {BaseVehicleSheet}
   * @param {PointerEvent} _event
   * @param {HTMLElement} target
   */
  static async #onDamagePart(_event, target) {
    const part = this.#part(target);
    if (!part) return;
    const name = part.name || game.i18n.localize(CONFIG.CYPHER.vehicleParts[part.kind]);
    await promptDamage(this.actor, { name, partId: part.id });
  }

  /**
   * Add a part of the kind chosen next to the button, named after its kind, at the vehicle's level.
   * @this {BaseVehicleSheet}
   */
  static async #onAddPart() {
    const kind = this.#argument("kind")?.value || "body";
    const parts = foundry.utils.deepClone(this.actor._source.system.parts);
    parts.push({
      id: foundry.utils.randomID(),
      kind,
      name: game.i18n.localize(CONFIG.CYPHER.vehicleParts[kind]),
      level: null,
      lost: 0,
      excess: 0
    });
    await this.actor.update({ "system.parts": parts });
  }

  /**
   * @this {BaseVehicleSheet}
   * @param {PointerEvent} _event
   * @param {HTMLElement} target
   */
  static async #onRemovePart(_event, target) {
    const part = this.#part(target);
    if (part) await this.#changePart(part.id, () => null);
  }

  /**
   * Step a part's level: `data-delta` 1 raises it (one lost level less), -1 lowers it. Raising it from 0
   * is a repair: the data model clears the excess damage.
   * @this {BaseVehicleSheet}
   * @param {PointerEvent} _event
   * @param {HTMLElement} target
   */
  static async #onStepLost(_event, target) {
    const part = this.#part(target);
    if (!part) return;
    // From a lost value past the original level (the vehicle's level was lowered), a repair reaches 1.
    const lost =
      Number(target.dataset.delta) > 0 ? Math.min(part.lost, part.originalLevel) - 1 : part.lost + 1;
    if (lost < 0 || lost > part.originalLevel || lost === part.lost) return;
    await this.#changePart(part.id, source => ({ ...source, lost }));
  }

  /**
   * Step the damage a part has taken at level 0 (from 0 to its original level, which destroys it).
   * @this {BaseVehicleSheet}
   * @param {PointerEvent} _event
   * @param {HTMLElement} target
   */
  static async #onStepExcess(_event, target) {
    const part = this.#part(target);
    if (!part) return;
    const excess = Math.clamp(part.excess + Number(target.dataset.delta), 0, part.originalLevel);
    if (excess === part.excess) return;
    await this.#changePart(part.id, source => ({ ...source, excess }));
  }

  /**
   * Open the roll request set to the Might roll for this broken body or weapon (GM only).
   * @this {BaseVehicleSheet}
   * @param {PointerEvent} _event
   * @param {HTMLElement} target
   */
  static #onRequestMight(_event, target) {
    const part = this.#part(target);
    if (part) requestMightRoll(this.actor, part);
  }
}
