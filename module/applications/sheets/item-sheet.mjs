import { abilityCostParts, itemFamily } from "../../helpers/display.mjs";
import { ModeSwitchMixin } from "../../helpers/mode-toggle.mjs";
import { FLOWCHART_TEMPLATE } from "../flowchart.mjs";
import BaseItemSheet from "./base/item-sheet.mjs";
import { CLASSES, LOOK, TEMPLATES } from "./classic.mjs";

const { BooleanField, SetField } = foundry.data.fields;

const FOLDER = `${TEMPLATES}/item`;
const FIELD = `${FOLDER}/field.hbs`;
const PATHS = "system.".length;

/**
 * Details the header shows, by Item type. The character sheet alone says whether an item is equipped.
 */
const IN_HEADER = {
  ability: ["cost.value", "tier"],
  cypher: ["powerLevel"],
  artifact: ["level", "depletion"],
  weapon: ["damage", "range", "equipped"],
  armor: ["price", "equipped"],
  equipment: ["equipped"],
  skill: ["level", "stat"],
  creatureAbility: ["defense.wound", "defense.stat"]
};

/** Details the line under the name says in Play mode. */
const IN_KIND = {
  ability: ["attack.enabled"],
  equipment: ["shield"],
  creatureAbility: ["kind", "defense.roll"]
};

/** What a sentence item grants as cells in Edit mode, after its extra wounds; those its type lacks are left out. */
const GRANT_CELLS = ["weaponChoices", "rank", "secondDescriptor", "weapons", "weaponFamilies", "armor"];

/** Play mode text of a depletion: the roll, without what follows in parentheses. */
const depletionRoll = text => text.match(/^([^(]+?)\s*\(/)?.[1] ?? text;

/**
 * Classic item sheet: a card with the picture in the middle and the item's main values on its sides, each
 * in a shape of its own. Under it, the other details side by side, then what the item grants, its text
 * and its effects.
 */
export default class CypherItemSheet extends ModeSwitchMixin(BaseItemSheet) {
  /** @override */
  static DEFAULT_OPTIONS = {
    classes: [...CLASSES, LOOK, "item"],
    position: { width: 520, height: 560 },
    window: { resizable: true, contentClasses: ["standard-form"] }
  };

  /** @override */
  static PARTS = {
    header: { template: `${FOLDER}/header.hbs`, templates: [`${FOLDER}/value.hbs`, FIELD] },
    details: { template: `${FOLDER}/details.hbs`, templates: [FIELD] },
    grants: {
      template: `${FOLDER}/grants.hbs`,
      templates: [`${FOLDER}/grant-list.hbs`, `${FOLDER}/flowchart-toggle.hbs`, FLOWCHART_TEMPLATE]
    },
    description: { template: `${FOLDER}/description.hbs` },
    effects: {
      template: `${FOLDER}/effects.hbs`,
      templates: [`${TEMPLATES}/actor/character/effect-add.hbs`]
    }
  };

  /**
   * An item as its sheet reads in Play mode, to show it outside a sheet. No toggle: it can't be
   * edited from there.
   * @param {CypherItem} item
   * @param {object} [options]
   * @param {"flowchart"|"list"} [options.abilityView]  How a focus with a flowchart shows its abilities.
   * @returns {Promise<{classes: string, html: string}>}
   */
  static async playView(item, { abilityView = "flowchart" } = {}) {
    const { loadTemplates, renderTemplate } = foundry.applications.handlebars;
    const sheet = new this({ document: item });
    sheet._mode = "play";
    sheet._abilityView = abilityView;
    const parts = Object.values(sheet._configureRenderParts({}));
    await loadTemplates(parts.flatMap(part => [part.template, ...part.templates]));
    const context = {
      ...(await sheet._prepareContext({})),
      editable: false,
      // The effects list is the sheet's: its menu does nothing outside one.
      effectsHidden: true
    };
    for (const value of [...(context.sides ?? []), ...context.under]) value.roll = false;
    const html = await Promise.all(parts.map(part => renderTemplate(part.template, context)));
    return { classes: `${LOOK} type-${item.type}`, html: html.join("") };
  }

  /** @inheritDoc */
  _initializeApplicationOptions(options) {
    options = super._initializeApplicationOptions(options);
    const { type } = options.document;
    options.classes.push(`type-${type}`);
    // What a sentence item grants needs the room.
    if (itemFamily(type) === "sentence") options.position.height = 720;
    return options;
  }

  /** @override */
  _configureRenderParts(options) {
    const parts = super._configureRenderParts(options);
    if (!this.hasGrants) delete parts.grants;
    return parts;
  }

  /* -------------------------------------------- */
  /*  Context                                     */
  /* -------------------------------------------- */

  /** @override */
  async _prepareContext(options) {
    const context = await super._prepareContext(options);
    const { locked } = context;
    const details = new Map(context.details.map(detail => [detail.field.fieldPath.slice(PATHS), detail]));
    const values = this.#values(context, details).filter(value => value.text || value.track || value.detail);
    const paired = values.length === 2;
    Object.assign(context, {
      sides: paired ? values : null,
      under: paired ? [] : values,
      kindLine: this.#kindLine(context),
      cells: locked ? this.#playCells(context) : this.#editCells(context, details),
      checks: locked ? [] : this.#checks(details),
      textHidden: locked && !this.item.system.description,
      effectRows: context.effects.sections
        .flatMap(({ rows }) => rows)
        .map(row => this.#effectRow(row, locked))
    });
    context.cardEmpty = !context.cells.length && !context.checks.length && !context.warning;
    if (context.grants) this.#groupGrants(context.grants, locked);
    return context;
  }

  /**
   * The values of the header. One shows its `text`, or the field of its `detail`; with neither it is left out.
   * @param {object} context
   * @param {Map<string, object>} details  Every detail, by path.
   * @returns {object[]}
   */
  #values(context, details) {
    const { locked, systemFields } = context;
    const { system, type } = this.item;
    const label = field => game.i18n.localize(field.label);
    /** A detail as its text in Play mode, as its field in Edit mode. */
    const value = (shape, path, more = {}) => {
      const detail = details.get(path);
      if (!detail) return {};
      const text = detail.text || detail.placeholder || "";
      return { shape, label: label(detail.field), ...(locked ? { text } : { detail }), ...more };
    };
    /** A value never typed here. */
    const fixed = (shape, name, text) => ({
      shape,
      label: game.i18n.localize(name),
      text: String(text ?? "")
    });

    switch (type) {
      case "ability":
        return [this.#cost(value("cost", "cost.value"), locked), value("tier", "tier")];
      case "cypher": {
        const power = value("power", "powerLevel");
        // The shape has no room for a select: in Edit mode it stands under it.
        power.text = context.powerIconText;
        if (locked) power.label = context.powerTooltip;
        return [fixed("level", "CYPHER.Item.Cypher.FIELDS.level.label", system.level), power];
      }
      case "artifact": {
        const level = value("level", "level", { roll: context.canRollLevel });
        const depletion = value("depletion", "depletion");
        if (locked) {
          // A level still to be rolled shows its formula.
          level.text ||= system.levelFormula;
          level.long = level.text.length > 2;
          depletion.text = depletionRoll(depletion.text);
        }
        return [level, depletion];
      }
      case "weapon":
        return [value("damage", "damage"), value("range", "range")];
      case "armor":
        return [fixed("steps", "CYPHER.Item.Armor.StepsLabel", context.armorSteps), value("price", "price")];
      case "equipment":
        return system.shield ? [{ shape: "track", track: this.#track() }, value("price", "price")] : [];
      case "skill": {
        const levels = Object.keys(CONFIG.CYPHER.skillLevels);
        const ladder = levels.map((_, index) => index <= levels.indexOf(system.level));
        return [value("skill", "level", { ladder }), this.#stat(value("stat", "stat"), system.stat)];
      }
      case "creatureAbility": {
        const { wound, stat, poolDamage } = system.defense;
        if (!system.defense.roll) return [];
        const values = [value("wound", "defense.wound", { wound, pip: !!wound })];
        if (locked && poolDamage.amount) {
          const pool = CONFIG.CYPHER.stats[poolDamage.stat];
          values.push({
            shape: "cost",
            stat: poolDamage.stat,
            label: pool
              ? game.i18n.localize(pool)
              : game.i18n.localize("CYPHER.Item.CreatureAbility.FIELDS.defense.poolDamage.label"),
            text: String(poolDamage.amount)
          });
        }
        return [...values, this.#stat(value("stat", "defense.stat"), stat)];
      }
      default:
        return (context.grants?.pools ?? [])
          .filter(pool => !locked || pool.value)
          .map(({ key, label: name, value: points }) => ({
            ...this.#stat({ shape: "pool" }, key),
            label: game.i18n.localize(name),
            ...(locked
              ? { text: `+${points}` }
              : { detail: { field: systemFields.pools.fields[key], value: points, type: "number" } })
          }));
    }
  }

  /**
   * An ability's cost, in its Pool's colour when only one pays it.
   * @param {object} value
   * @param {boolean} locked
   * @returns {object}
   */
  #cost(value, locked) {
    const { stats } = CONFIG.CYPHER;
    const parts = abilityCostParts(this.item.system.cost, Object.keys(stats));
    const stat = parts?.pools.length === 1 ? parts.pools[0] : "";
    if (!locked) return { ...value, stat };
    if (!parts) return { ...value, text: "–" };
    const names = parts.any ? ["CYPHER.Stat.Any"] : parts.pools.map(pool => stats[pool]);
    return {
      ...value,
      stat,
      text: `${parts.value}${parts.plus ? "+" : ""}`,
      label: names.map(name => game.i18n.localize(name)).join(" / ")
    };
  }

  /** A value named after a stat, with the stat's icon and colour. */
  #stat(value, stat) {
    return { ...value, stat, icon: !!stat };
  }

  /** A shield's wound boxes, one row per severity. */
  #track() {
    return Object.entries(this.item.system.wounds).map(([wound, { value, max }]) => ({
      wound,
      label: CONFIG.CYPHER.wounds[wound].label,
      value,
      max,
      boxes: Array.from({ length: max }, (_, index) => index < value)
    }));
  }

  /**
   * What the item is, under its name: "Ability · Action · Attack", "Manifest cypher · Nonstandard".
   * @param {object} context
   * @returns {string}
   */
  #kindLine({ kindText, typeLabel }) {
    const { system, type } = this.item;
    const { abilityActivations, creatureAbilityKinds } = CONFIG.CYPHER;
    const more = {
      ability: [
        abilityActivations[system.activation],
        system.attack?.enabled && "CYPHER.Item.Ability.FIELDS.attack.label"
      ],
      cypher: [system.nonstandard && "CYPHER.Item.Cypher.FIELDS.nonstandard.label"]
    }[type];
    const kind =
      kindText ||
      (type === "creatureAbility" && game.i18n.localize(creatureAbilityKinds[system.kind])) ||
      (system.shield && game.i18n.localize("CYPHER.Item.Equipment.FIELDS.shield.label")) ||
      typeLabel;
    return [kind, ...(more ?? []).filter(Boolean).map(key => game.i18n.localize(key))].join(" · ");
  }

  /**
   * The cells of Play mode: only what has a value.
   * @param {object} context
   * @returns {Array<{label: string, text: string}>}
   */
  #playCells({ facts, genreFacts, grants, quantityField, weaponBlocks }) {
    const { system, type } = this.item;
    const localize = key => game.i18n.localize(key);
    const shown = [...this.#inHeader, ...(IN_KIND[type] ?? [])];
    const cells = facts.filter(({ path }) => !shown.includes(path));
    if (type === "ability" && system.origin)
      cells.unshift({
        label: localize("CYPHER.Item.Ability.FIELDS.origin.label"),
        text: localize(CONFIG.CYPHER.abilityOrigins[system.origin])
      });
    if (type === "artifact") {
      cells.unshift(
        ...(weaponBlocks ?? []).map(({ label, blockText }) => ({ label: localize(label), text: blockText }))
      );
      const form = system.form.trim();
      if (form) cells.unshift({ label: localize("CYPHER.Item.Artifact.FIELDS.form.label"), text: form });
      // The header has room for the roll alone.
      const depletion = system.depletion.trim();
      if (depletionRoll(depletion) !== depletion)
        cells.push({ label: localize("CYPHER.Item.Artifact.FIELDS.depletion.label"), text: depletion });
    }
    for (const { label, text, chips } of grants?.benefits ?? []) {
      // The Pools are in the header; what is left is the points of choice.
      const words =
        text ??
        chips
          .filter(chip => !chip.stat)
          .map(chip => chip.text)
          .join(", ");
      if (words) cells.push({ label, text: words });
    }
    if (quantityField) cells.push({ label: localize(quantityField.label), text: String(system.quantity) });
    return [...cells, ...genreFacts];
  }

  /**
   * The cells of Edit mode: every field the header doesn't have, but the switches.
   * @param {object} context
   * @param {Map<string, object>} details
   * @returns {object[]}
   */
  #editCells({ grants, quantityField, systemFields, woundBlocks }, details) {
    const { type } = this.item;
    const source = this.item._source.system;
    const localize = key => game.i18n.localize(key);
    const cell = detail => ({
      label: localize(detail.field.label),
      hint: detail.field.hint,
      detail,
      wide:
        detail.field instanceof SetField ||
        !!detail.multi ||
        [systemFields.form, systemFields.price].includes(detail.field)
    });
    const own = (field, value) =>
      cell({
        field,
        value,
        ...(field instanceof SetField ? {} : { type: field.choices ? undefined : "number" })
      });
    const cells = this.#rest(details, false).map(cell);
    if (grants) {
      cells.push(own(systemFields.edge, source.edge));
      for (const { key, label, value } of grants.wounds) {
        const field = systemFields.wounds.fields[key];
        cells.push({
          ...own(field, value),
          label: `${localize(systemFields.wounds.label)}: ${localize(label)}`
        });
      }
      for (const key of GRANT_CELLS) {
        const field = systemFields[key];
        if (field && !(field instanceof BooleanField)) cells.push(own(field, source[key]));
      }
    }
    if (type === "equipment") {
      for (const { label, value, max } of woundBlocks)
        cells.push({ label: localize(label), pair: [value, max] });
    }
    if (quantityField) cells.push(own(quantityField, source.quantity));
    cells.push(own(systemFields.genres, source.genres));
    return cells;
  }

  /**
   * The switches of Edit mode.
   * @param {Map<string, object>} details
   * @returns {object[]}
   */
  #checks(details) {
    const { secondDescriptor } = this.item.system.schema.fields;
    const all = this.#rest(details, true);
    if (secondDescriptor)
      all.push({ field: secondDescriptor, value: this.item._source.system.secondDescriptor });
    return all.map(detail => ({
      label: game.i18n.localize(detail.field.label),
      hint: detail.field.hint,
      detail
    }));
  }

  /** The paths of the details the header shows. */
  get #inHeader() {
    const { system, type } = this.item;
    const paths = IN_HEADER[type] ?? [];
    return type === "equipment" && system.shield ? [...paths, "price"] : paths;
  }

  /** The details the header doesn't have: the switches, or all the others. */
  #rest(details, switches) {
    const inHeader = this.#inHeader;
    return [...details]
      .filter(([path, { field }]) => !inHeader.includes(path) && field instanceof BooleanField === switches)
      .map(([, detail]) => detail);
  }

  /**
   * Granted Items with their picture, and in Play mode the abilities under their tier.
   * @param {object} grants  Changed in place.
   * @param {boolean} locked
   */
  #groupGrants(grants, locked) {
    for (const list of Object.keys(this.constructor.GRANT_LISTS[this.item.type])) {
      const grant = grants[list];
      const byTier = list === "abilities";
      const entries = grant.entries.map(entry => ({
        ...entry,
        img: entry.uuid ? fromUuidSync(entry.uuid, { strict: false })?.img : null,
        count: !byTier && entry.number > 1
      }));
      if (!entries.length) grant.groups = [];
      else if (!locked || !byTier) grant.groups = [{ entries }];
      else {
        const tiers = [...new Set(entries.map(entry => entry.number))].sort((a, b) => a - b);
        grant.groups = tiers.map(tier => ({
          label: game.i18n.format("CYPHER.Choice.Tier", { tier }),
          entries: entries.filter(entry => entry.number === tier)
        }));
      }
    }
    // The benefits are in the cells.
    grants.hidden =
      locked &&
      !grants.bundleFacts.length &&
      !Object.keys(this.constructor.GRANT_LISTS[this.item.type]).some(list => grants[list].entries.length);
  }

  /**
   * An effect's row. Play mode has no switch, so it says when the effect is given on use or turned off.
   * @param {object} row  From `effectsContext`.
   * @param {boolean} locked
   * @returns {object}
   */
  #effectRow(row, locked) {
    if (!locked) return row;
    const onUse = !this.item.effects.get(row.id)?.transfer && "CYPHER.Effect.AppliesUse";
    const off = row.canToggle && row.disabled && "CYPHER.Effect.Reason.off";
    const words = [onUse, off].filter(Boolean).map(key => game.i18n.localize(key));
    return { ...row, detail: [...words, row.detail].filter(Boolean).join(" · ") };
  }
}
