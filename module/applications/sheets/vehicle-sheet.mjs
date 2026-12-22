import { partHint, requestMightRoll } from "../../chat/vehicle-card.mjs";
import { targetableParts } from "../../rules/vehicle.mjs";
import { addModeToggle, updateModeToggle } from "../../helpers/mode-toggle.mjs";
import CypherActorSheet from "./actor-sheet.mjs";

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
 * Vehicle sheet: the NPC card's band and quick damage box, then the parts grouped by kind, each with
 * its level, state and the rule hint once broken. The part arithmetic lives in the rules and the actor.
 */
export default class VehicleSheet extends CypherActorSheet {
  /** @override */
  static DEFAULT_OPTIONS = {
    classes: ["npc", "vehicle"],
    position: { width: 500, height: 600 },
    actions: {
      applyDamage: VehicleSheet.#onApplyDamage,
      addPart: VehicleSheet.#onAddPart,
      removePart: VehicleSheet.#onRemovePart,
      stepLost: VehicleSheet.#onStepLost,
      stepExcess: VehicleSheet.#onStepExcess,
      requestMight: VehicleSheet.#onRequestMight,
      toggleMode: VehicleSheet.#onToggleMode
    }
  };

  /** @override */
  static PARTS = {
    header: { template: `${this.TEMPLATES}/actor/vehicle/header.hbs` },
    body: { template: `${this.TEMPLATES}/actor/vehicle/body.hbs`, scrollable: [""] },
    limited: { template: `${this.TEMPLATES}/actor/npc/limited.hbs`, scrollable: [""] }
  };

  /**
   * Edit mode unlocks the name, level, Armor and the part list; Play mode keeps the damage controls.
   * Opens in Edit mode until the vehicle has parts.
   * @type {"play"|"edit"|null}
   */
  #mode = null;

  /** Play mode, or a user who can't edit this vehicle. */
  get #locked() {
    return !this.isEditable || this.#mode === "play";
  }

  /** @inheritDoc */
  async _renderFrame(options) {
    const frame = await super._renderFrame(options);
    return this.isEditable ? addModeToggle(frame) : frame;
  }

  /** Which folds are open, kept across re-renders. */
  #open = new Set();

  /**
   * A user with limited permission sees only the portrait, the name and the Description.
   * @override
   */
  _configureRenderParts(options) {
    const parts = super._configureRenderParts(options);
    if (this.document.limited) return { limited: parts.limited };
    delete parts.limited;
    return parts;
  }

  /** @override */
  async _onRender(context, options) {
    await super._onRender(context, options);
    updateModeToggle(this.element, this.#locked);
    for (const fold of this.element.querySelectorAll("details[data-fold]")) {
      fold.addEventListener("toggle", event => {
        if (event.target.open) this.#open.add(fold.dataset.fold);
        else this.#open.delete(fold.dataset.fold);
      });
    }
    // The damage box and the new part's kind are action arguments, never part of the form.
    for (const control of this.element.querySelectorAll(".npc-damage input, .npc-damage select, .add-kind")) {
      control.addEventListener("change", event => event.stopPropagation());
    }
    this.element.querySelector(".damage-amount")?.addEventListener("keydown", event => {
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
    this.#mode ??= system.parts.length ? "play" : "edit";
    const t = key => game.i18n.localize(key);
    const source = this.actor._source.system.parts;
    const kindLabel = kind => t(CYPHER.vehicleParts[kind]);
    const rows = system.parts.map((part, index) => {
      const down = part.state === "broken" || part.state === "destroyed";
      return {
        ...part,
        index,
        source: source[index],
        kindLabel: kindLabel(part.kind),
        stateLabel: t(`CYPHER.Vehicle.State.${part.state}`),
        atZero: part.current === 0,
        hint: down ? partHint(part.kind, part.state) : "",
        mightRoll: game.user.isGM && part.state === "broken" && MIGHT_KINDS.has(part.kind)
      };
    });
    const groups = Object.keys(CYPHER.vehicleParts)
      .map(kind => ({ kind, label: kindLabel(kind), rows: rows.filter(row => row.kind === kind) }))
      .filter(group => group.rows.length);
    const open = targetableParts(system.parts);
    const preferred = (open.find(part => part.kind === "body") ?? open[0])?.id;
    return Object.assign(context, {
      locked: this.#locked,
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
   * Apply the amount typed in the damage box to the chosen part (CypherActor#applyDamage posts the card).
   */
  async #applyTypedDamage() {
    const box = this.element.querySelector(".npc-damage");
    const input = box?.querySelector(".damage-amount");
    const amount = Number.parseInt(input?.value);
    if (!(amount > 0)) return;
    const partId = box.querySelector("select.damage-part")?.value || undefined;
    const ignoreArmor = !!box.querySelector("input.damage-ignore")?.checked;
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
   * @this {VehicleSheet}
   */
  static async #onApplyDamage() {
    await this.#applyTypedDamage();
  }

  /**
   * Switch between Play and Edit mode.
   * @this {VehicleSheet}
   */
  static async #onToggleMode() {
    this.#mode = this.#mode === "play" ? "edit" : "play";
    await this.render();
  }

  /**
   * Add a part of the kind chosen next to the button, named after its kind, at the vehicle's level.
   * @this {VehicleSheet}
   */
  static async #onAddPart() {
    const kind = this.element.querySelector(".add-kind")?.value || "body";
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
   * @this {VehicleSheet}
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
   * @this {VehicleSheet}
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
   * @this {VehicleSheet}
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
   * @this {VehicleSheet}
   * @param {PointerEvent} _event
   * @param {HTMLElement} target
   */
  static #onRequestMight(_event, target) {
    const part = this.#part(target);
    if (part) requestMightRoll(this.actor, part);
  }
}
