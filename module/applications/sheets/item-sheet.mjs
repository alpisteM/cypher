import { abilityCostParts } from "../../helpers/display.mjs";
import { ModeSwitchMixin } from "../../helpers/mode-toggle.mjs";
import { FLOWCHART_TEMPLATE } from "../flowchart.mjs";
import BaseItemSheet from "./base/item-sheet.mjs";
import { CLASSES, LOOK, TEMPLATES } from "./classic.mjs";

const FOLDER = `${TEMPLATES}/item`;
const FIELD = `${FOLDER}/field.hbs`;
const FACT = `${FOLDER}/fact.hbs`;
const PATHS = "system.".length;

/** Height of the window, for the Item types that need more than the usual. */
const HEIGHTS = { type: 720, focus: 720, species: 560, descriptor: 520 };

/** Play mode text of a depletion: the roll, without what follows in parentheses. */
const depletionRoll = text => text.match(/^([^(]+?)\s*\(/)?.[1] ?? text;

/**
 * Classic item sheet: a small picture beside the name, what the item is and the values of play; then its
 * details, its text, what it grants, its effects and, last, a foot with what is only looked up now and then.
 * Both modes have the same places (`#places`): a value in Play mode, the field of that value in Edit mode.
 */
export default class CypherItemSheet extends ModeSwitchMixin(BaseItemSheet) {
  /** @override */
  static DEFAULT_OPTIONS = {
    classes: [...CLASSES, LOOK, "item"],
    position: { width: 520, height: 460 },
    window: { resizable: true, contentClasses: ["standard-form"] }
  };

  /** @override */
  static PARTS = {
    header: { template: `${FOLDER}/header.hbs`, templates: [`${FOLDER}/value.hbs`, FACT, FIELD] },
    details: { template: `${FOLDER}/details.hbs`, templates: [FACT, FIELD] },
    description: { template: `${FOLDER}/description.hbs` },
    grants: {
      template: `${FOLDER}/grants.hbs`,
      templates: [
        `${FOLDER}/grant-list.hbs`,
        `${FOLDER}/flowchart-toggle.hbs`,
        FLOWCHART_TEMPLATE,
        FACT,
        FIELD
      ]
    },
    effects: {
      template: `${FOLDER}/effects.hbs`,
      templates: [`${TEMPLATES}/actor/character/effect-add.hbs`]
    },
    foot: { template: `${FOLDER}/foot.hbs`, templates: [FACT, FIELD] }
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
    for (const value of context.values) value.roll = false;
    const html = await Promise.all(parts.map(part => renderTemplate(part.template, context)));
    return { classes: `${LOOK} type-${item.type}`, html: html.join("") };
  }

  /** @inheritDoc */
  _initializeApplicationOptions(options) {
    options = super._initializeApplicationOptions(options);
    const { type } = options.document;
    options.classes.push(`type-${type}`);
    // What a sentence item grants needs the room.
    if (type in HEIGHTS) options.position.height = HEIGHTS[type];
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
    const places = this.#places(context, details);
    const kept = list => (list ?? []).filter(Boolean);
    Object.assign(context, {
      kind: places.kind,
      subs: kept(places.subs),
      values: kept(places.values).filter(value => value.text || value.track || value.detail || value.pair),
      rules: kept(places.rules),
      lines: kept(places.lines)
        .map(kept)
        .filter(line => line.length),
      blocks: kept(places.blocks),
      foot: kept([...(places.foot ?? []), this.#genres(context)]),
      textHidden: locked && !this.item.system.description,
      effectRows: context.effects.sections
        .flatMap(({ rows }) => rows)
        .map(row => this.#effectRow(row, locked))
    });
    context.cardEmpty = !context.lines.length && !context.blocks.length && !context.warning;
    if (context.grants) this.#groupGrants(context.grants, locked);
    return context;
  }

  /**
   * Everything the sheet shows of its item, by place. A place with nothing to show is empty.
   * - `kind`, `subs`: what the item is, under its name, and lighter beside it what kind of it.
   * - `values`: the values of play, in the header. `rules`: a creature ability's, one to a row.
   * - `lines`, `blocks`: the details above the text.
   * - `foot`: what is only looked up now and then.
   * @param {object} context
   * @param {Map<string, object>} details  Every detail of this mode, by path.
   * @returns {object}
   */
  #places(context, details) {
    const { locked, systemFields, typeLabel } = context;
    const { system, type } = this.item;
    const source = this.item._source.system;
    const localize = key => game.i18n.localize(key);
    const name = (detail, label) => localize(label ?? detail.field.label);

    /** A detail with its name: its text in Play mode, its field in Edit mode. */
    const fact = (path, { label, bare = false, ...more } = {}) => {
      const detail = details.get(path);
      if (!detail || (locked && (!detail.text || this.constructor.QUIET_FACTS[path] === detail.text)))
        return null;
      const { text } = detail;
      return {
        label: name(detail, label),
        bare,
        hint: detail.field.hint,
        ...(locked ? { text } : { detail }),
        ...more
      };
    };
    /** A switch: its name while it is on, its checkbox in Edit mode. */
    const flag = (path, label) => {
      const detail = details.get(path);
      if (!detail || (locked && !detail.value)) return null;
      return {
        flag: true,
        label: name(detail, label),
        hint: detail.field.hint,
        ...(locked ? {} : { detail })
      };
    };
    /** A value of play, in the header. */
    const value = (shape, path, { label, ...more } = {}) => {
      const detail = details.get(path);
      if (!detail) return null;
      const text = detail.text || detail.placeholder || "";
      return { shape, label: name(detail, label), ...(locked ? { text } : { detail }), ...more };
    };
    const quantity = context.quantityField && {
      label: localize(context.quantityField.label),
      ...(locked
        ? { text: String(system.quantity) }
        : { detail: { field: context.quantityField, value: source.quantity, type: "number" } })
    };

    switch (type) {
      case "ability":
        return {
          kind: typeLabel,
          subs: [
            fact("activation", { bare: true }),
            flag("attack.enabled", "CYPHER.Item.Ability.FIELDS.attack.label")
          ],
          values: [
            this.#cost(value("cost", "cost.value"), locked, [
              flag("cost.plus"),
              fact("cost.pools", { bare: true })
            ]),
            details.get("attack.damage") && value("damage", "attack.damage")
          ],
          lines: [[flag("attack.area"), flag("attack.ignoreArmor")]],
          foot: [fact("tier"), fact("origin"), fact("genreList")]
        };
      case "cypher":
        return {
          // In Play mode the name of its kind says it all ("Manifest cypher").
          kind: locked ? context.kindText : typeLabel,
          subs: [!locked && fact("kind", { bare: true }), !locked && flag("powerBoost"), flag("nonstandard")],
          values: [
            // Never typed: it comes from the kind.
            {
              shape: "level",
              label: localize("CYPHER.Item.Cypher.FIELDS.level.label"),
              text: String(system.level ?? "")
            },
            value(locked ? "power" : "choice", "powerLevel", locked ? { text: context.powerIconText } : {})
          ]
        };
      case "artifact": {
        const level = value("level", "level", { roll: context.canRollLevel });
        const depletion = value("depletion", "depletion");
        const written = system.depletion.trim();
        if (locked) {
          // A level still to be rolled shows its formula.
          level.text ||= system.levelFormula;
          depletion.text = depletionRoll(depletion.text);
        }
        return {
          kind: typeLabel,
          subs: [fact("weapon.families", { bare: true }), !locked && flag("weapon.enabled")],
          values: [
            level,
            depletion,
            value("damage", "weapon.damage", { label: "CYPHER.Item.Weapon.FIELDS.damage.label" }),
            value("range", "weapon.range", {
              label: "CYPHER.Item.Weapon.FIELDS.range.label",
              inside: true
            })
          ],
          lines: [
            [fact("form", { long: true })],
            // The header has room for the roll alone.
            [locked && depletionRoll(written) !== written && fact("depletion", { long: true })],
            [!locked && fact("levelFormula"), flag("depleted")]
          ],
          foot: [
            fact("weapon.weight", { label: "CYPHER.Item.Weapon.FIELDS.weight.label" }),
            fact("price"),
            quantity
          ]
        };
      }
      case "weapon":
        return {
          kind: typeLabel,
          subs: [fact("families", { bare: true })],
          values: [value("damage", "damage"), value("range", "range", { inside: true })],
          foot: [fact("weight"), fact("price"), quantity, flag("inabilityCancelled")]
        };
      case "armor":
        return {
          kind: typeLabel,
          values: [
            {
              shape: "steps",
              label: localize("CYPHER.Item.Armor.StepsLabel"),
              text: String(context.armorSteps)
            }
          ],
          foot: [fact("weight"), fact("price"), quantity]
        };
      case "equipment":
        return {
          kind: system.shield ? localize("CYPHER.Item.Equipment.FIELDS.shield.label") : typeLabel,
          subs: [!locked && flag("shield")],
          values: !system.shield
            ? []
            : locked
              ? [{ shape: "track", track: this.#track() }]
              : context.woundBlocks.map(({ label, value: taken, max }) => ({
                  shape: "wounds",
                  label: localize(label),
                  pair: [taken, max]
                })),
          foot: [fact("price"), quantity]
        };
      case "skill":
        return {
          kind: typeLabel,
          values: [
            value("word", "level", { bare: true }),
            value("word", "stat", { bare: true, stat: system.stat })
          ],
          lines: [[fact("defense"), fact("assets")]]
        };
      case "creatureAbility":
        return {
          kind: locked ? fact("kind").text : "",
          subs: [!locked && fact("kind", { bare: true }), flag("defense.area"), flag("defense.ignoreArmor")],
          rules: this.#defenseRules(details, locked),
          lines: [[fact("then"), fact("thenOn")]]
        };
      default: {
        const { grants } = context;
        const rank = systemFields.rank && {
          label: localize(systemFields.rank.label),
          hint: systemFields.rank.hint,
          ...(locked
            ? { text: source.rank ? String(source.rank) : "" }
            : { detail: { field: systemFields.rank, value: source.rank, type: "number" } })
        };
        const second = systemFields.secondDescriptor && {
          flag: true,
          label: localize(systemFields.secondDescriptor.label),
          ...(locked
            ? {}
            : { detail: { field: systemFields.secondDescriptor, value: source.secondDescriptor } })
        };
        const pools = grants.pools.map(({ key, label, value: points }) => ({
          shape: "pool",
          stat: key,
          label: localize(label),
          ...(locked
            ? { text: points ? `+${points}` : "" }
            : { detail: { field: systemFields.pools.fields[key], value: points, type: "number" } })
        }));
        const edge = {
          shape: "pool",
          label: localize("CYPHER.Item.Sentence.Edge"),
          ...(locked
            ? { text: source.edge ? `+${source.edge}` : "" }
            : { detail: { field: systemFields.edge, value: source.edge, type: "number" } })
        };
        return {
          kind: typeLabel,
          subs: [(!locked || source.secondDescriptor) && second, rank && (!locked || source.rank) && rank],
          values: [...pools, edge],
          blocks: this.#grantBlocks(context)
        };
      }
    }
  }

  /** The genres, which close the foot of every sheet. */
  #genres({ genreFacts, locked, systemFields: { genres: field } }) {
    if (locked) return genreFacts[0];
    const value = this.item._source.system.genres;
    return { label: game.i18n.localize(field.label), hint: field.hint, detail: { field, value } };
  }

  /**
   * A creature ability's values, read as a sentence: how the target defends, then what a failure (or a
   * dodge) costs. Each row is a name and its parts: texts, or fields with the words between them.
   * @param {Map<string, object>} details
   * @param {boolean} locked
   * @returns {Array<{label: string, parts: object[]}>}
   */
  #defenseRules(details, locked) {
    const { defense } = this.item.system;
    const { stats, wounds } = CONFIG.CYPHER;
    const t = (key, data = {}) => game.i18n.format(`CYPHER.Item.CreatureAbility.Rule.${key}`, data);
    const localize = key => game.i18n.localize(key);
    const { poolDamage } = defense;

    if (locked) {
      if (!defense.roll) return [];
      const wound = (severity, count = 1) => ({
        wound: severity,
        text: t(count > 1 ? "Wounds" : "Wound", { count, severity: localize(wounds[severity].label) })
      });
      const failure = defense.wound && wound(defense.wound, defense.count);
      const damage = poolDamage.amount > 0 && {
        stat: poolDamage.stat,
        text: poolDamage.stat
          ? t("PoolDamage", { amount: poolDamage.amount, pool: localize(stats[poolDamage.stat]) })
          : t("AnyPoolDamage", { amount: poolDamage.amount })
      };
      return [
        {
          label: t("Defense"),
          parts: [
            { stat: defense.stat, text: defense.stat ? localize(stats[defense.stat]) : t("BlockOrDodge") },
            defense.level > 0 && { words: `${t("AsLevel")} ${defense.level}` }
          ].filter(Boolean)
        },
        failure && { label: t("Failure"), parts: [failure] },
        damage && { label: failure ? "" : t("Failure"), parts: [damage] },
        defense.onDodge && { label: t("Dodge"), parts: [wound(defense.onDodge)] }
      ];
    }

    const field = (path, more = {}) => {
      const detail = details.get(path);
      return (
        detail && {
          detail: { ...detail, ...more },
          label: localize(detail.field.label),
          hint: detail.field.hint
        }
      );
    };
    const none = { blank: t("None") };
    const roll = field("defense.roll");
    // An action that calls for no defense has only the switch that turns it on.
    const on = details.has("defense.stat");
    return [
      (roll || on) && {
        label: t("Defense"),
        parts: [
          roll,
          ...(on
            ? [
                field("defense.stat", { blank: t("BlockOrDodge") }),
                { words: t("AsLevel") },
                // 0 stands for the NPC's own level.
                field("defense.level", {
                  value: defense.level || null,
                  placeholder: localize("CYPHER.Item.CreatureAbility.Rule.NPC")
                })
              ]
            : [])
        ].filter(Boolean)
      },
      on && {
        label: t("Failure"),
        parts: [field("defense.count"), field("defense.wound", none), { words: t("WoundsWord") }]
      },
      on && {
        label: "",
        parts: [
          field("defense.poolDamage.amount"),
          field("defense.poolDamage.stat"),
          { words: t("DamageWord") }
        ]
      },
      on && { label: t("Dodge"), parts: [field("defense.onDodge", none)] }
    ];
  }

  /**
   * What a sentence item gives besides the Pools and Edge of the header: blocks of short rows under a title.
   * @param {object} context
   * @returns {Array<{key: string, title: string, rows: object[]}>}
   */
  #grantBlocks({ grants, locked, systemFields }) {
    const source = this.item._source.system;
    const { stats, weaponFamilies, weaponWeights, wounds } = CONFIG.CYPHER;
    const localize = key => game.i18n.localize(key);
    const t = (key, data = {}) => game.i18n.format(`CYPHER.Item.Sentence.Block.${key}`, data);
    const either = list => game.i18n.getListFormatter({ type: "disjunction" }).format(list);
    const block = (key, rows, more = {}) => {
      const shown = rows.filter(Boolean);
      return shown.length || !locked ? { key, title: t(key), rows: shown, ...more } : null;
    };
    const isType = "weapons" in systemFields;

    if (locked) {
      const weights = [...(source.weapons ?? [])];
      const armor = [...(source.armor ?? [])];
      const every = Object.keys(weaponWeights).length;
      const names = list => list.map(weight => localize(weaponWeights[weight].label)).join(", ");
      return [
        block("UsesFreely", [
          weights.length && {
            text: weights.length === every ? t("AllWeapons") : t("Weapons", { weights: names(weights) })
          },
          // With every weapon used freely, the families add nothing.
          ...(weights.length === every ? [] : [...(source.weaponFamilies ?? [])]).map(family => ({
            text: localize(weaponFamilies[family])
          })),
          armor.length && {
            text: armor.length === every ? t("AllArmor") : t("Armor", { weights: names(armor) })
          }
        ]),
        block(
          "PoolPoints",
          source.poolChoices.map(({ points, stats: offered }) => ({
            text: `+${points} ${either([...offered].map(stat => localize(stats[stat])))}`
          }))
        ),
        block(
          "TrainedIn",
          source.skills.map(({ choices }) => ({ text: either(choices) }))
        ),
        block(
          "ExtraWounds",
          Object.keys(wounds)
            .filter(severity => source.wounds[severity])
            .map(severity => ({
              before: `+${source.wounds[severity]}`,
              wound: severity,
              text: localize(wounds[severity].label)
            }))
        )
      ];
    }

    const own = (key, label) => ({ label, detail: { field: systemFields[key], value: source[key] } });
    return [
      isType &&
        block("UsesFreely", [
          own("weapons", t("WeaponsRow")),
          own("weaponFamilies", t("FamiliesRow")),
          own("armor", localize(CONFIG.Item.typeLabels.armor))
        ]),
      block("PoolPoints", [], { poolChoices: true }),
      block("TrainedIn", [], { skills: true }),
      block(
        "ExtraWounds",
        grants.wounds.map(({ key, label, value }) => ({
          detail: { field: systemFields.wounds.fields[key], value, type: "number" },
          name: localize(label),
          wound: key,
          text: localize(label)
        }))
      )
    ];
  }

  /**
   * An ability's cost, in its Pool's colour when only one pays it.
   * @param {object} value
   * @param {boolean} locked
   * @param {object[]} more  The other fields of the cost, in Edit mode.
   * @returns {object}
   */
  #cost(value, locked, more) {
    const { stats } = CONFIG.CYPHER;
    const parts = abilityCostParts(this.item.system.cost, Object.keys(stats));
    const stat = parts?.pools.length === 1 ? parts.pools[0] : "";
    if (!locked) return { ...value, stat, more };
    if (!parts) return { ...value, text: "–" };
    const names = parts.any ? ["CYPHER.Stat.Any"] : parts.pools.map(pool => stats[pool]);
    return {
      ...value,
      stat,
      text: `${parts.value}${parts.plus ? "+" : ""}`,
      label: names.map(name => game.i18n.localize(name)).join(" / ")
    };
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
    this.#weaponChoice(grants, locked);
    // The benefits are in the header and the blocks.
    grants.hidden =
      locked &&
      !grants.bundleWeapons?.choice &&
      !grants.bundleFacts.length &&
      !Object.keys(this.constructor.GRANT_LISTS[this.item.type]).some(list => grants[list].entries.length);
  }

  /**
   * A type's weapons of choice, the other way to get the bundle's weapons: they stand with them.
   * @param {object} grants  Changed in place.
   * @param {boolean} locked
   */
  #weaponChoice({ bundleWeapons }, locked) {
    if (!bundleWeapons) return;
    const { weaponChoices: value, bundleWeapons: weapons } = this.item._source.system;
    const field = this.item.system.schema.fields.weaponChoices;
    const t = (key, data) => game.i18n.format(`CYPHER.Item.Type.${key}`, data);
    bundleWeapons.label = "CYPHER.Item.Type.Weapons";
    if (locked && !value) return;
    const text = count => {
      const choice = t(value > 1 ? "WeaponChoices" : "WeaponChoice", { count });
      return weapons.length ? t("OrWeapon", { choice }) : choice;
    };
    if (locked) {
      bundleWeapons.choice = { text: text(value) };
      return;
    }
    // The same words, with the field where the number stands.
    const [before, after] = text("|").split("|");
    bundleWeapons.choice = {
      before,
      after,
      label: game.i18n.localize(field.label),
      detail: { field, value, type: "number" }
    };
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
