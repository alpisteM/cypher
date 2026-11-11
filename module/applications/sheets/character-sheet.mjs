import { canBuyAdvancement, tierComplete } from "../../rules/advancement.mjs";
import { artifactLevelText } from "../../rules/artifact.mjs";
import { armorEffects } from "../../rules/attack.mjs";
import { cypherSpace } from "../../rules/cypher.mjs";
import { rallyCost, recoveryFormula, restChoice, unusedRecoveries } from "../../rules/recovery.mjs";
import { SENTENCE_TYPES, grantedItems } from "../../documents/sentence.mjs";
import {
  abilityIsUsable,
  cypherSlots,
  freeUseRows,
  ringPercent,
  sentenceParts
} from "../../helpers/display.mjs";
import { poolDragData } from "../../helpers/macros.mjs";
import { skipRollDialog } from "../../keybindings.mjs";
import { SYSTEM_ID, automation, getSetting } from "../../settings.mjs";
import {
  buyAdvancementFlow,
  chooseAbility,
  chooseGenreSkill,
  newArcDialog
} from "../advancement-dialogs.mjs";
import CharacterCreator from "../character-creator.mjs";
import { sentenceChoices } from "../sentence-choices.mjs";
import CypherActorSheet from "./actor-sheet.mjs";

const { DialogV2 } = foundry.applications.api;
const { renderTemplate } = foundry.applications.handlebars;
const CHOICE_TEMPLATE = "systems/cypher/templates/dialog/choice.hbs";

/**
 * Player character sheet: Pools, wounds and recoveries always in view, items in tabs.
 */
export default class CharacterSheet extends CypherActorSheet {
  /** @override */
  static DEFAULT_OPTIONS = {
    classes: ["character"],
    position: { width: 800, height: 860 },
    actions: {
      rollStat: CharacterSheet.#onRollStat,
      rollDefense: CharacterSheet.#onRollDefense,
      toggleWound: CharacterSheet.#onToggleWound,
      rally: CharacterSheet.#onRally,
      treat: CharacterSheet.#onTreat,
      useRecovery: CharacterSheet.#onUseRecovery,
      resetRecoveries: CharacterSheet.#onResetRecoveries,
      nonRestRecovery: CharacterSheet.#onNonRestRecovery,
      spendXP: CharacterSheet.#onSpendXP,
      useCypher: CharacterSheet.#onUseCypher,
      useArtifact: CharacterSheet.#onUseArtifact,
      toggleDescription: CharacterSheet.#onToggleDescription,
      toggleMode: CharacterSheet.#onToggleMode,
      toggleFreeUse: CharacterSheet.#onToggleFreeUse,
      buyAdvancement: CharacterSheet.#onBuyAdvancement,
      pickFreeAbility: CharacterSheet.#onPickFreeAbility,
      newArc: CharacterSheet.#onNewArc,
      arcEvent: CharacterSheet.#onArcEvent,
      openCreator: CharacterSheet.#onOpenCreator,
      applyBenefits: CharacterSheet.#onApplyBenefits,
      advanceTier: CharacterSheet.#onAdvanceTier
    }
  };

  /** @override */
  static PARTS = {
    header: {
      template: `${this.TEMPLATES}/actor/character/header.hbs`,
      templates: [`${this.TEMPLATES}/actor/character/sentence-word.hbs`]
    },
    tabs: { template: `${this.TEMPLATES}/actor/character/tab-rail.hbs` },
    abilities: {
      template: `${this.TEMPLATES}/actor/character/abilities.hbs`,
      templates: [
        "item-icon",
        "item-name",
        "item-description",
        "item-controls",
        "item-list-header",
        "free-use",
        "equip-toggle"
      ].map(name => `${this.TEMPLATES}/actor/character/${name}.hbs`),
      scrollable: [""]
    },
    skills: { template: `${this.TEMPLATES}/actor/character/skills.hbs`, scrollable: [""] },
    cyphers: { template: `${this.TEMPLATES}/actor/character/cyphers.hbs`, scrollable: [""] },
    equipment: { template: `${this.TEMPLATES}/actor/character/equipment.hbs`, scrollable: [""] },
    advancement: { template: `${this.TEMPLATES}/actor/character/advancement.hbs`, scrollable: [""] },
    notes: { template: `${this.TEMPLATES}/actor/character/notes.hbs`, scrollable: [""] },
    status: { template: `${this.TEMPLATES}/actor/character/status.hbs`, scrollable: [""] }
  };

  /** @override */
  static TABS = {
    primary: {
      tabs: [
        { id: "abilities", icon: "fa-solid fa-bolt" },
        { id: "skills", icon: "fa-solid fa-screwdriver-wrench" },
        { id: "cyphers", icon: "fa-solid fa-gem" },
        { id: "equipment", icon: "fa-solid fa-suitcase" },
        { id: "advancement", icon: "fa-solid fa-arrow-trend-up" },
        { id: "notes", icon: "fa-solid fa-book" }
      ],
      initial: "abilities",
      labelPrefix: "CYPHER.Sheet.Tab"
    }
  };

  /** Column headings of each item list, by Item type. */
  static COLUMNS = {
    ability: [
      "CYPHER.Item.Ability.FIELDS.cost.label",
      "CYPHER.Item.Ability.FIELDS.activation.label",
      "CYPHER.Item.Ability.FIELDS.tier.label"
    ],
    skill: [
      "CYPHER.Item.Skill.FIELDS.assets.label",
      "CYPHER.Item.Skill.FIELDS.level.label",
      "CYPHER.Item.Skill.FIELDS.stat.label"
    ],
    cypher: ["CYPHER.Item.Cypher.FIELDS.kind.label", "CYPHER.Item.Cypher.FIELDS.level.label"],
    artifact: ["CYPHER.Item.Artifact.FIELDS.level.label", "CYPHER.Item.Artifact.FIELDS.depletion.label"],
    weapon: [
      "CYPHER.Item.Weapon.FIELDS.damage.label",
      "CYPHER.Item.Weapon.FIELDS.range.label",
      "CYPHER.Item.Weapon.FIELDS.equipped.label"
    ],
    armor: [
      "CYPHER.Item.Armor.FIELDS.weight.label",
      "CYPHER.Sheet.ArmorSteps",
      "CYPHER.Item.Armor.FIELDS.equipped.label"
    ],
    equipment: ["CYPHER.Item.Physical.FIELDS.quantity.label"]
  };

  /**
   * Play mode locks the numbers that only change through buttons (advancements, the creation wizard);
   * Edit mode lets the owner correct them by hand. A character not yet created opens in Edit mode.
   * @type {"play"|"edit"|null}
   */
  #mode = null;

  /** Ids of the items whose description is open in their row. Kept only while the sheet exists. */
  #openDescriptions = new Set();

  /** @override */
  async _prepareContext(options) {
    const context = await super._prepareContext(options);
    const { CYPHER } = CONFIG;
    this.#mode ??= this.actor.system.needsCreation ? "edit" : "play";
    const { system } = this.actor;
    const poolFields = context.systemFields.pools.fields;
    const defensesFor = stat => [
      ...Object.entries(CYPHER.defenses)
        .filter(([, defense]) => defense.stat === stat)
        .map(([key, { label }]) => ({ key, label, text: label })),
      // The Pool card names the stat, so its button only says "Defense"; the tooltip has the full name.
      { key: "stat", stat, label: CYPHER.statDefenses[stat], text: "CYPHER.Defense.StatShort" }
    ];
    const majorRally = getSetting("majorRally");
    const xpSplitHint = CYPHER.xpSplit[getSetting("xpSplit")]?.hint ?? null;
    const carried = this.actor.itemTypes.cypher.length;

    return Object.assign(context, {
      isGM: game.user.isGM,
      xpSplitHint,
      locked: this.#mode === "play",
      columns: this.constructor.COLUMNS,
      sentence: this.#prepareSentence(),
      // Added with Apply character options off: the benefits wait for their button.
      unapplied: this.actor.isOwner
        ? SENTENCE_TYPES.flatMap(type => this.actor.itemTypes[type]).filter(
            item => !item.getFlag("cypher", "applied")
          )
        : [],
      cypherCount: cypherSpace(carried, system.cypherLimit),
      cypherSlots: cypherSlots(carried, system.cypherLimit),
      recoveryFormula: recoveryFormula(system.tier, system.recoveries.bonus),
      pools: Object.entries(CYPHER.stats).map(([key, label]) => {
        const source = context.systemSource.pools[key];
        return {
          key,
          label,
          source,
          fields: poolFields[key].fields,
          pct: ringPercent(source.value, source.max),
          edgeZero: source.edge === 0,
          defenses: defensesFor(key)
        };
      }),
      wounds: Object.entries(CYPHER.wounds).map(([key, { label, hint }]) => {
        const { value, max } = system.wounds[key];
        const cost = rallyCost(key, { majorRally });
        return {
          key,
          label,
          hint,
          value,
          maxField: context.systemFields.wounds.fields[key].fields.max,
          maxSource: context.systemSource.wounds[key].max,
          boxes: Array.from({ length: max }, (_, index) => ({
            index,
            number: index + 1,
            filled: index < value
          })),
          rally: cost === null ? null : game.i18n.format("CYPHER.Sheet.Rally", { cost })
        };
      }),
      recoveries: Object.entries(CYPHER.recoveries).map(([key, label]) => ({
        key,
        label,
        hint: CYPHER.recoveryHints[key],
        used: system.recoveries[key]
      }))
    });
  }

  /** Ring fill of each Pool as last drawn, so a re-render can animate from it. */
  #ringFill = {};

  /** @override */
  async _onRender(context, options) {
    await super._onRender(context, options);
    // A re-render replaces the ring, so start it from the previous fill and let the CSS transition run.
    for (const gauge of this.element.querySelectorAll(".ring-gauge[data-stat]")) {
      const { stat } = gauge.dataset;
      const target = gauge.style.getPropertyValue("--cy-pct");
      const previous = this.#ringFill[stat];
      this.#ringFill[stat] = target;
      if (!previous || previous === target) continue;
      // Jump to the previous fill without a transition, then let the change to the new one animate.
      gauge.style.transition = "none";
      gauge.style.setProperty("--cy-pct", previous);
      gauge.getBoundingClientRect();
      gauge.style.removeProperty("transition");
      gauge.style.setProperty("--cy-pct", target);
    }
  }

  /** @override */
  changeTab(tab, group, options) {
    super.changeTab(tab, group, options);
    for (const button of this.element.querySelectorAll(".tab-rail [data-tab]")) {
      button.setAttribute("aria-selected", String(button.dataset.tab === tab));
    }
  }

  /** @override */
  async _preparePartContext(partId, context, options) {
    context = await super._preparePartContext(partId, context, options);
    if (partId in context.tabs) context.tab = context.tabs[partId];
    const { itemTypes } = this.actor;
    switch (partId) {
      case "abilities": {
        // The header sentence shows every descriptor and the first of the other types; list the rest here.
        const { sentence } = this.actor.system;
        // Every active focus is in the sentence; a former focus stays listed here, marked.
        const inSentence = new Set([
          ...sentence.descriptors,
          ...sentence.foci,
          sentence.species,
          sentence.type
        ]);
        context.sentenceItems = SENTENCE_TYPES.flatMap(type => itemTypes[type]).filter(
          item => !inSentence.has(item)
        );
        context.formerFoci = Object.fromEntries(sentence.formerFoci.map(item => [item.id, true]));
        const formerNames = new Map(sentence.formerFoci.map(item => [item.id, item.name]));
        context.abilities = itemTypes.ability
          .sort((a, b) => a.system.tier - b.system.tier || a.sort - b.sort)
          .map(item => ({
            item,
            cost: item.abilityCost(),
            action: abilityIsUsable(item.system) ? "rollItem" : null,
            formerFocus: formerNames.get(item.getFlag(SYSTEM_ID, "grantedBy")) ?? null
          }));
        context.descriptions = await this.#prepareDescriptions([
          ...context.sentenceItems,
          ...itemTypes.ability
        ]);
        break;
      }
      case "skills":
        context.skills = itemTypes.skill.sort((a, b) => a.sort - b.sort);
        context.descriptions = await this.#prepareDescriptions(itemTypes.skill);
        break;
      case "cyphers": {
        context.cyphers = itemTypes.cypher;
        context.artifacts = itemTypes.artifact;
        // The level, or its formula while the level is still to be rolled, by item id.
        context.artifactLevels = Object.fromEntries(
          itemTypes.artifact.map(item => [item.id, artifactLevelText(item.system)])
        );
        context.descriptions = await this.#prepareDescriptions([...itemTypes.cypher, ...itemTypes.artifact]);
        break;
      }
      case "equipment":
        context.weapons = itemTypes.weapon;
        context.armor = itemTypes.armor;
        context.equipment = itemTypes.equipment;
        // Only a shield can be equipped: gear shows that column only for a character who has one.
        context.hasShield = itemTypes.equipment.some(item => item.system.shield);
        context.gearColumns = [
          ...this.constructor.COLUMNS.equipment,
          ...(context.hasShield ? ["CYPHER.Item.Equipment.FIELDS.equipped.label"] : [])
        ];
        context.armorEffects = this.#armorEffectsText();
        Object.assign(context, this.#prepareFreeUse());
        context.descriptions = await this.#prepareDescriptions([
          ...itemTypes.weapon,
          ...itemTypes.armor,
          ...itemTypes.equipment
        ]);
        break;
      case "advancement":
        Object.assign(context, this.#prepareAdvancement(context));
        break;
      case "notes":
        context.enriched = {
          biography: await this._enrich(this.actor.system.biography),
          notes: await this._enrich(this.actor.system.notes)
        };
        break;
    }
    return context;
  }

  /**
   * What the worn armor does to rolls, as one line. The rolls already apply it; this only shows it.
   * @returns {string|null}
   */
  #armorEffectsText() {
    const { system, wornArmor } = this.actor;
    const effects = armorEffects(wornArmor?.system, system.proficiencies.armor);
    if (!effects) return null;
    return game.i18n.format(
      effects.speed ? "CYPHER.Sheet.ArmorEffectsSpeed" : "CYPHER.Sheet.ArmorEffects",
      effects
    );
  }

  /**
   * Weapons and armor the character can freely use. Everyone freely uses light weapons (p. 15), so only
   * armor can be "none".
   * @returns {object}
   */
  #prepareFreeUse() {
    const { CYPHER } = CONFIG;
    const { proficiencies } = this.actor.system;
    const hint = game.i18n.localize("CYPHER.Sheet.FreeUseHint");
    const families = [...(this.actor.itemTypes.type[0]?.system.weaponFamilies ?? [])]
      .map(family => game.i18n.localize(CYPHER.weaponFamilies[family]))
      .join(", ");
    return {
      weaponUse: {
        kind: "weapons",
        label: "CYPHER.Sheet.WeaponUse",
        rows: freeUseRows(CYPHER.weaponWeights, proficiencies.weapons, { always: ["light"] }),
        hint: families ? `${hint} ${game.i18n.format("CYPHER.Sheet.FreeUseAlso", { list: families })}` : hint
      },
      armorUse: {
        kind: "armor",
        label: "CYPHER.Sheet.ArmorUse",
        rows: freeUseRows(CYPHER.armorWeights, proficiencies.armor),
        hint
      }
    };
  }

  /**
   * Advancements of the tier, free abilities waiting to be chosen, and character arcs.
   * @param {object} context
   * @returns {object}
   */
  #prepareAdvancement(context) {
    const { CYPHER } = CONFIG;
    const { system } = this.actor;
    const fields = context.systemFields.advancements.fields;
    const pending = this.actor.pendingAbilities;
    return {
      advancements: Object.entries(CYPHER.advancements).map(([key, label]) => {
        const check = canBuyAdvancement(system, key);
        const bought = system.advancements[key];
        return {
          key,
          label,
          hint: CYPHER.advancementHints[key],
          bought,
          field: fields[key],
          reason: bought || check.ok ? null : `CYPHER.Warning.${check.reason}`,
          otherChoice:
            key === "other" && bought ? CYPHER.advancementOthers[system.advancements.otherChoice] : null
        };
      }),
      // Advance tier off: the step waits for this button once the tier is complete.
      advanceTo: this.actor.isOwner && tierComplete(system.advancements) ? system.tier + 1 : null,
      pending: {
        ...pending,
        any: this.actor.isOwner && pending.focus + pending.genre > 0,
        skill: system.sentence.realWorld
      },
      arcs: system.arcs.map(arc => ({
        ...arc,
        statusLabel: CYPHER.arcStatuses[arc.status],
        active: arc.status === "active",
        succeeded: arc.status === "succeeded",
        open: ["active", "succeeded"].includes(arc.status)
      }))
    };
  }

  /**
   * "I am a [descriptor] [species] [type] who [focus]". The species is optional and left out when absent.
   * @returns {object}
   */
  #prepareSentence() {
    return sentenceParts(this.actor.system.sentence, type => game.i18n.localize(`TYPES.Item.${type}`));
  }

  /**
   * A Pool roll button drags its Pool, for a hotbar macro; item rows drag as in core.
   * @override
   */
  async _onDragStart(event) {
    const { stat } = event.currentTarget.dataset;
    if (!stat) return super._onDragStart(event);
    event.dataTransfer.setData("text/plain", JSON.stringify(poolDragData(this.actor.uuid, stat)));
  }

  /**
   * Dropping a descriptor, species, type or focus adds it with its benefits, replacing the one the
   * character already had (a species with a second descriptor makes room for two descriptors).
   * @override
   */
  async _onDropItem(event, item) {
    if (!SENTENCE_TYPES.includes(item.type) || item.parent === this.actor)
      return super._onDropItem(event, item);
    if (!this.actor.isOwner) return null;
    const replaced = this.#replacedBy(item);
    if (replaced.length && !(await this.#confirmReplace(replaced))) return null;
    // Apply character options off: only the item is added; Apply benefits on the sheet does the rest.
    if (!automation("characterOptions")) {
      for (const old of replaced) await this.actor.removeSentenceItem(old);
      return this.actor.addSentenceItem(item);
    }
    const choices = await sentenceChoices(this.actor, item);
    if (!choices) return null;
    for (const old of replaced) await this.actor.removeSentenceItem(old);
    return this.actor.applySentenceItem(item, choices);
  }

  /**
   * The sentence items a new one replaces.
   * @param {Item} item
   * @returns {Item[]}
   */
  #replacedBy(item) {
    const same = this.actor.itemTypes[item.type];
    if (item.type !== "descriptor" || !this.actor.system.sentence.species?.system.secondDescriptor)
      return same;
    return same.length < 2 ? [] : same.slice(1);
  }

  /**
   * Ask before replacing sentence items, listing what goes with them.
   * @param {Item[]} items
   * @returns {Promise<boolean>}
   */
  async #confirmReplace(items) {
    const names = items.flatMap(item => [item, ...grantedItems(this.actor, item)]).map(i => i.name);
    const list = names.map(name => `<li>${foundry.utils.escapeHTML(name)}</li>`).join("");
    return DialogV2.confirm({
      window: { title: "CYPHER.Sheet.ReplaceSentence", icon: "fa-solid fa-right-left" },
      classes: ["cypher", "themed", "theme-dark"],
      content: `<p>${game.i18n.localize("CYPHER.Sheet.ReplaceSentenceHint")}</p><ul>${list}</ul>`
    });
  }

  /** @override */
  async _processSubmitData(event, form, submitData, options) {
    if (this.#mode === "play") this.#capPools(form, submitData);
    return super._processSubmitData(event, form, submitData, options);
  }

  /**
   * In Play mode a typed Pool value stops at the maximum (recoveries go "up to your maximum", p. 302).
   * Only Perfected Form (p. 227) goes above it: that is set in Edit mode, and a value already above the
   * maximum stays.
   * @param {HTMLFormElement} form
   * @param {object} submitData
   */
  #capPools(form, submitData) {
    for (const [stat, pool] of Object.entries(submitData.system?.pools ?? {})) {
      const { value, max } = this.actor._source.system.pools[stat];
      const cap = Math.max(value, max);
      if (!(pool.value > cap)) continue;
      pool.value = cap;
      // With nothing to update the sheet doesn't render again, so the input has to be put right here.
      form.querySelector(`[name="system.pools.${stat}.value"]`).value = cap;
    }
  }

  /* -------------------------------------------- */
  /*  Actions                                     */
  /* -------------------------------------------- */

  /**
   * @this {CharacterSheet}
   * @param {PointerEvent} event
   * @param {HTMLElement} target
   */
  static async #onRollStat(event, target) {
    await this.actor.rollTask({ stat: target.dataset.stat, dialog: !skipRollDialog(event) });
  }

  /**
   * @this {CharacterSheet}
   * @param {PointerEvent} event
   * @param {HTMLElement} target
   */
  static async #onRollDefense(event, target) {
    const { defense, stat } = target.dataset;
    await this.actor.rollDefense(defense, { stat, task: { dialog: !skipRollDialog(event) } });
  }

  /**
   * Clicking an empty box takes wounds up to it; clicking a filled box heals it and those after it.
   * @this {CharacterSheet}
   * @param {PointerEvent} _event
   * @param {HTMLElement} target
   */
  static async #onToggleWound(_event, target) {
    const { severity } = target.dataset;
    const index = Number(target.dataset.index);
    const { value } = this.actor.system.wounds[severity];
    if (index < value) await this.actor.healWound(severity, value - index);
    else await this.actor.takeWound(severity, index + 1 - value);
  }

  /**
   * @this {CharacterSheet}
   * @param {PointerEvent} _event
   * @param {HTMLElement} target
   */
  static async #onRally(_event, target) {
    await this.actor.rally(target.dataset.severity);
  }

  /**
   * @this {CharacterSheet}
   * @param {PointerEvent} _event
   * @param {HTMLElement} target
   */
  static async #onTreat(_event, target) {
    await this.actor.treat(target.dataset.severity);
  }

  /**
   * Take a recovery, asking first when the player has a choice to make.
   * @this {CharacterSheet}
   * @param {PointerEvent} _event
   * @param {HTMLElement} target
   */
  static async #onUseRecovery(_event, target) {
    const { key } = target.dataset;
    const options = await this.#recoveryOptions(key);
    if (options) await this.actor.useRecovery(key, options);
  }

  /**
   * @this {CharacterSheet}
   */
  static async #onResetRecoveries() {
    await this.actor.resetRecoveries();
  }

  /**
   * Spend a recovery with no benefit, against an ongoing effect (p. 307).
   * @this {CharacterSheet}
   */
  static async #onNonRestRecovery() {
    const { recoveries, stats } = CONFIG.CYPHER;
    const unused = unusedRecoveries(this.actor.system.recoveries);
    if (!unused.length) {
      ui.notifications.warn("CYPHER.Warning.noRecoveries", { localize: true });
      return;
    }
    const localize = key => game.i18n.localize(key);
    const option = (value, label) => `<option value="${value}">${localize(label)}</option>`;
    const result = await DialogV2.input({
      window: { title: "CYPHER.Sheet.NonRestRecovery", icon: "fa-solid fa-shield-halved" },
      classes: ["cypher", "themed", "theme-dark"],
      content: `<p>${localize("CYPHER.Sheet.NonRestRecoveryHint")}</p>
        <div class="form-group">
          <label>${localize("CYPHER.Sheet.NonRestRecoveryKey")}</label>
          <select name="recovery">${unused.map(key => option(key, recoveries[key])).join("")}</select>
        </div>
        <div class="form-group">
          <label>${localize("CYPHER.Sheet.NonRestDefense")}</label>
          <select name="stat">
            ${option("", "CYPHER.Sheet.NonRestNoDefense")}
            ${Object.entries(stats)
              .map(([key, label]) => option(key, label))
              .join("")}
          </select>
        </div>`,
      ok: { label: "CYPHER.Sheet.NonRestSpend", icon: "fa-solid fa-shield-halved" }
    });
    if (result) await this.actor.useNonRestRecovery(result.recovery, { stat: result.stat || undefined });
  }

  /**
   * Spend XP from the sheet: a player intrusion (proposed to the GM), a reroll or lucky shot made
   * without a card, or any other amount. In Play mode this is how XP goes down by hand. The table
   * says what it is for by voice, so nothing is typed.
   * @this {CharacterSheet}
   */
  static async #onSpendXP() {
    const { xp } = this.actor.system;
    const uses = ["playerIntrusion", "reroll", "luckyShot", "other"];
    const choices = await Promise.all(
      uses.map((value, i) =>
        renderTemplate(CHOICE_TEMPLATE, {
          name: "use",
          value,
          text: game.i18n.localize(`CYPHER.Sheet.SpendXPUses.${value}`),
          on: i === 0
        })
      )
    );
    const result = await DialogV2.input({
      window: { title: "CYPHER.Sheet.SpendXPTitle", icon: "fa-solid fa-coins" },
      classes: ["cypher", "themed", "theme-dark", "spend-xp"],
      content: `<div class="cy-choices spend-xp-uses">${choices.join("")}</div>
        <div class="form-group">
          <label>${game.i18n.localize("CYPHER.Sheet.SpendXPAmount")}</label>
          <input type="number" name="amount" value="1" min="1" max="${xp}" step="1" disabled>
        </div>`,
      render: (_event, dialog) => {
        const amount = dialog.element.querySelector('input[name="amount"]');
        dialog.element
          .querySelectorAll('input[name="use"]')
          .forEach(input =>
            input.addEventListener("change", () => (amount.disabled = input.value !== "other"))
          );
      },
      ok: { label: "CYPHER.Sheet.SpendXP", icon: "fa-solid fa-coins" }
    });
    if (!result) return;
    if (result.use === "playerIntrusion") await this.actor.playerIntrusion();
    else if (result.use === "other") await this.actor.spendXP(result.amount);
    else await this.actor.spendXP(1, game.i18n.localize(`CYPHER.Sheet.SpendXPUseReason.${result.use}`));
  }

  /**
   * Use a cypher after confirming, since it's used up.
   * @this {CharacterSheet}
   * @param {PointerEvent} _event
   * @param {HTMLElement} target
   */
  static async #onUseCypher(_event, target) {
    await this._getItem(target)?.confirmUse();
  }

  /**
   * Apply the benefits of a sentence item (species, descriptor, type or focus) after the player picks
   * its choices.
   * @this {CharacterSheet}
   * @param {PointerEvent} _event
   * @param {HTMLElement} target
   */
  static async #onApplyBenefits(_event, target) {
    const item = this._getItem(target);
    if (!item) return;
    const choices = await sentenceChoices(this.actor, item);
    if (choices) await this.actor.applySentenceBenefits(item, choices);
  }

  /**
   * Use an artifact; its depletion die is rolled and shown on the card.
   * @this {CharacterSheet}
   * @param {PointerEvent} _event
   * @param {HTMLElement} target
   */
  static async #onUseArtifact(_event, target) {
    await this._getItem(target)?.use();
  }

  /**
   * The enriched description of each open item, by id. Only open rows are enriched, on every render.
   * An editor left empty stores bare tags, which count as no description.
   * @param {Item[]} items
   * @returns {Promise<Record<string, {html: string}>>}
   */
  async #prepareDescriptions(items) {
    const open = items.filter(item => this.#openDescriptions.has(item.id));
    const entries = await Promise.all(
      open.map(async item => {
        const { description } = item.system;
        const html = description.replace(/<[^>]*>/g, "").trim()
          ? await foundry.applications.ux.TextEditor.implementation.enrichHTML(description, {
              secrets: item.isOwner,
              relativeTo: item
            })
          : "";
        return [item.id, { html }];
      })
    );
    return Object.fromEntries(entries);
  }

  /**
   * Open or close an item's description in its row. A render replaces the row's button, so focus
   * goes back to the new one.
   * @this {CharacterSheet}
   * @param {PointerEvent} _event
   * @param {HTMLElement} target
   */
  static async #onToggleDescription(_event, target) {
    const { id } = this._getItem(target) ?? {};
    if (!id) return;
    if (!this.#openDescriptions.delete(id)) this.#openDescriptions.add(id);
    await this.render({ parts: [target.closest("section[data-tab]").dataset.tab] });
    this.element.querySelector(`[data-item-id="${id}"] .item-name`)?.focus();
  }

  /**
   * @this {CharacterSheet}
   */
  static #onOpenCreator() {
    CharacterCreator.open(this.actor);
  }

  /**
   * Switch between Play and Edit mode.
   * @this {CharacterSheet}
   */
  static async #onToggleMode() {
    this.#mode = this.#mode === "play" ? "edit" : "play";
    await this.render();
  }

  /**
   * Mark a weapon or armor weight as freely used or not.
   * @this {CharacterSheet}
   * @param {PointerEvent} _event
   * @param {HTMLElement} target
   */
  static async #onToggleFreeUse(_event, target) {
    const { kind, weight } = target.dataset;
    const used = new Set(this.actor.system.proficiencies[kind]);
    if (!used.delete(weight)) used.add(weight);
    await this.actor.update({ [`system.proficiencies.${kind}`]: [...used] });
  }

  /**
   * @this {CharacterSheet}
   * @param {PointerEvent} _event
   * @param {HTMLElement} target
   */
  static async #onBuyAdvancement(_event, target) {
    await buyAdvancementFlow(this.actor, target.dataset.key);
  }

  /**
   * @this {CharacterSheet}
   */
  static async #onAdvanceTier() {
    await this.actor.advanceTier();
  }

  /**
   * @this {CharacterSheet}
   * @param {PointerEvent} _event
   * @param {HTMLElement} target
   */
  static async #onPickFreeAbility(_event, target) {
    const { kind } = target.dataset;
    if (kind === "genre" && this.actor.system.sentence.realWorld) {
      const name = await chooseGenreSkill();
      if (name) await this.actor.pickGenreSkill(name);
      return;
    }
    const uuid = await chooseAbility(this.actor, kind);
    if (uuid) await this.actor.pickFreeAbility(kind, uuid);
  }

  /**
   * @this {CharacterSheet}
   */
  static async #onNewArc() {
    const arc = await newArcDialog();
    if (arc) await this.actor.startArc(arc);
  }

  /**
   * @this {CharacterSheet}
   * @param {PointerEvent} _event
   * @param {HTMLElement} target
   */
  static async #onArcEvent(_event, target) {
    await this.actor.arcEvent(target.closest("[data-arc-id]").dataset.arcId, target.dataset.event);
  }

  /**
   * Options for CypherActor#useRecovery: a one-action recovery can be a Last action, and a long rest
   * may remove either moderate or minor wounds.
   * @param {string} key
   * @returns {Promise<object|null>}  null if the player closed the dialog.
   */
  async #recoveryOptions(key) {
    const title = game.i18n.localize(CONFIG.CYPHER.recoveries[key]);
    const ask = (content, buttons) =>
      DialogV2.wait({
        window: { title, icon: "fa-solid fa-heart-pulse" },
        classes: ["cypher", "themed", "theme-dark"],
        content: `<p>${game.i18n.localize(content)}</p>`,
        buttons,
        rejectClose: false
      });

    if (key === "action") {
      return ask("CYPHER.Sheet.RecoveryActionHint", [
        { action: "action", label: "CYPHER.Activation.Action", default: true, callback: () => ({}) },
        {
          action: "lastAction",
          label: "CYPHER.Sheet.LastActionBonus",
          callback: () => ({ lastAction: true })
        }
      ]);
    }
    const choice = restChoice(key, this.actor.system.wounds);
    if (choice) return { choice };
    return ask("CYPHER.Sheet.RestChoiceHint", [
      {
        action: "moderate",
        label: "CYPHER.Wound.Moderate",
        default: true,
        callback: () => ({ choice: "moderate" })
      },
      { action: "minor", label: "CYPHER.Wound.Minor", callback: () => ({ choice: "minor" }) }
    ]);
  }
}
