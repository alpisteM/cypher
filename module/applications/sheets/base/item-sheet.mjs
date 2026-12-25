import { EFFECT_ACTIONS, bindEffectMenu, effectsContext } from "../../../helpers/effects.mjs";
import {
  ANY_POOL,
  equipmentLayout,
  factText,
  isAnyPool,
  itemFamily,
  newGrantChoice,
  poolChoiceChips,
  powerIcon,
  readGrantChoice,
  readPoolChoices,
  resolveCostPools
} from "../../../helpers/display.mjs";
import {
  artifactLevelText,
  levelFormulaRollable,
  parseDepletion,
  rolledLevel
} from "../../../rules/artifact.mjs";
import { canFollow } from "../../../rules/creature-ability.mjs";
import { hasFlowchart } from "../../../rules/focus-flowchart.mjs";
import { flowchartContext, watchFlowcharts } from "../../flowchart.mjs";
import BaseSheetMixin from "./sheet-mixin.mjs";

const { ItemSheetV2 } = foundry.applications.sheets;

/**
 * A flowchart column typed on the sheet: a whole number from 0 to 4, or null (empty: the default slot).
 * @param {unknown} value
 * @returns {number|null}
 */
function readColumn(value) {
  if (value === "" || value === null || value === undefined) return null;
  const column = Math.trunc(Number(value));
  return Number.isFinite(column) ? Math.min(Math.max(column, 0), 4) : null;
}

/**
 * A bundle choice as text, e.g. "Choose: Weapon (Light, Medium)".
 * @param {{type: string, weights: Set<string>, families: Set<string>}} choose
 * @returns {string}
 */
export function choiceLabel(choose) {
  return game.i18n.format("CYPHER.Item.Sentence.Choice", { item: choiceName(choose) });
}

/**
 * What a choice may be: the type and its filters, e.g. "Weapon (Light)".
 * @param {object} choose
 * @returns {string}
 */
export function choiceName(choose) {
  const { CYPHER } = CONFIG;
  const filters = [
    ...[...(choose.weights ?? [])].map(key => game.i18n.localize(CYPHER.weaponWeights[key]?.label ?? key)),
    ...[...(choose.families ?? [])].map(key => game.i18n.localize(CYPHER.weaponFamilies[key] ?? key))
  ];
  const type = game.i18n.localize(CONFIG.Item.typeLabels[choose.type] ?? choose.type);
  return filters.length ? `${type} (${filters.join(", ")})` : type;
}

/**
 * One sheet for every Item type: a name and description, plus the fields of the type.
 */
export default class BaseItemSheet extends BaseSheetMixin(ItemSheetV2) {
  /** @override */
  static DEFAULT_OPTIONS = {
    form: { submitOnChange: true },
    actions: {
      ...EFFECT_ACTIONS,
      addGrantChoice: BaseItemSheet.#onAddGrantChoice,
      addPoolChoice: BaseItemSheet.#onAddPoolChoice,
      openGrant: BaseItemSheet.#onOpenGrant,
      removeGrant: BaseItemSheet.#onRemoveGrant,
      removePoolChoice: BaseItemSheet.#onRemovePoolChoice,
      rollArtifactLevel: BaseItemSheet.#onRollArtifactLevel,
      toggleFlowchart: BaseItemSheet.#onToggleFlowchart
    }
  };

  /**
   * How a focus with a flowchart shows its abilities in Play mode.
   * @type {"flowchart"|"list"}
   * @protected
   */
  _abilityView = "flowchart";

  /** Redraws the flowchart's lines when it changes size. */
  #flowchartObserver = null;

  /** Data fields edited in the details part, by Item type. Types not listed have no details. */
  static DETAILS = {
    ability: [
      "cost.value",
      "cost.pools",
      "cost.plus",
      "activation",
      "tier",
      "origin",
      "genreList",
      "attack.enabled",
      "attack.damage",
      "attack.area",
      "attack.ignoreArmor"
    ],
    skill: ["level", "stat", "defense", "assets"],
    cypher: ["kind", "powerLevel", "powerBoost", "nonstandard"],
    artifact: [
      "level",
      "levelFormula",
      "form",
      "depletion",
      "depleted",
      "price",
      "weapon.enabled",
      "weapon.weight",
      "weapon.damage",
      "weapon.range",
      "weapon.families"
    ],
    equipment: ["shield", "equipped", "price"],
    weapon: ["weight", "families", "damage", "range", "equipped", "inabilityCancelled", "price"],
    armor: ["weight", "equipped", "price"],
    creatureAbility: [
      "kind",
      "defense.roll",
      "defense.stat",
      "defense.level",
      "defense.wound",
      "defense.count",
      "defense.onDodge",
      "defense.poolDamage.amount",
      "defense.poolDamage.stat",
      "defense.ignoreArmor",
      "defense.area",
      "then",
      "thenOn"
    ]
  };

  /** Values that say nothing in Play mode (the default), by path: left out of the facts. */
  static QUIET_FACTS = {
    assets: "0",
    "defense.level": "0",
    "defense.count": "1",
    "defense.poolDamage.amount": "0"
  };

  /** Details the header (or the description's closing line) already shows in Play mode. */
  static SHOWN_ELSEWHERE = {
    ability: ["cost.value", "cost.pools", "cost.plus", "activation", "tier", "origin"],
    cypher: ["kind", "powerLevel", "powerBoost", "nonstandard"],
    // A weapon artifact's damage, weight and range read as a weapon's blocks; the switch says nothing more.
    artifact: [
      "level",
      "levelFormula",
      "form",
      "weapon.enabled",
      "weapon.damage",
      "weapon.weight",
      "weapon.range"
    ]
  };

  /**
   * Opens in Play, except a world item with nothing written yet or a render asking for `editing`.
   * @override
   */
  _initialMode() {
    return this.item.parent || this.item.system.description ? "play" : "edit";
  }

  /** Whether this Item type has fields for a details part. */
  get hasDetails() {
    return this.item.type in this.constructor.DETAILS;
  }

  /** Whether this Item type grants benefits, for a grants part. */
  get hasGrants() {
    return this.item.type in this.constructor.GRANT_LISTS;
  }

  /** @override */
  async _onFirstRender(context, options) {
    await super._onFirstRender(context, options);
    bindEffectMenu(this);
  }

  /**
   * Lists of other Items a sentence item grants, by Item type, with the number edited on each entry.
   * Items are added by dropping them on the list.
   */
  static GRANT_LISTS = {
    descriptor: { abilities: "tier" },
    species: { abilities: "tier" },
    type: { abilities: "tier", bundleWeapons: "quantity", bundle: "quantity" },
    focus: { abilities: "tier", equipment: "quantity" }
  };

  /** Labels of each grant list and of its number. */
  static GRANT_LABELS = {
    abilities: {
      label: "CYPHER.Item.Sentence.FIELDS.abilities.label",
      number: "CYPHER.Item.Ability.FIELDS.tier.label"
    },
    bundleWeapons: {
      label: "CYPHER.Item.Type.FIELDS.bundleWeapons.label",
      number: "CYPHER.Item.Physical.FIELDS.quantity.label"
    },
    bundle: {
      label: "CYPHER.Item.Type.FIELDS.bundle.label",
      number: "CYPHER.Item.Physical.FIELDS.quantity.label"
    },
    equipment: {
      label: "CYPHER.Item.Focus.FIELDS.equipment.label",
      number: "CYPHER.Item.Physical.FIELDS.quantity.label"
    }
  };

  /** @override */
  async _prepareContext(options) {
    const context = await super._prepareContext(options);
    const { item } = this;
    const { locked } = this;
    // A weapon artifact's weapon fields show only while its weapon block is on.
    const weaponOff = item.type === "artifact" && !item._source.system.weapon?.enabled;
    const details = (this.constructor.DETAILS[item.type] ?? []).filter(
      path =>
        !(weaponOff && path.startsWith("weapon.") && path !== "weapon.enabled") && this.#abilityShows(path)
    );
    const shownElsewhere = this.constructor.SHOWN_ELSEWHERE[item.type] ?? [];
    const facts = this.#facts(details.filter(path => !shownElsewhere.includes(path)));
    const warning = this.#warning();
    const header = this.#headerContext();
    const genreFacts = this.#facts(["genres"]);
    const effects = effectsContext(item, { editable: this.isEditable, locked });
    return Object.assign(context, {
      effects,
      effectsHidden: locked && effects.empty,
      item,
      locked,
      system: item.system,
      systemFields: item.system.schema.fields,
      typeLabel: game.i18n.localize(CONFIG.Item.typeLabels[item.type]),
      // Physical items show their quantity in the header, not among the details.
      quantityField: item.system.schema.fields.quantity,
      details: details.map(path => this.#detail(path)),
      facts,
      // A part must stay in the page, in its place, for when the mode changes: empty ones are only hidden.
      detailsHidden: locked && !facts.length && !warning && !header.abilityTags,
      descriptionHidden: locked && !item.system.description && !genreFacts.length,
      genreFacts,
      grants: await this.#flowchartGrants(this.#prepareGrants(locked), locked),
      warning,
      ...header,
      ...this.#equipmentContext(),
      weaponBlocks: this.#artifactWeaponBlocks(),
      enrichedDescription: await foundry.applications.ux.TextEditor.implementation.enrichHTML(
        item.system.description,
        { secrets: item.isOwner, relativeTo: item }
      )
    });
  }

  /**
   * Whether an ability shows a field: a character's, its attack's fields only while it is one; a
   * creature's, the defense only while it calls for one (an attack always does, so its switch is hidden)
   * and the follow-ups only on an NPC's item that has a defense.
   * @param {string} path
   * @returns {boolean}
   */
  #abilityShows(path) {
    const { item } = this;
    if (item.type === "ability" && path.startsWith("attack.") && path !== "attack.enabled")
      return item._source.system.attack.enabled;
    if (item.type !== "creatureAbility") return true;
    const { kind, defense } = item.system;
    if (path === "defense.roll") return kind === "action";
    if (path.startsWith("defense.")) return defense.roll;
    if (path === "then") return defense.roll && !!item.parent;
    // When they follow says nothing without follow-ups, except while editing.
    if (path === "thenOn")
      return defense.roll && !!item.parent && (!this.locked || !!item.system.then.length);
    return true;
  }

  /**
   * The items of its NPC an item can name as follow-ups: attacks and actions with a defense, not itself.
   * @returns {Item[]}
   */
  #followOptions() {
    const { item } = this;
    return (item.parent?.items ?? []).filter(
      other => other.type === "creatureAbility" && other.id !== item.id && canFollow(other.system)
    );
  }

  /**
   * Fields as Play mode text, leaving out the empty ones.
   * @param {string[]} paths  Paths within the system data.
   * @returns {Array<{path: string, label: string, text: string}>}
   */
  #facts(paths) {
    return paths
      .map(path => {
        const { field, text } = this.#detail(path);
        return { path, label: game.i18n.localize(field.label), text };
      })
      .filter(fact => fact.text && !(this.constructor.QUIET_FACTS[fact.path] === fact.text));
  }

  /**
   * Read-only values of the ability and cypher headers, and of the ability's tag row in Play mode.
   * @returns {object}
   */
  #headerContext() {
    const { item } = this;
    const { CYPHER } = CONFIG;
    const { system } = item;
    const localize = key => game.i18n.localize(key);
    const levelText = level => (level ? game.i18n.format("CYPHER.Card.Level", { level }) : "");
    if (item.type === "ability") {
      const label = (choices, key) => (choices[key] ? localize(choices[key]) : "");
      return {
        costText: item.abilityCost()?.text ?? "",
        abilityTags: this.locked && {
          activation: label(CYPHER.abilityActivations, system.activation),
          origin: label(CYPHER.abilityOrigins, system.origin)
        }
      };
    }
    if (item.type === "artifact") {
      // The header reads "Level 1d6 + 2" for a formula; the character sheet column shows it bare.
      const shown = artifactLevelText(system);
      return {
        kindText: localize(CONFIG.Item.typeLabels.artifact),
        levelText: levelText(shown.text),
        levelIsFormula: shown.formula,
        formText: system.form.trim(),
        canRollLevel: this.#canRollLevel()
      };
    }
    if (item.type !== "cypher") return {};
    const icon = powerIcon(system.powerLevel);
    return {
      kindText: localize(system.kindLabel),
      levelText: levelText(system.level),
      powerIconText: icon && localize(icon),
      powerTooltip: icon && localize(CYPHER.cypherPowerLevels[system.powerLevel])
    };
  }

  /**
   * Whether this sheet offers Roll level: an artifact whose level formula has a die and whose level
   * is not fixed yet, on a sheet the GM can edit (a locked compendium item can't take the result).
   * Clearing the Level field in Edit mode offers the roll again.
   * @returns {boolean}
   */
  #canRollLevel() {
    const { level, levelFormula } = this.item.system;
    return (
      game.user.isGM &&
      this.isEditable &&
      !(Number.isFinite(level) && level >= 1) &&
      levelFormulaRollable(levelFormula) &&
      foundry.dice.Roll.validate(levelFormula)
    );
  }

  /**
   * A warning shown above the details: a broken shield, or an artifact whose depletion is unreadable
   * (it never depletes), or empty while the sheet is in Edit mode. A dash is the book's "never
   * depletes" and needs no warning.
   * @returns {string|null}
   */
  #warning() {
    const { system } = this.item;
    if (this.item.type === "equipment" && system.shield && system.broken)
      return game.i18n.localize("CYPHER.Warning.shieldBroken");
    if (this.item.type !== "artifact") return null;
    const { unknown, never } = parseDepletion(system.depletion);
    if (unknown) return game.i18n.localize("CYPHER.Warning.depletionUnknown");
    if (!never || this.locked || system.depletion.trim()) return null;
    return game.i18n.localize("CYPHER.Warning.depletionEmpty");
  }

  /**
   * Fields of an equipment family sheet: number blocks, the remaining fields, a shield's wound track
   * and the steps armor adds to block and dodge.
   * @returns {object}
   */
  #equipmentContext() {
    const { item } = this;
    if (itemFamily(item.type) !== "equipment") return {};
    const { blocks, rest } = equipmentLayout(item.type);
    const toDetail = path => this.#detail(path);
    const severities = item.type === "equipment" && item.system.shield ? CONFIG.CYPHER.shieldWounds : {};
    return {
      blocks: blocks.map(toDetail).map(block => ({
        ...block,
        blockText: block.text || block.placeholder || "–"
      })),
      rest: rest.map(toDetail),
      restFacts: this.#facts(rest),
      woundBlocks: Object.keys(severities).map(severity => ({
        label: CONFIG.CYPHER.wounds[severity].label,
        value: toDetail(`wounds.${severity}.value`),
        max: toDetail(`wounds.${severity}.max`)
      })),
      armorSteps: item.type === "armor" ? item.system.steps : null
    };
  }

  /**
   * A weapon artifact's damage, weight and range as the blocks of a weapon sheet, with a weapon's labels.
   * @returns {Array<{label: string, blockText: string}>|null}
   */
  #artifactWeaponBlocks() {
    const { item } = this;
    if (item.type !== "artifact" || !item._source.system.weapon?.enabled) return null;
    return ["damage", "weight", "range"].map(key => {
      const { text, placeholder } = this.#detail(`weapon.${key}`);
      return { label: `CYPHER.Item.Weapon.FIELDS.${key}.label`, blockText: text || placeholder || "–" };
    });
  }

  /**
   * A field to render in the details part, with its stored value.
   * @param {string} path  Path within the system data.
   * @returns {{field: DataField, value: *, text: string, type?: string, placeholder?: string}}
   */
  #detail(path) {
    const { system } = this.item;
    const field = system.schema.getField(path);
    const value = foundry.utils.getProperty(this.item._source.system, path);
    const detail = { field, value, text: this.#factText(field, value) };
    // Bounded numbers would otherwise render as range sliders.
    if (field instanceof foundry.data.fields.NumberField) detail.type = "number";
    // An empty weapon damage falls back to the weight's base damage.
    if (this.item.type === "weapon" && path === "damage") detail.placeholder = String(system.effectiveDamage);
    if (this.item.type === "artifact" && path === "weapon.damage" && system.attack) {
      detail.placeholder = String(system.attack.effectiveDamage);
    }
    // A creature ability's follow-ups: the sibling items by name.
    if (this.item.type === "creatureAbility" && path === "then") {
      const options = this.#followOptions();
      detail.options = options.map(other => ({ value: other.id, label: other.name }));
      // core's formGroup draws no input for a list field: the template draws a multi-select.
      detail.multi = `system.${path}`;
      detail.text = options
        .filter(other => value.includes(other.id))
        .map(other => other.name)
        .join(", ");
    }
    // "Any" stands for every Pool in the selector; the stored value still lists them.
    if (this.item.type === "ability" && path === "cost.pools") {
      const stats = Object.keys(CONFIG.CYPHER.stats);
      if (isAnyPool(detail.value, stats)) detail.value = [ANY_POOL];
      detail.options = [
        ...Object.entries(CONFIG.CYPHER.stats).map(([value, label]) => ({
          value,
          label: game.i18n.localize(label)
        })),
        { value: ANY_POOL, label: game.i18n.localize("CYPHER.Stat.Any") }
      ];
    }
    return detail;
  }

  /**
   * A value of a field as Play mode text.
   * @param {DataField} field
   * @param {*} value
   * @returns {string}
   */
  #factText(field, value) {
    return factText(value, {
      choices: field.choices ?? field.element?.choices,
      localize: key => game.i18n.localize(key),
      yes: game.i18n.localize("Yes")
    });
  }

  /**
   * What a sentence item grants, as Play mode text: only what it really gives.
   * @param {object} grants  The Edit mode context of the benefits.
   * @returns {Array<{label: string, text?: string, chips?: object[]}>}
   */
  #benefits(grants) {
    const localize = key => game.i18n.localize(key);
    const bonuses = (entries, stat) =>
      entries
        .filter(entry => entry.value)
        .map(entry => ({
          text: `${localize(entry.label)} +${entry.value}`,
          stat: stat ? entry.key : null
        }));
    const source = this.item._source.system;
    const row = (label, chips) => (chips.length ? [{ label: localize(label), chips }] : []);
    const extras = { type: ["weapons", "weaponFamilies", "armor"], species: ["secondDescriptor"] };
    return [
      ...row("CYPHER.Item.Sentence.FIELDS.pools.label", [
        ...bonuses(grants.pools, true),
        ...poolChoiceChips(source.poolChoices, stat => localize(CONFIG.CYPHER.stats[stat]))
      ]),
      ...(source.edge ? this.#facts(["edge"]) : []),
      ...row("CYPHER.Item.Sentence.FIELDS.wounds.label", bonuses(grants.wounds, false)),
      ...row(
        "CYPHER.Item.Sentence.FIELDS.skills.label",
        source.skills.map(skill => ({ text: skill.choices.join(" / ") }))
      ),
      ...this.#facts(extras[this.item.type] ?? []),
      ...(this.item.type === "type" && source.weaponChoices ? this.#facts(["weaponChoices"]) : []),
      ...(this.item.type === "type" && source.rank ? this.#facts(["rank"]) : [])
    ];
  }

  /**
   * Context for the benefits of a sentence item.
   * @param {boolean} locked  In Play mode.
   * @returns {object|null}
   */
  #prepareGrants(locked) {
    const lists = this.constructor.GRANT_LISTS[this.item.type];
    if (!lists) return null;
    const source = this.item._source.system;
    const { CYPHER } = CONFIG;
    const grants = {
      [this.item.type]: true,
      pools: Object.entries(CYPHER.stats).map(([key, label]) => ({ key, label, value: source.pools[key] })),
      wounds: Object.entries(CYPHER.wounds).map(([key, { label }]) => ({
        key,
        label,
        value: source.wounds[key]
      })),
      poolChoices: source.poolChoices.map(({ points, stats, superheroics }, index) => ({
        points,
        stats,
        superheroics,
        names: {
          points: `poolChoiceRows.${index}.points`,
          stats: `poolChoiceRows.${index}.stats`,
          superheroics: `poolChoiceRows.${index}.superheroics`
        },
        index
      })),
      poolChoiceField: this.item.system.schema.fields.poolChoices.element.fields.stats,
      skillsText: source.skills.map(skill => skill.choices.join(" | ")).join("\n"),
      backgroundsText: (source.backgrounds ?? []).join("\n")
    };
    for (const [list, number] of Object.entries(lists)) {
      const labels = this.constructor.GRANT_LABELS[list];
      const choosable = number === "quantity";
      grants[list] = {
        list,
        label: labels.label,
        numberLabel: labels.number,
        choosable,
        chooseFields: choosable ? this.item.system.schema.fields[list].element.fields.choose.fields : null,
        entries: source[list].map((entry, index) => {
          if (!entry.uuid && entry.choose?.type) {
            const { type, weights, families } = entry.choose;
            return {
              index,
              number: entry[number],
              found: true,
              choice: true,
              name: choiceLabel(entry.choose),
              choose: {
                weights,
                families,
                showWeights: type === "weapon" || type === "armor",
                showFamilies: type === "weapon",
                types: ["weapon", "armor", "equipment"].map(value => ({
                  value,
                  label: CONFIG.Item.typeLabels[value],
                  selected: value === type
                })),
                names: {
                  type: `${list}Choice.${index}.type`,
                  weights: `${list}Choice.${index}.weights`,
                  families: `${list}Choice.${index}.families`
                }
              }
            };
          }
          const found = fromUuidSync(entry.uuid, { strict: false });
          return {
            index,
            uuid: entry.uuid,
            number: entry[number],
            found: !!found,
            name: found?.name ?? entry.uuid
          };
        })
      };
    }
    grants.benefits = this.#benefits(grants);
    grants.bundleFacts = this.#facts(this.item.type === "type" ? ["bundleNotes"] : []);
    if (grants.backgroundsText) {
      grants.bundleFacts.push({
        path: "backgrounds",
        label: game.i18n.localize("CYPHER.Item.Type.FIELDS.backgrounds.label"),
        chips: source.backgrounds.map(text => ({ text }))
      });
    }
    grants.hidden =
      locked &&
      !grants.benefits.length &&
      !grants.bundleFacts.length &&
      !Object.keys(lists).some(list => grants[list].entries.length);
    return grants;
  }

  /**
   * A focus's flowchart: in Play mode, the chart in place of the ability list (with a toggle back);
   * in Edit mode, each ability row's links and column.
   * @param {object|null} grants
   * @param {boolean} locked
   * @returns {Promise<object|null>}
   */
  async #flowchartGrants(grants, locked) {
    if (this.item.type !== "focus" || !grants) return grants;
    const entries = this.item._source.system.abilities;
    if (locked) {
      if (!hasFlowchart(entries)) return grants;
      const chart = this._abilityView === "flowchart";
      grants.abilities.toggle = {
        icon: chart ? "fa-list" : "fa-diagram-project",
        label: chart ? "CYPHER.Flowchart.ShowList" : "CYPHER.Flowchart.ShowFlowchart"
      };
      if (chart) grants.flowchart = await flowchartContext(this.item);
      return grants;
    }
    const nameOf = uuid => fromUuidSync(uuid, { strict: false })?.name ?? uuid;
    for (const row of grants.abilities.entries) {
      const entry = entries[row.index];
      if (!entry?.uuid) continue;
      const links = new Set(entry.links ?? []);
      row.flowchart = {
        linksName: `abilitiesLinks.${row.index}`,
        columnName: `abilitiesColumn.${row.index}`,
        column: entry.column ?? "",
        // Lines go to abilities of a lower tier, or of the same tier (a double arrow).
        options: entries
          .filter(other => other.uuid && other.uuid !== entry.uuid && other.tier <= entry.tier)
          .map(other => ({
            value: other.uuid,
            label: `${nameOf(other.uuid)} (${other.tier})`,
            selected: links.has(other.uuid)
          }))
      };
    }
    return grants;
  }

  /** @override */
  async _onRender(context, options) {
    await super._onRender(context, options);
    this.#flowchartObserver?.disconnect();
    this.#flowchartObserver = watchFlowcharts(this.element);
    if (this.locked) return;
    for (const list of this.element.querySelectorAll("[data-grant-list]")) {
      list.addEventListener("dragover", event => event.preventDefault());
      list.addEventListener("drop", event => this.#onDropGrant(event, list.dataset.grantList));
    }
  }

  /**
   * Text areas and list numbers become the arrays stored in the system data.
   * @override
   */
  _processFormData(event, form, formData) {
    const data = super._processFormData(event, form, formData);
    const selected = data.system?.cost?.pools;
    if (selected) {
      const stats = Object.keys(CONFIG.CYPHER.stats);
      const wasAny = isAnyPool(this.item._source.system.cost.pools, stats);
      data.system.cost.pools = resolveCostPools(selected, stats, wasAny);
    }
    const lists = this.constructor.GRANT_LISTS[this.item.type];
    if (!lists) return data;
    const source = this.item._source.system;
    const lines = text =>
      String(text ?? "")
        .split("\n")
        .map(line => line.trim())
        .filter(Boolean);
    if ("skillsText" in data) {
      data.system.skills = lines(data.skillsText).map(line => ({
        choices: line
          .split("|")
          .map(choice => choice.trim())
          .filter(Boolean)
      }));
      delete data.skillsText;
    }
    if ("backgroundsText" in data) {
      data.system.backgrounds = lines(data.backgroundsText);
      delete data.backgroundsText;
    }
    if ("poolChoiceRows" in data) {
      data.system.poolChoices = readPoolChoices(data.poolChoiceRows, source.poolChoices);
      // A refused value may change nothing stored, so no update would redraw the form.
      if (Object.values(data.poolChoiceRows).some(row => !row.stats?.length || !(Number(row.points) >= 1)))
        this.render();
      delete data.poolChoiceRows;
    }
    for (const [list, number] of Object.entries(lists)) {
      const numbers = data[`${list}Number`];
      const choices = data[`${list}Choice`] ?? {};
      const links = data[`${list}Links`] ?? {};
      const columns = data[`${list}Column`] ?? {};
      for (const suffix of ["Number", "Choice", "Links", "Column"]) delete data[`${list}${suffix}`];
      if (!numbers) continue;
      data.system[list] = source[list].map((entry, index) => ({
        ...entry,
        [number]: Math.max(Number(numbers[index]) || 1, 1),
        ...(choices[index] ? { choose: readGrantChoice(choices[index]) } : {}),
        // A focus row in Edit mode always sends its column; an emptied links box may send nothing.
        ...(index in columns
          ? { links: [links[index] ?? []].flat().filter(Boolean), column: readColumn(columns[index]) }
          : {})
      }));
    }
    return data;
  }

  /**
   * Add a dropped Item to one of the grant lists.
   * @param {DragEvent} event
   * @param {string} list
   */
  async #onDropGrant(event, list) {
    event.preventDefault();
    event.stopPropagation();
    const data = foundry.applications.ux.TextEditor.implementation.getDragEventData(event);
    if (data?.type !== "Item" || !data.uuid) return;
    const dropped = await fromUuid(data.uuid);
    if (!dropped) return;
    if (list === "abilities" && dropped.type !== "ability") {
      return ui.notifications.warn("CYPHER.Warning.notAnAbility", { localize: true });
    }
    if (list === "bundleWeapons" && dropped.type !== "weapon") {
      return ui.notifications.warn("CYPHER.Picker.WrongType", { localize: true });
    }
    const number = this.constructor.GRANT_LISTS[this.item.type][list];
    const value = number === "tier" ? (dropped.system.tier ?? 1) : 1;
    const entries = [...this.item._source.system[list], { uuid: dropped.uuid, [number]: value }];
    await this.item.update({ [`system.${list}`]: entries });
  }

  /**
   * Roll an artifact's level formula, whispered to the GMs, and keep the total as its level. Rolling
   * it, the whole number of at least 1 and overwriting a set level are ours (INT-12).
   * @this {BaseItemSheet}
   */
  static async #onRollArtifactLevel() {
    if (!this.#canRollLevel()) return;
    const { item } = this;
    const roll = await new foundry.dice.Roll(item.system.levelFormula).evaluate();
    // Whispered to the GMs whatever the roll mode in the chat box: players need not see how it was fixed.
    await roll.toMessage(
      {
        speaker: ChatMessage.implementation.getSpeaker({ actor: item.actor }),
        flavor: game.i18n.format("CYPHER.Item.Artifact.LevelRollFlavor", { name: item.name })
      },
      { messageMode: "gm" }
    );
    await item.update({ "system.level": rolledLevel(roll.total) });
  }

  /** @override */
  _onClose(options) {
    this.#flowchartObserver?.disconnect();
    this.#flowchartObserver = null;
    super._onClose(options);
  }

  /**
   * Switch a focus's abilities between the flowchart and the list (Play mode).
   * @this {BaseItemSheet}
   * @param {PointerEvent} _event
   * @param {HTMLElement} target
   */
  static #onToggleFlowchart(_event, target) {
    this._abilityView = this._abilityView === "flowchart" ? "list" : "flowchart";
    this.render({ parts: [target.closest("[data-application-part]").dataset.applicationPart] });
  }

  /**
   * @this {BaseItemSheet}
   * @param {PointerEvent} _event
   * @param {HTMLElement} target
   */
  static async #onOpenGrant(_event, target) {
    const item = await fromUuid(target.dataset.uuid);
    item?.sheet.render(true);
  }

  /**
   * @this {BaseItemSheet}
   * @param {PointerEvent} _event
   * @param {HTMLElement} target
   */
  static async #onRemoveGrant(_event, target) {
    const { list, index } = target.dataset;
    const entries = this.item._source.system[list].filter((_, i) => i !== Number(index));
    await this.item.update({ [`system.${list}`]: entries });
  }

  /**
   * @this {BaseItemSheet}
   * @param {PointerEvent} _event
   * @param {HTMLElement} target
   */
  static async #onAddGrantChoice(_event, target) {
    const { list } = target.dataset;
    const entries = [...this.item._source.system[list], newGrantChoice()];
    await this.item.update({ [`system.${list}`]: entries });
  }

  /**
   * A new row offers every Pool, so it is never empty.
   * @this {BaseItemSheet}
   */
  static async #onAddPoolChoice() {
    const stats = Object.keys(CONFIG.CYPHER.stats);
    const rows = [...this.item._source.system.poolChoices, { points: 2, stats }];
    await this.item.update({ "system.poolChoices": rows });
  }

  /**
   * @this {BaseItemSheet}
   * @param {PointerEvent} _event
   * @param {HTMLElement} target
   */
  static async #onRemovePoolChoice(_event, target) {
    const rows = this.item._source.system.poolChoices.filter((_, i) => i !== Number(target.dataset.index));
    await this.item.update({ "system.poolChoices": rows });
  }
}
