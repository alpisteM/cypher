import KeyboardMixin from "../helpers/a11y.mjs";
import { matchesChoice } from "../rules/content.mjs";
import {
  cleanWeakness,
  creationWarnings,
  defaultWeaponRoute,
  extraPointsLeft,
  poolChoiceBonuses,
  poolTotals,
  typeWeaponGrants,
  withoutSlotChoices
} from "../rules/creation.mjs";
import { getSetting } from "../settings.mjs";
import { shiftTotal, shiftWarnings, superheroicsChoices } from "../rules/superhero.mjs";
import { categoryFor } from "../rules/browser-categories.mjs";
import { browserEntries, realWorldData } from "./browser-data.mjs";
import CompendiumBrowser from "./compendium-browser.mjs";
import { WINDOW } from "./dialogs.mjs";
import { ABILITY_PICK_TEMPLATE, abilityPickContext, focusOptions } from "./sentence-choices.mjs";
import { choiceLabel, choiceName } from "./sheets/base/item-sheet.mjs";

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;
const t = (key, data) => (data ? game.i18n.format(key, data) : game.i18n.localize(key));

/** The wizard's steps, in order. */
const STEPS = ["sentence", "pools", "skills", "equipment", "summary"];

/** The step where each warning is solved; the sentence for the ones not here. */
const WARNING_STEPS = {
  extraPoints: "pools",
  edgeChoice: "pools",
  weaknessNoEdge: "pools",
  weaknessWithEdge: "pools",
  duplicateSkill: "skills",
  overlappingSkill: "skills",
  thirdSkillNoInability: "skills",
  bundleCount: "equipment",
  bundleChoice: "equipment",
  weaponChoice: "equipment"
};

/** Sentence slots, in the sentence's order: which Item type each takes. The second descriptor only shows for some species. */
const SLOTS = {
  descriptor: "descriptor",
  descriptor2: "descriptor",
  species: "species",
  type: "type",
  focus: "focus"
};

/**
 * Character creation wizard, step by step: the sentence, Pools, skills, equipment and a summary.
 * Nothing is refused: problems show as warnings and the character can be created anyway, since the
 * GM may allow exceptions. The actor changes only on "Create", through CypherActor#applyCreation.
 */
export default class CharacterCreator extends KeyboardMixin(HandlebarsApplicationMixin(ApplicationV2)) {
  /**
   * @param {object} options
   * @param {Actor} options.actor
   */
  constructor({ actor, ...options }) {
    super(options);
    this.actor = actor;
    this.#plan.name = actor.name;
    // A new character starts in the genre's mode, a rerun in the character's own; the checkbox switches
    // it by hand (p. 37, p. 40).
    this.#plan.realWorld = actor.system.needsCreation
      ? !!this.#genre.realWorld
      : !!actor.system.sentence.realWorld;
    this.#plan.profession = actor.system.profession ?? "";
    // A rerun starts from the weakness trade of the last run.
    this.#plan.weakness = { ...cleanWeakness(actor.system.creation.weakness) };
  }

  /** The weakness trade to apply: the plan's with the optional rule on, else whatever the character has. */
  get #weakness() {
    return cleanWeakness(getSetting("weakness") ? this.#plan.weakness : this.actor.system.creation.weakness);
  }

  /** The world's genre, from CONFIG.CYPHER.genres. */
  get #genre() {
    return CONFIG.CYPHER.genres[getSetting("genre")] ?? {};
  }

  /** Extra wound boxes from the optional Action Wounds rule (p. 35); none when the GM does not use it. */
  get #actionWounds() {
    return getSetting("actionWounds") ? CONFIG.CYPHER.actionWounds : {};
  }

  /** The Real-World Character data document (bundle and backgrounds), once loaded; null without it. */
  #realWorldData = null;

  /** The character being created. */
  actor;

  /** Loaded Items, by UUID. */
  #docs = new Map();

  /** Focus abilities of tier 1, once the focus is chosen. */
  #focusAbilities = [];

  /** UUIDs of the focus abilities showing their description, kept across renders. */
  #openAbilities = new Set();

  /** Steps whose More options the user opened or closed, kept across renders. */
  #more = {};

  /** Everything chosen so far. */
  #plan = {
    name: "",
    slots: { descriptor: null, descriptor2: null, species: null, type: null, focus: null },
    choices: {},
    focusPicks: [],
    extra: { might: 0, speed: 0, intellect: 0 },
    // Optional weakness (GM's Guide p. 49): the weak stat and the stat that gets +1 Edge.
    weakness: { stat: "", edge: "" },
    coreSkills: ["", ""],
    thirdSkill: "",
    inability: "",
    equipmentRoute: "bundle",
    equipment: [],
    // Items picked for bundle choices ("one weapon of your choice"), by "<slot>:<index>".
    bundleChoices: {},
    // The type weapon: "bundle" (its bundle's weapons) or "choice"; null until the player picks one.
    weaponRoute: null,
    background: "",
    // Real World: descriptor + profession, with no type or focus.
    realWorld: false,
    profession: "",
    professionSkill: "",
    // Superhero types (p. 127): power shifts and their targets.
    superhero: { shifts: {}, targets: { singleAttack: "", savant: ["", ""], power: "" } }
  };

  /** @override */
  static DEFAULT_OPTIONS = {
    classes: [...WINDOW, "frameless", "character-creator"],
    position: { width: 800, height: 640 },
    window: { icon: "fa-solid fa-wand-magic-sparkles", resizable: true },
    actions: {
      chooseSlot: CharacterCreator.#onChooseSlot,
      chooseBundleItem: CharacterCreator.#onChooseBundleItem,
      clearSlot: CharacterCreator.#onClearSlot,
      extraPoint: CharacterCreator.#onExtraPoint,
      removeEquipment: CharacterCreator.#onRemoveEquipment,
      shift: CharacterCreator.#onShift,
      step: CharacterCreator.#onStep,
      create: CharacterCreator.#onCreate
    }
  };

  /** @override */
  static PARTS = {
    side: { template: "systems/cypher/templates/apps/creator/side.hbs" },
    who: { template: "systems/cypher/templates/apps/creator/who.hbs" },
    sentence: {
      template: "systems/cypher/templates/apps/creator/sentence.hbs",
      templates: [ABILITY_PICK_TEMPLATE, "systems/cypher/templates/apps/creator/skill-combo.hbs"],
      scrollable: [""]
    },
    pools: { template: "systems/cypher/templates/apps/creator/pools.hbs", scrollable: [""] },
    skills: {
      template: "systems/cypher/templates/apps/creator/skills.hbs",
      templates: ["systems/cypher/templates/apps/creator/skill-combo.hbs"],
      scrollable: [""]
    },
    equipment: {
      template: "systems/cypher/templates/apps/creator/equipment.hbs",
      templates: ["systems/cypher/templates/apps/creator/gear-row.hbs"],
      scrollable: [""]
    },
    summary: { template: "systems/cypher/templates/apps/creator/summary.hbs", scrollable: [""] },
    footer: { template: "systems/cypher/templates/apps/creator/footer.hbs" }
  };

  /** @override */
  static TABS = {
    steps: {
      tabs: STEPS.map((id, index) => ({ id, label: `CYPHER.Creator.Step.${id}`, index: index + 1 })),
      initial: "sentence",
      labelPrefix: null
    }
  };

  /**
   * Open the wizard for a character.
   * @param {Actor} actor
   * @returns {CharacterCreator}
   */
  static open(actor) {
    const id = `cypher-creator-${actor.id}`;
    const app = foundry.applications.instances.get(id) ?? new this({ actor, id });
    app.render({ force: true });
    return app;
  }

  /** @override */
  get title() {
    return t("CYPHER.Creator.Title", { name: this.actor.name });
  }

  /* -------------------------------------------- */
  /*  Plan                                        */
  /* -------------------------------------------- */

  /**
   * The chosen Item in a slot.
   * @param {string} slot
   * @returns {Item|null}
   */
  #item(slot) {
    const uuid = this.#plan.slots[slot];
    return uuid ? (this.#docs.get(uuid) ?? null) : null;
  }

  /** Whether the chosen species gives a second descriptor. */
  get #secondDescriptor() {
    return !!this.#item("species")?.system.secondDescriptor;
  }

  /** Slots in use, in the order they are applied. */
  get #activeSlots() {
    const order = ["species", "descriptor", "descriptor2", "type", "focus"];
    const skipped = new Set(this.#plan.realWorld ? ["type", "focus"] : []);
    return order.filter(slot => (slot !== "descriptor2" || this.#secondDescriptor) && !skipped.has(slot));
  }

  /**
   * Choices for a slot's item, in the shape CypherActor#applySentenceItem takes. An Edge not placed yet
   * is blank.
   * @param {string} slot
   * @returns {import("../documents/sentence.mjs").SentenceChoices}
   */
  #choicesFor(slot) {
    const item = this.#item(slot);
    const stored = this.#plan.choices[slot] ?? {};
    const edge = Array.from({ length: item?.system.edge ?? 0 }, (_, i) => stored.edge?.[i] ?? "");
    const skills = (item?.system.skills ?? []).map(({ choices }, i) => stored.skills?.[i] ?? choices[0]);
    let pools = (item?.system.poolChoices ?? []).map(({ stats }, i) => stored.pools?.[i] ?? [...stats][0]);
    const choices = { edge, skills, pools };
    // A superhero type: one Superheroics Pool, where its Superheroics points go (p. 130).
    if (slot === "type" && item?.system.rank > 0) {
      choices.superheroics = stored.superheroics ?? "might";
      pools = superheroicsChoices(item.system.poolChoices, pools, choices.superheroics);
      choices.pools = pools.map((stat, i) => stat ?? [...item.system.poolChoices[i].stats][0]);
    }
    if (slot === "focus") choices.focusPicks = this.#plan.focusPicks;
    return choices;
  }

  /** Skills trained by the chosen sentence items. */
  get #grantedSkills() {
    return this.#activeSlots.flatMap(slot => {
      const item = this.#item(slot);
      if (!item) return [];
      const chosen = this.#choicesFor(slot).skills;
      return item.system.skills.map((_, i) => chosen[i]).filter(Boolean);
    });
  }

  /** The Pool bonuses and Edge of the chosen sentence items. */
  get #bonuses() {
    const pools = [];
    const edge = { might: 0, speed: 0, intellect: 0 };
    for (const slot of this.#activeSlots) {
      const item = this.#item(slot);
      if (!item) continue;
      pools.push(item.system.pools, poolChoiceBonuses(item.system.poolChoices, this.#choicesFor(slot).pools));
      for (const stat of this.#choicesFor(slot).edge) if (stat) edge[stat] += 1;
    }
    return { pools, edge };
  }

  /**
   * Equipment the character will get: the type's bundle and focus equipment, or the items dropped.
   * A bundle choice carries `choice` (its key and filter) and the UUID picked for it, if any.
   * @returns {Array<{uuid: string|null, quantity: number, choice?: {key: string, choose: object}}>}
   */
  get #equipment() {
    if (this.#plan.equipmentRoute === "manual")
      return this.#plan.equipment.map(uuid => ({ uuid, quantity: 1 }));
    const bundle = this.#plan.realWorld ? this.#realWorldData : this.#item("type");
    const focus = this.#plan.realWorld ? null : this.#item("focus");
    const grants = [
      ...(bundle?.system.bundle ?? []).map((entry, index) => ({ entry, key: `type:${index}` })),
      ...(focus?.system.equipment ?? []).map((entry, index) => ({
        entry,
        key: `focus:${index}`
      }))
    ];
    return grants.map(({ entry, key }) =>
      !entry.uuid && entry.choose?.type
        ? {
            uuid: this.#plan.bundleChoices[key] ?? null,
            quantity: entry.quantity,
            choice: { key, choose: entry.choose }
          }
        : { uuid: entry.uuid, quantity: entry.quantity }
    );
  }

  /** The type weapon route: the player's pick, or the default for the equipment route. */
  get #weaponRoute() {
    return this.#plan.weaponRoute ?? defaultWeaponRoute(this.#plan.equipmentRoute);
  }

  /**
   * The weapons the type gives, apart from the bundle and the items dropped (both routes).
   * @returns {Array<{uuid: string|null, quantity: number, choice?: {key: string, choose: object}}>}
   */
  get #typeWeapons() {
    if (this.#plan.realWorld) return [];
    return typeWeaponGrants(this.#item("type")?.system ?? null, this.#weaponRoute, this.#plan.bundleChoices);
  }

  /** The plan as the pure creation rules read it. */
  get #rulesPlan() {
    const descriptors = [this.#item("descriptor"), this.#secondDescriptor ? this.#item("descriptor2") : null];
    return {
      descriptors: descriptors.filter(Boolean).map(item => item.name),
      secondDescriptor: this.#secondDescriptor,
      type: this.#plan.realWorld ? null : (this.#item("type")?.name ?? null),
      focus: this.#plan.realWorld ? null : (this.#item("focus")?.name ?? null),
      realWorld: this.#plan.realWorld,
      profession: this.#plan.profession,
      professionSkill: this.#plan.professionSkill,
      extra: this.#plan.extra,
      weakness: getSetting("weakness") ? this.#plan.weakness : {},
      sentenceEdge: this.#bonuses.edge,
      coreSkills: this.#plan.coreSkills,
      thirdSkill: this.#plan.thirdSkill,
      inability: this.#plan.inability,
      grantedSkills: this.#grantedSkills,
      focusPicks: this.#plan.focusPicks,
      equipmentRoute: this.#plan.equipmentRoute,
      equipment: this.#plan.equipment.map(uuid => ({ price: this.#docs.get(uuid)?.system.price ?? "" }))
    };
  }

  /**
   * Remember an Item chosen for a slot, loading it.
   * @param {string} slot
   * @param {string|null} uuid
   */
  async #setSlot(slot, uuid) {
    const item = uuid ? await fromUuid(uuid) : null;
    if (uuid && item?.type !== SLOTS[slot]) {
      ui.notifications.warn(t("CYPHER.Picker.WrongType"));
      return;
    }
    if (item) this.#docs.set(uuid, item);
    this.#plan.slots[slot] = uuid;
    this.#plan.choices[slot] = {};
    this.#plan.bundleChoices = withoutSlotChoices(this.#plan.bundleChoices, slot);
    if (slot === "type") this.#plan.weaponRoute = null;
    if (slot === "focus") {
      this.#plan.focusPicks = [];
      this.#openAbilities.clear();
      this.#focusAbilities = item ? await focusOptions(item, { maxTier: 1, onlyTier: 1 }) : [];
    }
    await this.render();
  }

  /* -------------------------------------------- */
  /*  Rendering                                   */
  /* -------------------------------------------- */

  /** @override */
  async _prepareContext(options) {
    const context = await super._prepareContext(options);
    const { CYPHER } = CONFIG;
    this.#realWorldData ??= await realWorldData();
    const bundleSource = this.#plan.realWorld ? this.#realWorldData : this.#item("type");
    const statOptions = Object.fromEntries(Object.entries(CYPHER.stats).map(([k, v]) => [k, t(v)]));
    const bonuses = this.#bonuses;
    const totals = poolTotals({ bonuses: bonuses.pools, extra: this.#plan.extra });
    const weakness = this.#weakness;
    const step = this.tabGroups.steps ?? "sentence";
    const warnings = creationWarnings(this.#rulesPlan);
    const needed = CYPHER.creation.focusPicks;
    const focusPicks = await Promise.all(
      this.#focusAbilities.map(ability => {
        const picked = this.#plan.focusPicks.includes(ability.uuid);
        return abilityPickContext(ability, {
          picked,
          locked: !picked && this.#plan.focusPicks.length >= needed,
          open: this.#openAbilities.has(ability.uuid)
        });
      })
    );

    const inUse = new Set(this.#activeSlots);
    const shown = Object.keys(SLOTS).filter(slot => inUse.has(slot));
    const slots = shown.map(slot => {
      const item = this.#item(slot);
      const chosen = this.#choicesFor(slot).skills;
      return {
        slot,
        label: t(`CYPHER.Creator.Slot.${slot}`),
        optional: slot === "species",
        item,
        skills: (item?.system.skills ?? [])
          .map(({ choices }, index) => ({ index, choices, chosen: chosen[index] }))
          .filter(entry => entry.choices.length > 1),
        focus: slot === "focus" && item ? focusPicks : null
      };
    });

    const grantContext = ({ uuid, quantity, choice }) => {
      const item = uuid ? (this.#docs.get(uuid) ?? fromUuidSync(uuid, { strict: false })) : null;
      return {
        uuid,
        quantity,
        img: item?.img,
        choice: choice ? { key: choice.key, label: choiceName(choice.choose) } : null,
        name: item?.name ?? (choice ? "" : uuid),
        price: item?.system?.price ? t(CYPHER.prices[item.system.price]) : ""
      };
    };
    const equipment = this.#equipment.map(grantContext);
    const poolPicks = this.#poolPicks(shown);
    if (poolPicks.some(({ options }) => !options.some(option => option.checked))) warnings.push("edgeChoice");
    if (this.#equipment.some(entry => entry.choice && !entry.uuid)) {
      warnings.push("bundleChoice");
    }
    const typeWeapons = this.#typeWeapons;
    let weapon = null;
    if (typeWeapons.length) {
      const { bundleWeapons, weaponChoices } = this.#item("type").system;
      weapon = {
        route: this.#weaponRoute,
        // The radios only when there is something to choose between.
        hasBundle: bundleWeapons.length > 0 && weaponChoices > 0,
        entries: typeWeapons.map(grantContext)
      };
      if (typeWeapons.some(entry => entry.choice && !entry.uuid)) warnings.push("weaponChoice");
    }

    const powerShifts = this.#powerShiftsContext();
    const allWarnings = [
      ...warnings.map(key => ({
        text: t(`CYPHER.Creation.Warning.${key}`),
        step: WARNING_STEPS[key] ?? "sentence"
      })),
      ...(powerShifts?.warnings ?? []).map(text => ({ text, step: "pools" }))
    ];
    const pointsLeft = extraPointsLeft(this.#plan.extra);
    const started = {
      sentence: true,
      pools: true,
      // A Real World character may leave one blank for a weapon (see the hint there).
      skills: this.#plan.coreSkills[this.#plan.realWorld ? "some" : "every"](name => name.trim()),
      equipment: equipment.length > 0 || typeWeapons.length > 0
    };
    const backgrounds = bundleSource?.system.backgrounds ?? [];

    return Object.assign(context, {
      isFirst: step === STEPS[0],
      isLast: step === STEPS.at(-1),
      portrait: this.actor.img,
      steps: STEPS.map(id => ({
        ...context.tabs[id],
        done: !!started[id] && !allWarnings.some(warning => warning.step === id)
      })),
      more: {
        sentence: this.#more.sentence ?? this.#plan.realWorld,
        pools: this.#more.pools ?? !!weakness.stat,
        skills: this.#more.skills ?? !!(this.#plan.thirdSkill || this.#plan.inability)
      },
      plan: this.#plan,
      statOptions,
      slots,
      pools: Object.entries(CYPHER.stats).map(([stat, label]) => {
        const base = CYPHER.coreCharacter.pool;
        const bonus = bonuses.pools.reduce((sum, p) => sum + (p?.[stat] ?? 0), 0);
        const extra = this.#plan.extra[stat];
        const from = { base, sign: bonus < 0 ? "−" : "+", bonus: Math.abs(bonus) };
        return {
          stat,
          label,
          from: bonus ? t("CYPHER.Creator.PoolFrom", from) : String(base),
          extra,
          coins: Array.from({ length: extra }),
          total: totals[stat]
        };
      }),
      poolPicks,
      pointsLeft,
      noPoints: pointsLeft <= 0,
      coins: Array.from({ length: CYPHER.creation.extraPoints }, (_, index) => index < pointsLeft),
      // Offered only with the optional rule on; the Edge choices leave out the weak stat.
      weakness: getSetting("weakness")
        ? {
            ...weakness,
            edgeOptions: Object.fromEntries(
              Object.entries(statOptions).filter(([key]) => key !== weakness.stat)
            )
          }
        : null,
      powerShifts,
      grantedSkills: this.#grantedSkills,
      skillNames: (await browserEntries("skill")).map(entry => entry.name),
      equipment,
      weapon,
      manual: this.#plan.equipmentRoute === "manual",
      bundleNotes: bundleSource?.system.bundleNotes ?? "",
      equipmentLimits: Object.entries(CYPHER.creation.equipment).map(([price, most]) => ({
        label: t(CYPHER.prices[price]),
        most
      })),
      backgrounds,
      // One of the type's shows in the list only.
      ownBackground: backgrounds.includes(this.#plan.background) ? "" : this.#plan.background,
      sentence: this.#sentenceParts(),
      focusCount: t("CYPHER.Choice.Picked", { count: this.#plan.focusPicks.length, needed }),
      warnings: allWarnings
    });
  }

  /**
   * The Pools the sentence leaves to the player: where its Edge, points and Superheroics go. An Edge starts
   * unplaced; the others start on the first Pool they may go to.
   * @param {string[]} slots
   * @returns {Array<{path: string, label: string, options: object[]}>}
   */
  #poolPicks(slots) {
    const { stats } = CONFIG.CYPHER;
    return slots.flatMap(slot => {
      const system = this.#item(slot)?.system;
      if (!system) return [];
      const chosen = this.#choicesFor(slot);
      const pick = (path, label, value, offered = Object.keys(stats)) => ({
        path: `choices.${slot}.${path}`,
        label,
        options: [...offered].map(stat => ({ stat, label: t(stats[stat]), checked: stat === value }))
      });
      return [
        ...(chosen.superheroics
          ? [pick("superheroics", t("CYPHER.Choice.SuperheroicsPool"), chosen.superheroics)]
          : []),
        ...(system.poolChoices ?? []).flatMap(({ points, stats: offered, superheroics }, index) =>
          superheroics && chosen.superheroics
            ? []
            : [pick(`pools.${index}`, t("CYPHER.Choice.Pool", { points }), chosen.pools[index], offered)]
        ),
        ...chosen.edge.map((stat, index) => pick(`edge.${index}`, t("CYPHER.Creator.EdgeUp"), stat))
      ];
    });
  }

  /** The rank of the chosen type; 0 when it is not a superhero type (or in Real World mode). */
  get #rank() {
    return this.#plan.realWorld ? 0 : (this.#item("type")?.system.rank ?? 0);
  }

  /**
   * The Power shifts block of the Pools step, for a superhero type (p. 127–128): a stepper per category,
   * the targets, and warnings (never blocks) about the count and categories above 3.
   * @returns {object|null}
   */
  #powerShiftsContext() {
    const rank = this.#rank;
    if (!rank) return null;
    const { powerShifts, superhero } = CONFIG.CYPHER;
    const { shifts, targets } = this.#plan.superhero;
    const values = Object.fromEntries(Object.keys(powerShifts).map(key => [key, shifts[key] ?? 0]));
    const warnings = shiftWarnings(values, rank).map(({ key, data }) =>
      t(`CYPHER.Superhero.Warning.${key}`, {
        ...data,
        category: data.category ? t(powerShifts[data.category].label) : ""
      })
    );
    return {
      rank,
      count: t("CYPHER.Superhero.ShiftCount", {
        count: shiftTotal(values),
        expected: superhero.shiftsByRank[rank]
      }),
      rows: Object.entries(powerShifts).map(([key, { label, hint, special }]) => ({
        key,
        label,
        hint,
        special,
        value: values[key]
      })),
      targets,
      warnings
    };
  }

  /**
   * Add or take away a power shift in the wizard. More than 3 in a category is allowed with a warning.
   * @this {CharacterCreator}
   * @param {PointerEvent} _event
   * @param {HTMLElement} target
   */
  static async #onShift(_event, target) {
    const { category, delta } = target.dataset;
    const shifts = this.#plan.superhero.shifts;
    shifts[category] = Math.max((shifts[category] ?? 0) + Number(delta), 0);
    await this.render();
  }

  /**
   * The footer's buttons and the list of steps follow the step.
   * @override
   */
  changeTab(tab, group, options) {
    super.changeTab(tab, group, options);
    if (group === "steps") this.render({ parts: ["side", "footer"] });
  }

  /** @override */
  async _preparePartContext(partId, context, options) {
    context = await super._preparePartContext(partId, context, options);
    if (partId in (context.tabs ?? {})) context.tab = context.tabs[partId];
    return context;
  }

  /**
   * "I am a [descriptor] [species] [type] who [focus]" with what is chosen so far, the choices marked.
   * @returns {{text: string, strong?: boolean}[]}
   */
  #sentenceParts() {
    const { realWorld } = this.#plan;
    const strong = text => ({ text, strong: true });
    const name = slot => this.#item(slot)?.name;
    const descriptors = [name("descriptor"), this.#secondDescriptor ? name("descriptor2") : null].filter(
      Boolean
    );
    const words = [
      game.i18n.getListFormatter({ type: "conjunction" }).format(descriptors),
      name("species"),
      realWorld ? this.#plan.profession.trim() : name("type")
    ].filter(Boolean);
    if (!words.length) return [];
    const intro = /^[aeiou]/i.test(words[0]) ? "CYPHER.Sheet.SentenceAn" : "CYPHER.Sheet.SentenceA";
    const focus = realWorld ? null : name("focus");
    return [
      { text: t(intro) },
      ...words.map(strong),
      ...(focus ? [{ text: t("CYPHER.Sheet.Who") }, strong(focus)] : [])
    ];
  }

  /** @override */
  async _onFirstRender(context, options) {
    await super._onFirstRender(context, options);
    this.element.addEventListener("change", event => this.#onChange(event));
    // "toggle" doesn't bubble, so it is caught on the way down.
    this.element.addEventListener("toggle", event => this.#onToggle(event), true);
    this.element.addEventListener("dragover", event => event.preventDefault());
    this.element.addEventListener("drop", event => this.#onDrop(event));
  }

  /** @override */
  async _onRender(context, options) {
    await super._onRender(context, options);
    for (const combo of this.element.querySelectorAll(".skill-combo")) wireSkillCombo(combo);
  }

  /**
   * Remember which focus abilities and More options are open, since a render rebuilds them.
   * @param {ToggleEvent} event
   */
  #onToggle(event) {
    const { ability, more } = event.target.dataset ?? {};
    if (more) this.#more[more] = event.target.open;
    if (!ability) return;
    if (event.target.open) this.#openAbilities.add(ability);
    else this.#openAbilities.delete(ability);
  }

  /**
   * Inputs with `data-bind` write straight into the plan.
   * @param {Event} event
   */
  async #onChange(event) {
    const input = event.target;
    const path = input.dataset?.bind;
    if (!path) return;
    if (input.dataset.pick) {
      const picks = new Set(this.#plan.focusPicks);
      if (input.checked) picks.add(input.dataset.pick);
      else picks.delete(input.dataset.pick);
      this.#plan.focusPicks = [...picks];
    } else if (path === "realWorld") {
      // The bundle changes source with the mode, so choices made for the other bundle don't carry over.
      this.#plan.realWorld = input.checked;
      for (const slot of ["type", "focus"]) {
        this.#plan.bundleChoices = withoutSlotChoices(this.#plan.bundleChoices, slot);
      }
    } else {
      foundry.utils.setProperty(this.#plan, path, input.type === "checkbox" ? input.checked : input.value);
    }
    await this.render();
  }

  /**
   * Drop a sentence item on its slot, or an item on the equipment list.
   * @param {DragEvent} event
   */
  async #onDrop(event) {
    const data = foundry.applications.ux.TextEditor.implementation.getDragEventData(event);
    if (data?.type !== "Item" || !data.uuid) return;
    const slot = event.target.closest("[data-slot]")?.dataset.slot;
    if (slot) return this.#setSlot(slot, data.uuid);
    if (event.target.closest("[data-equipment-drop]")) {
      const item = await fromUuid(data.uuid);
      if (!item || !["equipment", "weapon", "armor", "artifact"].includes(item.type)) {
        return ui.notifications.warn(t("CYPHER.Picker.WrongType"));
      }
      this.#docs.set(item.uuid, item);
      this.#plan.equipment.push(item.uuid);
      await this.render();
    }
  }

  /* -------------------------------------------- */
  /*  Actions                                     */
  /* -------------------------------------------- */

  /**
   * @this {CharacterCreator}
   * @param {PointerEvent} _event
   * @param {HTMLElement} target
   */
  static async #onChooseSlot(_event, target) {
    const { slot } = target.dataset;
    const type = SLOTS[slot];
    const uuid = await CompendiumBrowser.choose({
      title: t("CYPHER.Creator.ChooseSlot", { slot: t(`CYPHER.Creator.Slot.${slot}`) }),
      category: categoryFor(type)
    });
    if (uuid) await this.#setSlot(slot, uuid);
  }

  /**
   * Pick the item for a bundle choice, among the items that answer its filter.
   * @this {CharacterCreator}
   * @param {PointerEvent} _event
   * @param {HTMLElement} target
   */
  static async #onChooseBundleItem(_event, target) {
    const { key } = target.dataset;
    const entry = [...this.#equipment, ...this.#typeWeapons].find(e => e.choice?.key === key);
    if (!entry) return;
    const { choose } = entry.choice;
    const uuid = await CompendiumBrowser.choose({
      title: choiceLabel(choose),
      category: categoryFor(choose.type),
      narrow: { filter: candidate => matchesChoice(candidate, choose) }
    });
    if (!uuid) return;
    const item = await fromUuid(uuid);
    if (!item || !matchesChoice(item, choose)) return ui.notifications.warn(t("CYPHER.Picker.WrongType"));
    this.#docs.set(uuid, item);
    this.#plan.bundleChoices[key] = uuid;
    await this.render();
  }

  /**
   * @this {CharacterCreator}
   * @param {PointerEvent} _event
   * @param {HTMLElement} target
   */
  static async #onClearSlot(_event, target) {
    await this.#setSlot(target.dataset.slot, null);
  }

  /**
   * Move one of the 6 extra points into or out of a Pool.
   * @this {CharacterCreator}
   * @param {PointerEvent} _event
   * @param {HTMLElement} target
   */
  static async #onExtraPoint(_event, target) {
    const { stat } = target.dataset;
    const delta = Number(target.dataset.delta);
    this.#plan.extra[stat] = Math.max(this.#plan.extra[stat] + delta, 0);
    await this.render();
  }

  /**
   * @this {CharacterCreator}
   * @param {PointerEvent} _event
   * @param {HTMLElement} target
   */
  static async #onRemoveEquipment(_event, target) {
    this.#plan.equipment.splice(Number(target.dataset.index), 1);
    await this.render();
  }

  /**
   * Go to the next or previous step, or to the one a warning is about.
   * @this {CharacterCreator}
   * @param {PointerEvent} _event
   * @param {HTMLElement} target
   */
  static async #onStep(_event, target) {
    const { to, delta } = target.dataset;
    if (to) return this.changeTab(to, "steps");
    const index = STEPS.indexOf(this.tabGroups.steps ?? "sentence") + Number(delta);
    this.changeTab(STEPS[Math.min(Math.max(index, 0), STEPS.length - 1)], "steps");
  }

  /**
   * Build the character, warnings or not.
   * @this {CharacterCreator}
   */
  static async #onCreate() {
    const sentence = this.#activeSlots
      .map(slot => ({ item: this.#item(slot), choices: this.#choicesFor(slot) }))
      .filter(entry => entry.item);
    for (const { choices } of sentence) choices.edge = choices.edge.filter(Boolean);
    const { realWorld } = this.#plan;
    await this.actor.applyCreation({
      name: this.#plan.name,
      profession: realWorld ? this.#plan.profession : "",
      professionSkill: realWorld ? this.#plan.professionSkill : "",
      woundBonus: this.#actionWounds,
      extra: this.#plan.extra,
      weakness: this.#weakness,
      sentence,
      coreSkills: this.#plan.coreSkills,
      thirdSkill: this.#plan.thirdSkill,
      inability: this.#plan.inability,
      equipment: [...this.#equipment, ...this.#typeWeapons]
        .filter(entry => entry.uuid)
        .map(({ uuid, quantity }) => ({ uuid, quantity })),
      background: this.#plan.background,
      superhero: this.#rank ? this.#plan.superhero : null
    });
    await this.close();
    this.actor.sheet.render({ force: true });
  }
}

/**
 * A skill field with its own suggestion list: it opens under the field, scrolls inside the window
 * and narrows as the player types. Any other name can still be typed.
 * @param {HTMLElement} combo  A `.skill-combo` with an input and a `.skill-options` list.
 */
function wireSkillCombo(combo) {
  const input = combo.querySelector("input");
  const list = combo.querySelector(".skill-options");
  const options = [...list.querySelectorAll("[data-value]")];
  const empty = list.querySelector("[data-empty]");
  let active = -1;
  const visible = () => options.filter(option => !option.hidden);
  const mark = index => {
    const shown = visible();
    active = shown.length ? (index + shown.length) % shown.length : -1;
    shown.forEach((option, i) => option.classList.toggle("active", i === active));
    shown[active]?.scrollIntoView({ block: "nearest" });
  };
  const filter = () => {
    const query = input.value.trim().toLowerCase();
    for (const option of options)
      option.hidden = !!query && !option.dataset.value.toLowerCase().includes(query);
    empty.hidden = visible().length > 0;
    mark(-1);
  };
  const open = show => {
    list.hidden = !show;
    input.setAttribute("aria-expanded", String(show));
  };
  const pick = option => {
    input.value = option.dataset.value;
    open(false);
    input.dispatchEvent(new Event("change", { bubbles: true }));
  };
  input.addEventListener("focus", () => {
    // Opened on focus, the whole list shows: what is already written only marks where it is.
    for (const option of options) option.hidden = false;
    empty.hidden = true;
    open(true);
    const current = options.findIndex(option => option.dataset.value === input.value);
    if (current >= 0) mark(current);
  });
  input.addEventListener("input", () => {
    open(true);
    filter();
  });
  input.addEventListener("blur", () => open(false));
  input.addEventListener("keydown", event => {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      open(true);
      mark(active + (event.key === "ArrowDown" ? 1 : -1));
    } else if (event.key === "Enter" && !list.hidden && active >= 0) {
      event.preventDefault();
      pick(visible()[active]);
    } else if (event.key === "Escape" && !list.hidden) {
      event.stopPropagation();
      open(false);
    }
  });
  // mousedown, not click: the field keeps the focus, so blur doesn't close the list first.
  list.addEventListener("mousedown", event => {
    const option = event.target.closest("[data-value]");
    event.preventDefault();
    if (option) pick(option);
  });
}
