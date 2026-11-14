import { labelChoices } from "../../data/fields.mjs";
import { ringPercent } from "../../helpers/display.mjs";
import { defaultHealth, defaultWound } from "../../rules/npc.mjs";
import { EFFECT_ACTIONS, bindEffectMenu, effectsContext } from "../../helpers/effects.mjs";
import { addModeToggle, updateModeToggle } from "../../helpers/mode-toggle.mjs";
import CypherActorSheet from "./actor-sheet.mjs";

/**
 * NPC sheet laid out as a creature card, play first: a band with the name and "level (target number)",
 * health, Armor and Movement pinned under it, then what an encounter uses (modifications, attacks, Combat,
 * GM intrusion) and the reading text in folds below. Damage comes from the attack card, the token's
 * Health bar or the combat tracker, not from here.
 */
export default class NPCSheet extends CypherActorSheet {
  /** @override */
  static DEFAULT_OPTIONS = {
    classes: ["npc"],
    position: { width: 480, height: 560 },
    actions: {
      ...EFFECT_ACTIONS,
      toggleMode: NPCSheet.#onToggleMode,
      addAttack: NPCSheet.#onAddAttack,
      removeAttack: NPCSheet.#onRemoveAttack,
      addModification: NPCSheet.#onAddModification,
      removeModification: NPCSheet.#onRemoveModification,
      resetHealth: NPCSheet.#onResetHealth,
      attack: NPCSheet.#onAttack
    }
  };

  /**
   * Edit mode shows the attack list as editable rows and the object settings; Play mode shows one
   * attack button per attack. Opens in Edit mode until the NPC has attacks or is an object.
   * @type {"play"|"edit"|null}
   */
  #mode = null;

  /** Health bar fill as last drawn, so a re-render can animate from it. */
  #healthFill = null;

  /** Whether the Notes fold is open, kept across re-renders. */
  #notesOpen = false;

  /** Whether the GM fold is open, kept across re-renders. */
  #gmOpen = false;

  /** Whether the Effects fold is open; until the user toggles it, open when the NPC has effects. */
  #effectsOpen = null;

  /** Whether the Description fold is open; until the user toggles it, closed in Play and open in Edit. */
  #loreOpen = null;

  /** @override */
  async _onRender(context, options) {
    await super._onRender(context, options);
    updateModeToggle(this.element, this.#locked);
    this.element.querySelector(".npc-fold.notes")?.addEventListener("toggle", event => {
      this.#notesOpen = event.target.open;
    });
    this.element.querySelector(".npc-fold.gm")?.addEventListener("toggle", event => {
      this.#gmOpen = event.target.open;
    });
    this.element.querySelector(".npc-fold.effects")?.addEventListener("toggle", event => {
      if (event.target.open !== context.effectsOpen) this.#effectsOpen = event.target.open;
    });
    this.element.querySelector(".npc-fold.lore")?.addEventListener("toggle", event => {
      // A re-render fires toggle for a fold drawn open; only a change from what was drawn is the user's.
      if (event.target.open !== context.loreOpen) this.#loreOpen = event.target.open;
    });
    // A re-render replaces the bar, so start it from the previous fill and let the CSS transition run.
    const fill = this.element.querySelector(".health-bar i");
    if (!fill) return;
    const target = fill.style.getPropertyValue("--cy-pct");
    const previous = this.#healthFill;
    this.#healthFill = target;
    if (!previous || previous === target) return;
    fill.style.transition = "none";
    fill.style.setProperty("--cy-pct", previous);
    fill.getBoundingClientRect();
    fill.style.removeProperty("transition");
    fill.style.setProperty("--cy-pct", target);
  }

  /** Play mode, or a user who can't edit this NPC. */
  get #locked() {
    return !this.isEditable || this.#mode === "play";
  }

  /** The effects list offers only its switch while locked. */
  get effectsLocked() {
    return this.#locked;
  }

  /** @override */
  async _onFirstRender(context, options) {
    await super._onFirstRender(context, options);
    bindEffectMenu(this);
  }

  /** @inheritDoc */
  async _renderFrame(options) {
    const frame = await super._renderFrame(options);
    return this.isEditable ? addModeToggle(frame) : frame;
  }

  /** @override */
  static PARTS = {
    header: { template: `${this.TEMPLATES}/actor/npc/header.hbs` },
    body: { template: `${this.TEMPLATES}/actor/npc/body.hbs`, scrollable: [""] },
    limited: { template: `${this.TEMPLATES}/actor/npc/limited.hbs`, scrollable: [""] }
  };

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
  async _prepareContext(options) {
    const context = await super._prepareContext(options);
    const { system } = this.actor;
    const { CYPHER } = CONFIG;
    this.#mode ??= system.attacks.length || system.object ? "play" : "edit";
    const atZero = system.object && system.level === 0;
    const localize = key => game.i18n.localize(key);
    const attackRows = system.attacks.map(attack => {
      const { amount, stat } = attack.poolDamage;
      const wound = attack.wound ? localize(CYPHER.wounds[attack.wound].label) : "";
      return {
        id: attack.id,
        name: attack.name,
        area: attack.area,
        wound: attack.wound,
        woundLabel: attack.wound
          ? attack.count > 1
            ? game.i18n.format("CYPHER.Sheet.WoundsInflicted", { count: attack.count, wound })
            : game.i18n.format("CYPHER.Sheet.WoundInflicted", { wound })
          : "",
        onDodgeLabel: attack.onDodge
          ? game.i18n.format("CYPHER.Sheet.OnDodge", { wound: localize(CYPHER.wounds[attack.onDodge].label) })
          : "",
        ignoreArmor: attack.ignoreArmor,
        levelLabel: attack.level ? game.i18n.format("CYPHER.Sheet.AttackLevel", { level: attack.level }) : "",
        poolLabel:
          amount && stat
            ? game.i18n.format("CYPHER.Sheet.PoolDamageInflicted", {
                amount,
                stat: localize(CYPHER.stats[stat])
              })
            : "",
        // Block or Dodge is the default defense, so only a stat defense needs saying.
        defenseLabel: attack.stat
          ? game.i18n.format("CYPHER.Sheet.StatDefense", { stat: localize(CYPHER.stats[attack.stat]) })
          : ""
      };
    });
    const enriched = {
      description: await this._enrich(system.description),
      combat: await this._enrich(system.combat),
      interaction: await this._enrich(system.interaction),
      use: await this._enrich(system.use),
      loot: await this._enrich(system.loot),
      intrusion: await this._enrich(system.intrusion),
      notes: await this._enrich(system.notes)
    };
    const proseField = key => ({
      key,
      field: this.actor.system.schema.fields[key],
      value: system[key],
      source: this.actor._source.system[key],
      enriched: enriched[key]
    });
    // The GM-only fold, in book order; each line hidden in Play mode when empty.
    const gmFields = ["interaction", "use", "loot"].map(proseField);
    const healthDefault = defaultHealth(system.level);
    const modificationRows = system.modificationList.map(mod => ({
      ...mod,
      text: `${mod.task === "other" && mod.label ? mod.label : localize(CYPHER.npcModificationTasks[mod.task])} ${mod.level}`
    }));
    const effects = effectsContext(this.actor, { editable: this.isEditable, locked: this.#locked });
    return Object.assign(context, {
      effects,
      // In Play mode an empty Effects fold is not drawn.
      showEffects: !this.#locked || !effects.empty,
      effectsOpen: this.#effectsOpen ?? !effects.empty,
      target: system.level * 3,
      healthDefault,
      healthDiffers: system.health.max !== healthDefault,
      modificationRows,
      modificationTaskOptions: CYPHER.npcModificationTasks,
      gmFold: game.user.isGM,
      gmOpen: this.#gmOpen,
      healthPct: ringPercent(system.health.value, system.health.max),
      attackRows,
      locked: this.#locked,
      movementLabel: localize(CYPHER.ranges[system.movement]),
      notesOpen: this.#notesOpen,
      woundOptions: labelChoices(CYPHER.wounds),
      statOptions: CYPHER.stats,
      broken: atZero,
      destroyed: atZero && system.excess >= system.originalLevel,
      enriched,
      gmFields,
      intrusion: proseField("intrusion"),
      loreOpen: this.#loreOpen ?? !this.#locked,
      // In Play mode an empty Description fold is not drawn.
      showLore: !this.#locked || !!(system.description || system.motive || system.environment)
    });
  }

  /* -------------------------------------------- */
  /*  Actions                                     */
  /* -------------------------------------------- */

  /**
   * Switch between Play and Edit mode.
   * @this {NPCSheet}
   */
  static async #onToggleMode() {
    this.#mode = this.#mode === "play" ? "edit" : "play";
    await this.render();
  }

  /**
   * Append an empty attack row.
   * @this {NPCSheet}
   */
  static async #onAddAttack() {
    const attacks = foundry.utils.deepClone(this.actor._source.system.attacks);
    attacks.push({
      id: foundry.utils.randomID(),
      name: "",
      // The usual wound for the NPC's level (GM p. 156); the GM changes it if the entry says otherwise.
      wound: defaultWound(this.actor.system.level),
      count: 1,
      onDodge: "",
      ignoreArmor: false,
      level: 0,
      area: false,
      stat: "",
      poolDamage: { stat: "", amount: 0 }
    });
    await this.actor.update({ "system.attacks": attacks });
  }

  /**
   * Remove the attack row in the closest `data-attack-id`.
   * @this {NPCSheet}
   * @param {PointerEvent} _event
   * @param {HTMLElement} target
   */
  static async #onRemoveAttack(_event, target) {
    const { attackId } = target.closest("[data-attack-id]").dataset;
    const attacks = this.actor._source.system.attacks.filter(attack => attack.id !== attackId);
    await this.actor.update({ "system.attacks": attacks });
  }

  /**
   * Append an empty modification row.
   * @this {NPCSheet}
   */
  static async #onAddModification() {
    const list = foundry.utils.deepClone(this.actor._source.system.modificationList);
    list.push({ id: foundry.utils.randomID(), task: "defense", level: this.actor.system.level, label: "" });
    await this.actor.update({ "system.modificationList": list });
  }

  /**
   * Remove the modification row in the closest `data-modification-id`.
   * @this {NPCSheet}
   * @param {PointerEvent} _event
   * @param {HTMLElement} target
   */
  static async #onRemoveModification(_event, target) {
    const { modificationId } = target.closest("[data-modification-id]").dataset;
    const list = this.actor._source.system.modificationList.filter(mod => mod.id !== modificationId);
    await this.actor.update({ "system.modificationList": list });
  }

  /**
   * Set health back to level × 3 (GM p. 70). Only on the GM's click: never automatic.
   * @this {NPCSheet}
   */
  static async #onResetHealth() {
    const health = defaultHealth(this.actor.system.level);
    await this.actor.update({ "system.health.value": health, "system.health.max": health });
  }

  /**
   * Make one of this NPC's attacks against the targeted characters: a chat card per target offers
   * the defenses (CypherActor#attack).
   * @this {NPCSheet}
   * @param {PointerEvent} _event
   * @param {HTMLElement} target
   */
  static async #onAttack(_event, target) {
    await this.actor.attack(target.closest("[data-attack-id]").dataset.attackId);
  }
}
