import { createRowMenu } from "../../../helpers/row-menu.mjs";
import { canBuyAdvancement, tierComplete } from "../../../rules/advancement.mjs";
import { shiftWarnings } from "../../../rules/superhero.mjs";
import { artifactLevelText } from "../../../rules/artifact.mjs";
import { armorEffects, freelyUsesArmor, freelyUsesWeapon } from "../../../rules/attack.mjs";
import { cypherSpace } from "../../../rules/cypher.mjs";
import {
  FOCUS_ROLES,
  changeModes,
  needsTimingWarning,
  replaceTargets
} from "../../../rules/sentence-change.mjs";
import { canPay } from "../../../rules/automation.mjs";
import { rallyCost, recoveryFormula, restChoice, unusedRecoveries } from "../../../rules/recovery.mjs";
import { SENTENCE_TYPES, grantedItems } from "../../../documents/sentence.mjs";
import {
  abilityCostParts,
  abilityIsUsable,
  cypherSlots,
  freeUseRows,
  ringPercent,
  sentenceParts
} from "../../../helpers/display.mjs";
import { EFFECT_ACTIONS, bindEffectMenu, effectsContext } from "../../../helpers/effects.mjs";
import { poolDragData } from "../../../helpers/macros.mjs";
import { skipRollDialog } from "../../../keybindings.mjs";
import { SYSTEM_ID, automation, getSetting } from "../../../settings.mjs";
import {
  buyAdvancementFlow,
  chooseAbility,
  chooseGenreSkill,
  newArcDialog
} from "../../advancement-dialogs.mjs";
import { DEFENSE_ICONS } from "../../../chat/defense-text.mjs";
import CharacterCreator from "../../character-creator.mjs";
import { sentenceChoices } from "../../sentence-choices.mjs";
import BaseActorSheet from "./actor-sheet.mjs";

const { DialogV2 } = foundry.applications.api;
const { renderTemplate } = foundry.applications.handlebars;
const CHOICE_TEMPLATE = "systems/cypher/templates/dialog/choice.hbs";

/** An embedded item's row, with the item's menu. */
const ITEM_ROW = "[data-item-row][data-item-id]";

/**
 * Player character sheet: Pools, wounds, recoveries, the lists of items, advancements and arcs.
 */
export default class BaseCharacterSheet extends BaseActorSheet {
  /** @override */
  static DEFAULT_OPTIONS = {
    actions: {
      ...EFFECT_ACTIONS,
      rollStat: BaseCharacterSheet.#onRollStat,
      rollDefense: BaseCharacterSheet.#onRollDefense,
      toggleWound: BaseCharacterSheet.#onToggleWound,
      rally: BaseCharacterSheet.#onRally,
      treat: BaseCharacterSheet.#onTreat,
      useRecovery: BaseCharacterSheet.#onUseRecovery,
      resetRecoveries: BaseCharacterSheet.#onResetRecoveries,
      nonRestRecovery: BaseCharacterSheet.#onNonRestRecovery,
      spendXP: BaseCharacterSheet.#onSpendXP,
      useCypher: BaseCharacterSheet.#onUseCypher,
      useArtifact: BaseCharacterSheet.#onUseArtifact,
      toggleDescription: BaseCharacterSheet.#onToggleDescription,
      itemMenu: BaseCharacterSheet.#onItemMenu,
      toggleFreeUse: BaseCharacterSheet.#onToggleFreeUse,
      buyAdvancement: BaseCharacterSheet.#onBuyAdvancement,
      pickFreeAbility: BaseCharacterSheet.#onPickFreeAbility,
      newArc: BaseCharacterSheet.#onNewArc,
      arcEvent: BaseCharacterSheet.#onArcEvent,
      removeArc: BaseCharacterSheet.#onRemoveArc,
      openCreator: BaseCharacterSheet.#onOpenCreator,
      applyBenefits: BaseCharacterSheet.#onApplyBenefits,
      advanceTier: BaseCharacterSheet.#onAdvanceTier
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
   * Edit mode lets the owner correct by hand the numbers that only change through buttons in Play mode
   * (advancements, the creation wizard). A character not yet created opens in Edit mode.
   * @override
   */
  _initialMode() {
    return this.actor.system.needsCreation ? "edit" : "play";
  }

  /** The mode itself: whoever can't edit a character not yet created sees its Edit mode, disabled. */
  get locked() {
    return this._mode === "play";
  }

  /** @override */
  get effectsLocked() {
    return !this.isEditable || this.locked;
  }

  /** Ids of the items whose description is open in their row. Kept only while the sheet exists. */
  #openDescriptions = new Set();

  /** @override */
  async _prepareContext(options) {
    const context = await super._prepareContext(options);
    const { CYPHER } = CONFIG;
    const { system } = this.actor;
    const poolFields = context.systemFields.pools.fields;
    const defensesFor = stat => [
      ...Object.entries(CYPHER.defenses)
        .filter(([, defense]) => defense.stat === stat)
        .map(([key, { label }]) => ({ key, label, text: label, icon: DEFENSE_ICONS[key] })),
      // The Pool card names the stat, so its button only says "Defense"; the tooltip has the full name.
      {
        key: "stat",
        stat,
        label: CYPHER.statDefenses[stat],
        text: "CYPHER.Defense.StatShort",
        icon: DEFENSE_ICONS.stat
      }
    ];
    const majorRally = getSetting("majorRally");
    const xpSplitHint = CYPHER.xpSplit[getSetting("xpSplit")]?.hint ?? null;
    const carried = this.actor.itemTypes.cypher.length;

    return Object.assign(context, {
      isGM: game.user.isGM,
      xpSplitHint,
      locked: this.locked,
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
      currencyName:
        game.settings.get(SYSTEM_ID, "currencyName").trim() ||
        game.i18n.localize("CYPHER.Actor.Character.FIELDS.currency.label"),
      recoveryFormula: recoveryFormula(system.tier, system.recoveries.bonus),
      // The same roll without the bonus, for a set that shows the bonus as a field beside it.
      recoveryBase: recoveryFormula(system.tier),
      pools: Object.entries(CYPHER.stats).map(([key, label]) => {
        const source = context.systemSource.pools[key];
        const pool = system.pools[key];
        return {
          key,
          label,
          source,
          // Play mode shows the numbers as Active Effects leave them; the fields edit the stored ones.
          max: pool.max,
          maxEffected: pool.max !== source.max,
          edge: pool.edge,
          edgeEffected: pool.edge !== source.edge,
          // A value capped by a lowered maximum (INT-34) is shown read-only, so it is never saved.
          value: pool.value,
          clamped: pool.value !== source.value,
          fields: poolFields[key].fields,
          pct: ringPercent(pool.value, pool.max),
          edgeZero: pool.edge === 0,
          // A negative Edge is a weakness (GM's Guide p. 49, INT-32).
          weakness: pool.edge < 0 ? -pool.edge : 0,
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
        short: `CYPHER.Recovery.Short.${key}`,
        hint: CYPHER.recoveryHints[key],
        used: system.recoveries[key]
      })),
      superhero: this.#prepareSuperhero(this.locked)
    });
  }

  /**
   * The Superhero panel (p. 126–130): shown with a rank. In Edit mode, where every value can be set by hand
   * (adapting a type, a shift count the GM changed), it also shows in a Superhero world and for a character
   * that already holds superhero values. Play shows only the categories with shifts.
   * @param {boolean} locked  Play mode.
   * @returns {object|null}
   */
  #prepareSuperhero(locked) {
    const { CYPHER } = CONFIG;
    const { superhero } = this.actor.system;
    const hasValues =
      superhero.rank > 0 || !!superhero.pool || Object.values(superhero.shifts).some(value => value > 0);
    if (!hasValues && (locked || getSetting("genre") !== "superhero")) return null;
    if (locked && !(superhero.rank > 0)) return null;
    const t = (key, data) => (data ? game.i18n.format(key, data) : game.i18n.localize(key));
    const { targets } = superhero;
    const targetText = {
      singleAttack: targets.singleAttack,
      savant: targets.savant.filter(Boolean).join(", "),
      power: targets.power
    };
    const rows = Object.entries(CYPHER.powerShifts)
      .map(([key, { label, hint, special }]) => ({
        key,
        label,
        hint,
        special,
        value: superhero.shifts[key],
        target: targetText[key] ?? "",
        hasTarget: key in targetText
      }))
      .filter(row => !locked || row.value > 0);
    return {
      rank: superhero.rank,
      pool: superhero.pool,
      poolLabel: superhero.pool ? CYPHER.stats[superhero.pool] : "",
      poolOptions: Object.fromEntries(Object.entries(CYPHER.stats).map(([key, label]) => [key, t(label)])),
      rows,
      targets,
      warnings: shiftWarnings(superhero.shifts, superhero.rank).map(({ key, data }) =>
        t(`CYPHER.Superhero.Warning.${key}`, {
          ...data,
          category: data.category ? t(CYPHER.powerShifts[data.category].label) : ""
        })
      )
    };
  }

  /** @override */
  async _onFirstRender(context, options) {
    await super._onFirstRender(context, options);
    // The window element outlives every re-render, so one menu serves all the item rows.
    createRowMenu(this.element, ITEM_ROW, this.#itemMenuEntries());
    bindEffectMenu(this);
  }

  /** @override */
  async _prepareSection(section, context) {
    const { itemTypes } = this.actor;
    switch (section) {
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
            cost: this.#abilityCost(item),
            action: abilityIsUsable(item.system) ? "rollItem" : null,
            formerFocus: formerNames.get(item.getFlag(SYSTEM_ID, "grantedBy")) ?? null
          }));
        await this.#addDescriptions(context, [...context.sentenceItems, ...itemTypes.ability]);
        break;
      }
      case "skills":
        context.skills = itemTypes.skill.sort((a, b) => a.sort - b.sort);
        await this.#addDescriptions(context, itemTypes.skill);
        break;
      case "cyphers": {
        context.cyphers = itemTypes.cypher;
        context.artifacts = itemTypes.artifact;
        // The level, or its formula while the level is still to be rolled, by item id.
        context.artifactLevels = Object.fromEntries(
          itemTypes.artifact.map(item => [item.id, artifactLevelText(item.system)])
        );
        await this.#addDescriptions(context, [...itemTypes.cypher, ...itemTypes.artifact]);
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
        await this.#addDescriptions(context, [
          ...itemTypes.weapon,
          ...itemTypes.armor,
          ...itemTypes.equipment
        ]);
        break;
      case "advancement":
        Object.assign(context, this.#prepareAdvancement(context));
        break;
      case "effects":
        context.effects = effectsContext(this.actor, {
          editable: this.isEditable,
          locked: this.effectsLocked
        });
        break;
      case "notes":
        context.enriched = {
          biography: await this._enrich(this.actor.system.biography),
          notes: await this._enrich(this.actor.system.notes)
        };
        break;
    }
  }

  /**
   * An ability's cost as its row shows it.
   * @param {Item} item
   * @returns {{text: string, stat: string, short: string, pools: string[], payable: boolean}|null}  `short`
   *   names the Pools in three letters; `payable` says whether one of them can pay it now.
   */
  #abilityCost(item) {
    const { CYPHER } = CONFIG;
    const { cost } = item.system;
    const parts = abilityCostParts(cost, Object.keys(CYPHER.stats));
    if (!parts) return null;
    const names = parts.any ? ["CYPHER.Stat.Any"] : parts.pools.map(stat => CYPHER.statsShort[stat]);
    const pools = names.map(name => game.i18n.localize(name)).join("/");
    return {
      ...item.abilityCost(),
      short: `${parts.value}${parts.plus ? "+" : ""} ${pools}`.trim(),
      pools: parts.pools,
      payable: canPay(cost, this.actor.system.pools)
    };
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
   * Dropping a descriptor, species, type or focus adds it with its benefits. When the character
   * already has that part, the player chooses how it joins (GM's Guide p. 42–43): Replace (today's
   * swap), Switch focus (the old focus stays as a former focus) or Additional.
   * @override
   */
  async _onDropItem(event, item) {
    if (!SENTENCE_TYPES.includes(item.type) || item.parent === this.actor)
      return super._onDropItem(event, item);
    if (!this.actor.isOwner) return null;
    const change = await this.#chooseChange(item);
    if (!change) return null;
    // Apply character options off: only the item is added; Apply benefits on the sheet does the rest
    // with the same mode, which the item records.
    if (!automation("characterOptions")) {
      await this.#makeRoom(change);
      return this.actor.addSentenceItem(item, change.mode);
    }
    const choices = await sentenceChoices(this.actor, item, change.mode);
    if (!choices) return null;
    await this.#makeRoom(change);
    return this.actor.applySentenceItem(item, choices, change.mode);
  }

  /**
   * Take away what a Replace swaps out, or mark the focus a Switch leaves behind.
   * @param {{mode: string, targets: Item[]}} change
   */
  async #makeRoom({ mode, targets }) {
    if (mode === "replace") for (const old of targets) await this.actor.removeSentenceItem(old);
    if (mode === "switch")
      for (const old of targets) await old.setFlag(SYSTEM_ID, "focusRole", FOCUS_ROLES.former);
  }

  /**
   * How a dropped sentence item joins the character. A species or type replaces the one held, after a
   * confirmation; a descriptor or focus offers the modes of `changeModes`.
   * @param {Item} item
   * @returns {Promise<{mode: string, targets: Item[]}|null>}  null if cancelled.
   */
  async #chooseChange(item) {
    const kind = item.type;
    if (kind !== "descriptor" && kind !== "focus") {
      const held = this.actor.itemTypes[kind];
      if (!held.length) return { mode: "new", targets: [] };
      return (await this.#confirmReplace(held)) ? { mode: "replace", targets: held } : null;
    }
    const { sentence } = this.actor.system;
    const held = kind === "focus" ? sentence.foci : sentence.descriptors;
    const expected = kind === "descriptor" && sentence.species?.system.secondDescriptor ? 2 : 1;
    const modes = changeModes(kind, held.length, expected);
    if (!modes.length) return { mode: "new", targets: [] };
    const targets = replaceTargets(
      kind,
      this.actor.itemTypes[kind].map(other => ({
        item: other,
        role: other.getFlag(SYSTEM_ID, "focusRole") ?? null
      }))
    ).map(entry => entry.item);
    // Shown in the dialog only while Switch focus or Additional is selected.
    const timing = kind === "focus" && this.actor.pendingAbilities.focus < 1;
    const result = await DialogV2.input({
      window: { title: "CYPHER.Sheet.ChangeSentence", icon: "fa-solid fa-right-left" },
      classes: ["cypher", "themed", "theme-dark", "sentence-change"],
      position: { width: 480 },
      content: this.#changeContent(item, modes, targets, timing),
      // The timing warning only concerns Switch focus and Additional, not Replace.
      render: (_event, dialog) => {
        const warning = dialog.element.querySelector(".change-timing");
        if (!warning) return;
        const show = () => {
          const mode = dialog.element.querySelector("input[name=mode]:checked")?.value;
          warning.style.display = needsTimingWarning(mode, 0) ? "" : "none";
        };
        dialog.element.querySelector(".change-modes").addEventListener("change", show);
        show();
      },
      ok: { label: "CYPHER.Choice.Apply", icon: "fa-solid fa-check" }
    });
    if (!result) return null;
    const mode = modes.includes(result.mode) ? result.mode : "replace";
    if (mode === "additional") return { mode, targets: [] };
    const target = targets.find(other => other.id === result.target) ?? targets[0];
    return { mode, targets: target ? [target] : [] };
  }

  /**
   * The mode dialog: one radio per mode (Replace checked), the target when several are held, what
   * Replace takes away, and the timing warning.
   * @param {Item} item
   * @param {string[]} modes
   * @param {Item[]} targets
   * @param {boolean} timing
   * @returns {string}
   */
  #changeContent(item, modes, targets, timing) {
    const t = (key, data) => (data ? game.i18n.format(key, data) : game.i18n.localize(key));
    const esc = foundry.utils.escapeHTML;
    const type = t(`TYPES.Item.${item.type}`);
    const radios = modes
      .map(mode => {
        const hint = mode === "additional" && item.type === "focus" ? "focusHint" : "hint";
        return `<label class="change-mode">
          <input type="radio" name="mode" value="${mode}"${mode === "replace" ? " checked" : ""} />
          <span><strong>${t(`CYPHER.Sheet.ChangeMode.${mode}.label`)}</strong>
          <span class="hint">${t(`CYPHER.Sheet.ChangeMode.${mode}.${hint}`)}</span></span>
        </label>`;
      })
      .join("");
    const select =
      targets.length > 1
        ? `<div class="form-group"><label>${t("CYPHER.Sheet.ChangeTarget")}</label><div class="form-fields">
            <select name="target">${targets.map(other => `<option value="${other.id}">${esc(other.name)}</option>`).join("")}</select>
          </div></div>`
        : "";
    const removed = targets
      .map(other => {
        const granted = grantedItems(this.actor, other).map(entry => `<li>${esc(entry.name)}</li>`);
        return `<li>${esc(other.name)}${granted.length ? `<ul>${granted.join("")}</ul>` : ""}</li>`;
      })
      .join("");
    const warning = timing
      ? `<p class="notification warning change-timing">${t("CYPHER.Warning.changeTiming")}</p>`
      : "";
    return `<p>${t("CYPHER.Sheet.ChangeSentenceHint", { name: esc(item.name), type })}</p>
      <fieldset class="change-modes">${radios}</fieldset>
      ${select}
      <p class="hint">${t("CYPHER.Sheet.ReplaceSentenceHint")}</p><ul>${removed}</ul>
      ${warning}`;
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
    if (this.locked) this.#capPools(form, submitData);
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
   * @this {BaseCharacterSheet}
   * @param {PointerEvent} event
   * @param {HTMLElement} target
   */
  static async #onRollStat(event, target) {
    await this.actor.rollTask({ stat: target.dataset.stat, dialog: !skipRollDialog(event) });
  }

  /**
   * @this {BaseCharacterSheet}
   * @param {PointerEvent} event
   * @param {HTMLElement} target
   */
  static async #onRollDefense(event, target) {
    const { defense, stat } = target.dataset;
    await this.actor.rollDefense(defense, { stat, task: { dialog: !skipRollDialog(event) } });
  }

  /**
   * Clicking an empty box takes wounds up to it; clicking a filled box heals it and those after it.
   * @this {BaseCharacterSheet}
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
   * @this {BaseCharacterSheet}
   * @param {PointerEvent} _event
   * @param {HTMLElement} target
   */
  static async #onRally(_event, target) {
    await this.actor.rally(target.dataset.severity);
  }

  /**
   * @this {BaseCharacterSheet}
   * @param {PointerEvent} _event
   * @param {HTMLElement} target
   */
  static async #onTreat(_event, target) {
    await this.actor.treat(target.dataset.severity);
  }

  /**
   * Take a recovery, asking first when the player has a choice to make.
   * @this {BaseCharacterSheet}
   * @param {PointerEvent} _event
   * @param {HTMLElement} target
   */
  static async #onUseRecovery(_event, target) {
    const { key } = target.dataset;
    const options = await this.#recoveryOptions(key);
    if (options) await this.actor.useRecovery(key, options);
  }

  /**
   * @this {BaseCharacterSheet}
   */
  static async #onResetRecoveries() {
    await this.actor.resetRecoveries();
  }

  /**
   * Spend a recovery with no benefit, against an ongoing effect (p. 307).
   * @this {BaseCharacterSheet}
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
      window: { title: "CYPHER.Sheet.NonRestRecovery", icon: "fa-solid fa-shield-heart" },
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
      ok: { label: "CYPHER.Sheet.NonRestSpend", icon: "fa-solid fa-shield-heart" }
    });
    if (result) await this.actor.useNonRestRecovery(result.recovery, { stat: result.stat || undefined });
  }

  /**
   * Spend XP from the sheet: a player intrusion (proposed to the GM), a reroll or lucky shot made
   * without a card, or any other amount. In Play mode this is how XP goes down by hand. The table
   * says what it is for by voice, so nothing is typed.
   * @this {BaseCharacterSheet}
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
   * @this {BaseCharacterSheet}
   * @param {PointerEvent} _event
   * @param {HTMLElement} target
   */
  static async #onUseCypher(_event, target) {
    await this._getItem(target)?.confirmUse();
  }

  /**
   * Apply the benefits of a sentence item (species, descriptor, type or focus) after the player picks
   * its choices.
   * @this {BaseCharacterSheet}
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
   * @this {BaseCharacterSheet}
   * @param {PointerEvent} _event
   * @param {HTMLElement} target
   */
  static async #onUseArtifact(_event, target) {
    await this._getItem(target)?.use();
  }

  /**
   * Add the open descriptions of some items to `context.descriptions`: one part may show several lists.
   * @param {object} context
   * @param {Item[]} items
   */
  async #addDescriptions(context, items) {
    context.descriptions = { ...context.descriptions, ...(await this.#prepareDescriptions(items)) };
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
        return [item.id, { html, note: this.#freeUseNote(item) }];
      })
    );
    return Object.fromEntries(entries);
  }

  /**
   * The line an open description starts with when the character cannot freely use the weapon or armor.
   * @param {Item} item
   * @returns {string|null}   An i18n key.
   */
  #freeUseNote(item) {
    const { proficiencies } = this.actor.system;
    if (item.type === "weapon") {
      const typeFamilies = this.actor.itemTypes.type[0]?.system.weaponFamilies ?? [];
      const free = freelyUsesWeapon(item.system, { weapons: proficiencies.weapons, typeFamilies });
      return free ? null : "CYPHER.Rule.NotFreelyUsed";
    }
    if (item.type === "armor" && !freelyUsesArmor(item.system.weight, proficiencies.armor)) {
      return "CYPHER.Rule.ArmorNotFreelyUsed";
    }
    return null;
  }

  /**
   * Open or close an item's description in its row. A render replaces the row's button, so focus
   * goes back to the new one.
   * @this {BaseCharacterSheet}
   * @param {PointerEvent} _event
   * @param {HTMLElement} target
   */
  static async #onToggleDescription(_event, target) {
    await this.#toggleDescription(target);
  }

  /**
   * @param {HTMLElement} target  The item's row or an element inside it.
   */
  async #toggleDescription(target) {
    const { id } = this._getItem(target) ?? {};
    if (!id) return;
    if (!this.#openDescriptions.delete(id)) this.#openDescriptions.add(id);
    await this.render({ parts: [target.closest("[data-application-part]").dataset.applicationPart] });
    this.element.querySelector(`[data-item-id="${id}"] [data-action="toggleDescription"]`)?.focus();
  }

  /**
   * Open the row's context menu from its button, for the keyboard and touch screens.
   * @this {BaseCharacterSheet}
   * @param {PointerEvent} event
   * @param {HTMLElement} target
   */
  static #onItemMenu(event, target) {
    event.stopPropagation();
    const { right, bottom } = target.getBoundingClientRect();
    target
      .closest(ITEM_ROW)
      ?.dispatchEvent(
        new PointerEvent("contextmenu", { bubbles: true, cancelable: true, clientX: right, clientY: bottom })
      );
  }

  /**
   * The actions of an item row, on a right click: they replace the row's edit and delete buttons.
   * @returns {ContextMenuEntry[]}
   */
  #itemMenuEntries() {
    const isOpen = row => this.#openDescriptions.has(row.dataset.itemId);
    const canExpand = row => !!row.querySelector('[data-action="toggleDescription"]');
    return [
      {
        label: "CYPHER.Sheet.ItemExpand",
        icon: '<i class="fa-solid fa-up-right-and-down-left-from-center"></i>',
        visible: row => canExpand(row) && !isOpen(row),
        onClick: (_event, row) => this.#toggleDescription(row)
      },
      {
        label: "CYPHER.Sheet.ItemCollapse",
        icon: '<i class="fa-solid fa-down-left-and-up-right-to-center"></i>',
        visible: row => canExpand(row) && isOpen(row),
        onClick: (_event, row) => this.#toggleDescription(row)
      },
      {
        label: "CYPHER.Sheet.ItemOpen",
        icon: '<i class="fa-solid fa-pen-to-square"></i>',
        onClick: (_event, row) => this._getItem(row)?.sheet.render({ force: true })
      },
      {
        // A weapon artifact's row button attacks; its special uses (and their depletion) are here.
        label: "CYPHER.Sheet.UseArtifact",
        icon: '<i class="fa-solid fa-bolt"></i>',
        visible: row => {
          const item = this._getItem(row);
          // Abilities have `system.attack` too.
          const weapon = item?.type === "artifact" && !!item.system.attack;
          return this.isEditable && weapon && !item.system.depleted;
        },
        onClick: (_event, row) => this._getItem(row)?.use()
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
   * @this {BaseCharacterSheet}
   */
  static #onOpenCreator() {
    CharacterCreator.open(this.actor);
  }

  /**
   * Mark a weapon or armor weight as freely used or not.
   * @this {BaseCharacterSheet}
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
   * @this {BaseCharacterSheet}
   * @param {PointerEvent} _event
   * @param {HTMLElement} target
   */
  static async #onBuyAdvancement(_event, target) {
    await buyAdvancementFlow(this.actor, target.dataset.key);
  }

  /**
   * @this {BaseCharacterSheet}
   */
  static async #onAdvanceTier() {
    await this.actor.advanceTier();
  }

  /**
   * @this {BaseCharacterSheet}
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
    const picked = await chooseAbility(this.actor, kind);
    if (picked) await this.actor.pickFreeAbility(kind, picked.uuid, picked.focusId, picked.unlinked);
  }

  /**
   * @this {BaseCharacterSheet}
   */
  static async #onNewArc() {
    const arc = await newArcDialog();
    if (arc) await this.actor.startArc(arc);
  }

  /**
   * @this {BaseCharacterSheet}
   * @param {PointerEvent} _event
   * @param {HTMLElement} target
   */
  static async #onArcEvent(_event, target) {
    const id = target.closest("[data-arc-id]").dataset.arcId;
    const event = target.dataset.event;
    // Abandoning can't be undone on the sheet, so a misclick must not do it.
    if (event === "abandon") {
      const arc = this.actor.system.arcs.find(a => a.id === id);
      const confirmed = await DialogV2.confirm({
        window: { title: "CYPHER.Sheet.ArcAbandon", icon: "fa-solid fa-xmark" },
        classes: ["cypher", "themed", "theme-dark"],
        content: `<p>${game.i18n.format("CYPHER.Sheet.ArcAbandonHint", { arc: foundry.utils.escapeHTML(arc?.name ?? "") })}</p>`
      });
      if (!confirmed) return;
    }
    await this.actor.arcEvent(id, event);
  }

  /**
   * Edit mode: delete an arc, e.g. one opened by mistake. XP is not refunded; it is fixed by hand.
   * @this {BaseCharacterSheet}
   * @param {PointerEvent} _event
   * @param {HTMLElement} target
   */
  static async #onRemoveArc(_event, target) {
    const id = target.closest("[data-arc-id]").dataset.arcId;
    const arcs = this.actor.system.toObject().arcs;
    const arc = arcs.find(a => a.id === id);
    if (!arc) return;
    const confirmed = await DialogV2.confirm({
      window: { title: "CYPHER.Sheet.RemoveArc", icon: "fa-solid fa-trash" },
      classes: ["cypher", "themed", "theme-dark"],
      content: `<p>${game.i18n.format("CYPHER.Sheet.RemoveArcHint", { arc: foundry.utils.escapeHTML(arc.name) })}</p>`
    });
    if (confirmed) await this.actor.update({ "system.arcs": arcs.filter(a => a.id !== id) });
  }

  /**
   * Edit mode sends arcs as `system.arcs.<index>.<field>`: merge them into the stored list, so the
   * fields the form doesn't show (id, free) are kept.
   * @override
   */
  _processFormData(event, form, formData) {
    const data = super._processFormData(event, form, formData);
    const edited = data.system?.arcs;
    if (edited && !Array.isArray(edited)) {
      data.system.arcs = this.actor.system.toObject().arcs.map((arc, i) => ({ ...arc, ...edited[i] }));
    }
    return data;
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
