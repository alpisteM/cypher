import { ringPercent } from "../../helpers/display.mjs";
import { followUpsOf, linkedAbilityIds } from "../../rules/creature-ability.mjs";
import { templateTarget } from "../../rules/effects.mjs";
import { defaultHealth, defaultWound } from "../../rules/npc.mjs";
import { EFFECT_ACTIONS, bindEffectMenu, effectsContext } from "../../helpers/effects.mjs";
import { addModeToggle, updateModeToggle } from "../../helpers/mode-toggle.mjs";
import CypherActorSheet from "./actor-sheet.mjs";

/**
 * NPC sheet laid out as a creature card: a band with the name and "level (target number)", the portrait
 * beside health, Armor and Movement, then tabs: Combat (modifications, attacks, Combat, GM intrusion),
 * Description (the reading text), Effects and Notes. Damage comes from the attack card, the token's
 * Health bar or the combat tracker, not from here.
 */
export default class NPCSheet extends CypherActorSheet {
  /** @override */
  static DEFAULT_OPTIONS = {
    classes: ["npc"],
    position: { width: 520, height: 640 },
    actions: {
      ...EFFECT_ACTIONS,
      toggleMode: NPCSheet.#onToggleMode,
      addAttack: NPCSheet.#onAddAttack,
      addModification: NPCSheet.#onAddModification,
      removeModification: NPCSheet.#onRemoveModification,
      resetHealth: NPCSheet.#onResetHealth,
      attack: NPCSheet.#onAttack,
      useAbility: NPCSheet.#onUseAbility,
      showPortrait: NPCSheet.#onShowPortrait
    }
  };

  /**
   * Edit mode shows the attack list as editable rows; Play mode shows one attack button per attack.
   * Opens in Edit mode until the NPC has attacks.
   * @type {"play"|"edit"|null}
   */
  #mode = null;

  /** Health bar fill as last drawn, so a re-render can animate from it. */
  #healthFill = null;

  /** Creature abilities whose text is open, kept across renders. */
  #openAbilities = new Set();

  /** @override */
  async _onRender(context, options) {
    await super._onRender(context, options);
    updateModeToggle(this.element, this.#locked);
    for (const details of this.element.querySelectorAll(".ability-row > details")) {
      details.addEventListener("toggle", () => {
        const { itemId } = details.closest("[data-item-id]").dataset;
        if (details.open) this.#openAbilities.add(itemId);
        else this.#openAbilities.delete(itemId);
      });
    }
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
    tabs: { template: "templates/generic/tab-navigation.hbs" },
    combat: {
      template: `${this.TEMPLATES}/actor/npc/combat.hbs`,
      templates: [`${this.TEMPLATES}/actor/npc/attack-tags.hbs`],
      scrollable: [""]
    },
    description: { template: `${this.TEMPLATES}/actor/npc/description.hbs`, scrollable: [""] },
    effects: { template: `${this.TEMPLATES}/actor/npc/effects.hbs`, scrollable: [""] },
    notes: { template: `${this.TEMPLATES}/actor/npc/notes.hbs`, scrollable: [""] },
    limited: { template: `${this.TEMPLATES}/actor/npc/limited.hbs`, scrollable: [""] }
  };

  /** @override */
  static TABS = {
    primary: {
      tabs: [
        { id: "combat", icon: "fa-solid fa-hand-fist" },
        { id: "description", icon: "fa-solid fa-book-open" },
        { id: "effects", icon: "fa-solid fa-wand-magic-sparkles" },
        { id: "notes", icon: "fa-solid fa-book" }
      ],
      initial: "combat",
      labelPrefix: "CYPHER.Sheet.NpcTab"
    }
  };

  /** @override */
  async _preparePartContext(partId, context, options) {
    context = await super._preparePartContext(partId, context, options);
    if (context.tabs && partId in context.tabs) context.tab = context.tabs[partId];
    return context;
  }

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
    const items = this.actor.items
      .filter(item => item.type === "creatureAbility")
      .sort((a, b) => a.sort - b.sort);
    this.#mode ??= items.length ? "play" : "edit";
    const localize = key => game.i18n.localize(key);
    const locked = this.#locked;
    // Abilities the NPC's text links are used from the text: Play mode leaves them out of the list.
    const linked = linkedAbilityIds(
      system.combat,
      system.intrusion,
      ...items.map(item => item.system.description)
    );
    const attackRows = items
      .filter(item => item.system.kind === "attack")
      .map(item => this.#attackRow(item, items));
    const abilityRows = await Promise.all(
      items
        .filter(item => item.system.kind !== "attack" && !(locked && linked.has(item.id)))
        .map(async item => ({
          id: item.id,
          name: item.name,
          img: item.img,
          usable: item.system.usable,
          inText: linked.has(item.id),
          open: this.#openAbilities.has(item.id),
          tags: this.#abilityTags(item),
          // Its effects show as an icon, as on attack rows: their names repeat the ability's.
          effects: item.effects.some(effect => !effect.transfer && templateTarget(effect.flags) === "other"),
          description: item.system.description ? await this._enrich(item.system.description) : ""
        }))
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
    const effects = effectsContext(this.actor, { editable: this.isEditable, locked: this.#locked });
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
   * An attack item as a row of the Attacks list: its name, wound and what else it does.
   * @param {Item} item
   * @param {Item[]} items  The NPC's creature abilities, for its follow-ups.
   * @returns {object}
   */
  #attackRow(item, items) {
    const { CYPHER } = CONFIG;
    const localize = key => game.i18n.localize(key);
    const attack = item.system.defense;
    const { amount, stat } = attack.poolDamage;
    const wound = attack.wound ? localize(CYPHER.wounds[attack.wound].label) : "";
    const follows = followUpsOf(
      item.system.then,
      items.filter(other => other.id !== item.id)
    ).map(e => e.name);
    return {
      id: item.id,
      name: item.name,
      img: item.img,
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
        : "",
      effects: item.effects.some(effect => !effect.transfer),
      thenLabel: follows.length
        ? game.i18n.format("CYPHER.CreatureAbility.Sheet.Then", { names: follows.join(", ") })
        : ""
    };
  }

  /**
   * The short tags of a creature ability row: passive, or what its defense and effects do.
   * @param {Item} item
   * @returns {string[]}
   */
  #abilityTags(item) {
    const { CYPHER } = CONFIG;
    const localize = key => game.i18n.localize(key);
    const { kind, defense } = item.system;
    const tags = [];
    if (kind === "passive") tags.push(localize(CYPHER.creatureAbilityKinds.passive));
    if (defense.roll) {
      tags.push(
        defense.stat
          ? game.i18n.format("CYPHER.Sheet.StatDefense", { stat: localize(CYPHER.stats[defense.stat]) })
          : localize("CYPHER.Actor.NPC.Attack.BlockOrDodge")
      );
      if (defense.wound) {
        tags.push(
          game.i18n.format("CYPHER.Sheet.WoundInflicted", {
            wound: localize(CYPHER.wounds[defense.wound].label)
          })
        );
      }
      if (defense.poolDamage.stat && defense.poolDamage.amount) {
        tags.push(
          game.i18n.format("CYPHER.Sheet.PoolDamageInflicted", {
            amount: defense.poolDamage.amount,
            stat: localize(CYPHER.stats[defense.poolDamage.stat])
          })
        );
      }
    }
    return tags;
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
   * Switch between Play and Edit mode.
   * @this {NPCSheet}
   */
  static async #onToggleMode() {
    this.#mode = this.#mode === "play" ? "edit" : "play";
    await this.render();
  }

  /**
   * Create an attack item with the usual wound for the NPC's level (GM p. 156) and open its sheet.
   * @this {NPCSheet}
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
   * @this {NPCSheet}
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
    const item = this._getItem(target);
    if (item) await this.actor.useAbility(item);
  }

  /**
   * Use one of this NPC's creature abilities against the targeted characters (CypherActor#useAbility).
   * @this {NPCSheet}
   * @param {PointerEvent} _event
   * @param {HTMLElement} target
   */
  static async #onUseAbility(_event, target) {
    const item = this._getItem(target);
    if (item) await this.actor.useAbility(item);
  }

  /**
   * Open the portrait in Foundry's image popout (Play mode and limited view); the GM can show it to
   * the players from its header. Edit mode keeps the file picker.
   * @this {NPCSheet}
   */
  static async #onShowPortrait() {
    const { img, name, uuid } = this.actor;
    await new foundry.applications.apps.ImagePopout({ src: img, uuid, window: { title: name } }).render({
      force: true
    });
  }
}
