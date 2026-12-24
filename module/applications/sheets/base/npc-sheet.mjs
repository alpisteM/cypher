import { ringPercent } from "../../../helpers/display.mjs";
import { linkedAbilityIds } from "../../../rules/creature-ability.mjs";
import { templateTarget } from "../../../rules/effects.mjs";
import { defaultHealth, defaultWound } from "../../../rules/npc.mjs";
import { EFFECT_ACTIONS, bindEffectMenu, effectsContext } from "../../../helpers/effects.mjs";
import { createRowMenu, openRowMenu } from "../../../helpers/row-menu.mjs";
import BaseActorSheet from "./actor-sheet.mjs";

/** A creature ability's row, in a set that gives it a menu. */
const ABILITY_ROW = "[data-item-row][data-item-id]";

/**
 * NPC sheet: level, health, Armor and Movement, modifications, attacks and abilities, the reading text,
 * effects and notes. Damage comes from the attack card, the token's Health bar or the combat tracker,
 * not from here.
 */
export default class BaseNPCSheet extends BaseActorSheet {
  /** @override */
  static DEFAULT_OPTIONS = {
    actions: {
      ...EFFECT_ACTIONS,
      addAttack: BaseNPCSheet.#onAddAttack,
      addModification: BaseNPCSheet.#onAddModification,
      removeModification: BaseNPCSheet.#onRemoveModification,
      resetHealth: BaseNPCSheet.#onResetHealth,
      useAbility: BaseNPCSheet.#onUseAbility,
      showPortrait: BaseNPCSheet.#onShowPortrait,
      itemMenu: BaseNPCSheet.#onItemMenu
    }
  };

  /** Creature abilities whose text is open, kept across renders. */
  #openAbilities = new Set();

  /**
   * Edit mode shows the attacks and abilities with Edit and Delete; Play mode uses them. Opens in Edit
   * mode until the NPC has any.
   * @override
   */
  _initialMode() {
    return this.actor.itemTypes.creatureAbility.length ? "play" : "edit";
  }

  /** @override */
  async _onRender(context, options) {
    await super._onRender(context, options);
    for (const details of this.element.querySelectorAll("[data-item-id] details[data-description]")) {
      details.addEventListener("toggle", () => {
        const { itemId } = details.closest("[data-item-id]").dataset;
        if (details.open) this.#openAbilities.add(itemId);
        else this.#openAbilities.delete(itemId);
      });
    }
  }

  /** @override */
  async _onFirstRender(context, options) {
    await super._onFirstRender(context, options);
    createRowMenu(this.element, ABILITY_ROW, this.#abilityMenuEntries());
    bindEffectMenu(this);
  }

  /**
   * A user with limited permission sees only the portrait, the name and the Description.
   * @override
   */
  _configureRenderParts(options) {
    return this._splitLimited(super._configureRenderParts(options));
  }

  /** @override */
  async _prepareContext(options) {
    const context = await super._prepareContext(options);
    const { system } = this.actor;
    const { CYPHER } = CONFIG;
    const items = this.actor.items
      .filter(item => item.type === "creatureAbility")
      .sort((a, b) => a.sort - b.sort);
    const localize = key => game.i18n.localize(key);
    const { locked } = this;
    // Abilities the NPC's text links are used from the text: Play mode leaves them out of the list.
    const linked = linkedAbilityIds(
      system.combat,
      system.intrusion,
      ...items.map(item => item.system.description)
    );
    const rows = list => Promise.all(list.map(item => this.#row(item, linked)));
    const attackRows = await rows(items.filter(item => item.system.kind === "attack"));
    const abilityRows = await rows(
      items.filter(item => item.system.kind !== "attack" && !(locked && linked.has(item.id)))
    );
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
    // After Description, Motive and Environment, in book order; each hidden in Play mode when empty.
    const loreFields = ["interaction", "use", "loot"].map(proseField);
    const healthDefault = defaultHealth(system.level);
    const modificationRows = system.modificationList.map(mod => ({
      ...mod,
      // The book's own words when given ("Dodge", "Deception"), else the task's name.
      name: mod.label || localize(CYPHER.npcModificationTasks[mod.task])
    }));
    const effects = effectsContext(this.actor, { editable: this.isEditable, locked: this.effectsLocked });
    return Object.assign(context, {
      effects,
      target: system.level * 3,
      healthDiffers: system.health.max !== healthDefault,
      modificationRows,
      modificationTaskOptions: CYPHER.npcModificationTasks,
      healthPct: ringPercent(system.health.value, system.health.max),
      attackRows,
      abilityRows,
      showAbilities: abilityRows.length > 0 || !locked,
      locked,
      movementLabel: localize(CYPHER.ranges[system.movement]),
      enriched,
      loreFields,
      intrusion: proseField("intrusion"),
      hasLore: !!(
        system.description ||
        system.motive ||
        system.environment ||
        loreFields.some(field => field.value)
      )
    });
  }

  /**
   * A creature ability as a row of the Attacks or Abilities list: its name, the defense it calls for
   * when that is a stat defense, and what it inflicts (a wound, in its colour, or Pool damage).
   * @param {Item} item
   * @param {Set<string>} linked  Ids of the abilities the NPC's text links.
   * @returns {Promise<object>}
   */
  async #row(item, linked) {
    const { CYPHER } = CONFIG;
    const localize = key => game.i18n.localize(key);
    const { defense } = item.system;
    const wound = defense.roll ? defense.wound : "";
    const { amount, stat } = defense.poolDamage;
    let damage = "";
    if (wound) {
      const label = localize(CYPHER.wounds[wound].label);
      damage =
        defense.count > 1
          ? game.i18n.format("CYPHER.Sheet.WoundsInflicted", { count: defense.count, wound: label })
          : game.i18n.format("CYPHER.Sheet.WoundInflicted", { wound: label });
    } else if (defense.roll && amount && stat) {
      damage = game.i18n.format("CYPHER.Sheet.PoolDamageInflicted", {
        amount,
        stat: localize(CYPHER.stats[stat])
      });
    }
    return {
      id: item.id,
      name: item.name,
      img: item.img,
      usable: item.system.usable,
      wound,
      damage,
      // Block or Dodge is the usual defense, so only a stat defense needs saying.
      defense:
        defense.roll && defense.stat
          ? game.i18n.format("CYPHER.Sheet.StatDefense", { stat: localize(CYPHER.stats[defense.stat]) })
          : "",
      effects: item.effects.some(effect => !effect.transfer && templateTarget(effect.flags) === "other"),
      inText: linked.has(item.id),
      open: this.#openAbilities.has(item.id),
      description: item.system.description ? await this._enrich(item.system.description) : ""
    };
  }

  /**
   * An NPC holds only creature abilities: other items have no place on its sheet.
   * @override
   */
  async _onDropItem(event, item) {
    if (item.type !== "creatureAbility") {
      ui.notifications.warn("CYPHER.Warning.npcAbilitiesOnly", { localize: true });
      return null;
    }
    return super._onDropItem(event, item);
  }

  /* -------------------------------------------- */
  /*  Actions                                     */
  /* -------------------------------------------- */

  /**
   * Create an attack item with the usual wound for the NPC's level (GM p. 156) and open its sheet.
   * @this {BaseNPCSheet}
   */
  static async #onAddAttack() {
    const [item] = await this.actor.createEmbeddedDocuments("Item", [
      {
        type: "creatureAbility",
        name: game.i18n.localize("CYPHER.Sheet.UnnamedAttack"),
        system: { kind: "attack", defense: { roll: true, wound: defaultWound(this.actor.system.level) } }
      }
    ]);
    item?.sheet.render({ force: true, editing: true });
  }

  /**
   * Append an empty modification row.
   * @this {BaseNPCSheet}
   */
  static async #onAddModification() {
    const list = foundry.utils.deepClone(this.actor._source.system.modificationList);
    list.push({
      id: foundry.utils.randomID(),
      task: "speedDefense",
      level: this.actor.system.level,
      label: ""
    });
    await this.actor.update({ "system.modificationList": list });
  }

  /**
   * Remove the modification row in the closest `data-modification-id`.
   * @this {BaseNPCSheet}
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
   * @this {BaseNPCSheet}
   */
  static async #onResetHealth() {
    const health = defaultHealth(this.actor.system.level);
    await this.actor.update({ "system.health.value": health, "system.health.max": health });
  }

  /**
   * Use one of this NPC's creature abilities against the targeted characters (CypherActor#useAbility).
   * @this {BaseNPCSheet}
   * @param {PointerEvent} _event
   * @param {HTMLElement} target
   */
  static async #onUseAbility(_event, target) {
    const item = this._getItem(target);
    if (item) await this.actor.useAbility(item);
  }

  /**
   * @this {BaseNPCSheet}
   * @param {PointerEvent} event
   * @param {HTMLElement} target
   */
  static #onItemMenu(event, target) {
    openRowMenu(event, target, ABILITY_ROW);
  }

  /**
   * The actions of an attack or ability row, on a right click.
   * @returns {ContextMenuEntry[]}
   */
  #abilityMenuEntries() {
    return [
      {
        label: "CYPHER.Sheet.ItemOpen",
        icon: '<i class="fa-solid fa-pen-to-square"></i>',
        onClick: (_event, row) => this._getItem(row)?.sheet.render({ force: true })
      },
      {
        label: "CYPHER.Sheet.ItemToChat",
        icon: '<i class="fa-solid fa-comment"></i>',
        onClick: (_event, row) => this._getItem(row)?.toChat()
      },
      {
        label: "CYPHER.Sheet.Delete",
        icon: '<i class="fa-solid fa-trash"></i>',
        visible: () => this.isEditable,
        onClick: (_event, row) => this._deleteItem(this._getItem(row))
      }
    ];
  }

  /**
   * Open the portrait in Foundry's image popout (Play mode and limited view); the GM can show it to
   * the players from its header. Edit mode keeps the file picker.
   * @this {BaseNPCSheet}
   */
  static async #onShowPortrait() {
    const { img, name, uuid } = this.actor;
    await new foundry.applications.apps.ImagePopout({ src: img, uuid, window: { title: name } }).render({
      force: true
    });
  }
}
