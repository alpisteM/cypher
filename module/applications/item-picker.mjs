import { fitsGenre } from "../rules/content.mjs";
import {
  entryFacets,
  filterShown,
  passesFilters,
  setFilter,
  sourceFilter,
  usefulFilters
} from "../rules/picker-filters.mjs";
import { getSetting } from "../settings.mjs";
import CypherItemSheet from "./sheets/item-sheet.mjs";

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;

/**
 * @typedef {object} PickerEntry
 * @property {string} uuid
 * @property {string} name
 * @property {string} [img]
 * @property {string} [hint]   Short text after the name (e.g. the tier).
 * @property {string} [sourceLabel]    Name of the world or compendium in the Source filter.
 * @property {string} [sourceTooltip]  Tooltip of the world or compendium icon after the name.
 * @property {boolean} [outOfGenre]  The item does not fit the world's genre (hidden unless the GM
 *                                   shows every genre).
 * @property {Record<string, string|boolean>} [facets]  Values the picker's filters read.
 */

/**
 * Index fields read from Item compendia, so lists can be filtered without loading documents.
 */
const INDEX_FIELDS = [
  "system.tier",
  "system.origin",
  "system.genreList",
  "system.genres",
  "system.weight",
  "system.families",
  "system.kind",
  "system.powerLevel",
  "system.powerBoost",
  "system.nonstandard",
  "flags.cypher.realWorldData"
];

/** Localized-key options from a config map whose values are labels or {label} objects. */
const configOptions = map =>
  Object.entries(map).map(([value, entry]) => ({ value, label: entry.label ?? entry }));

/**
 * Filters for choosing a cypher: kind, a manifest cypher's power level, and the book's flags.
 * @returns {import("../rules/picker-filters.mjs").PickerFilter[]}
 */
export function cypherFilters() {
  const { CYPHER } = CONFIG;
  const field = name => `CYPHER.Item.Cypher.FIELDS.${name}.label`;
  return [
    { key: "kind", label: field("kind"), options: configOptions(CYPHER.cypherKinds) },
    {
      key: "powerLevel",
      label: field("powerLevel"),
      when: { kind: "manifest" },
      options: configOptions(CYPHER.cypherPowerLevels)
    },
    { key: "nonstandard", label: field("nonstandard"), mode: "toggle" },
    { key: "powerBoost", label: field("powerBoost"), mode: "toggle" }
  ];
}

/**
 * Filters for choosing a physical item: its type and, for weapons and armor, its weight.
 * @param {string[]} types
 * @returns {import("../rules/picker-filters.mjs").PickerFilter[]}
 */
export function physicalFilters(types) {
  return [
    {
      key: "type",
      label: "CYPHER.Picker.ItemType",
      options: types.map(value => ({ value, label: CONFIG.Item.typeLabels[value] ?? value }))
    },
    {
      key: "weight",
      label: "CYPHER.Item.Weapon.FIELDS.weight.label",
      when: { type: ["weapon", "armor"] },
      options: configOptions(CONFIG.CYPHER.weaponWeights)
    }
  ];
}

/** Whether an index entry or Item is the Real-World Character data document, not a real type. */
const isRealWorldData = entry => !!foundry.utils.getProperty(entry, "flags.cypher.realWorldData");

/**
 * Item compendia that feed the pickers: visible ones the GM has not switched off in the content
 * sources setting.
 * @returns {CompendiumCollection[]}
 */
export function contentPacks() {
  const disabled = new Set(getSetting("disabledSources"));
  return game.packs.filter(p => p.documentName === "Item" && p.visible && !disabled.has(p.collection));
}

/**
 * Every Item of a type in the world and in the enabled Item compendia, without importing anything.
 * Each entry says whether it fits the world's genre.
 * @param {string} type                      Item type.
 * @param {(entry: object) => boolean} [filter]  Test on the index entry (or world item).
 * @returns {Promise<PickerEntry[]>}
 */
export async function itemCandidates(type, filter = () => true) {
  const genre = getSetting("genre");
  const entries = game.items
    .filter(item => item.type === type && !isRealWorldData(item) && filter(item))
    .map(item => ({
      uuid: item.uuid,
      name: item.name,
      img: item.img,
      sourceLabel: game.i18n.localize("CYPHER.Picker.WorldItems"),
      sourceTooltip: game.i18n.localize("CYPHER.Picker.WorldItems"),
      outOfGenre: !fitsGenre(item.system.genres, genre),
      facets: entryFacets(item, "world")
    }));
  for (const pack of contentPacks()) {
    const index = await pack.getIndex({ fields: ["type", ...INDEX_FIELDS] });
    for (const entry of index) {
      if (entry.type !== type || isRealWorldData(entry) || !filter(entry)) continue;
      entries.push({
        uuid: entry.uuid,
        name: entry.name,
        img: entry.img,
        sourceLabel: pack.title,
        sourceTooltip: game.i18n.format("CYPHER.Picker.FromCompendium", { name: pack.title }),
        outOfGenre: !fitsGenre(foundry.utils.getProperty(entry, "system.genres"), genre),
        facets: entryFacets(entry, pack.collection)
      });
    }
  }
  return entries.sort((a, b) => a.name.localeCompare(b.name));
}

/**
 * The Real-World Character data document (equipment bundle and backgrounds), from the enabled
 * compendia; null when no compendium holds it.
 * @returns {Promise<Item|null>}
 */
export async function realWorldData() {
  for (const pack of contentPacks()) {
    const index = await pack.getIndex({ fields: ["type", ...INDEX_FIELDS] });
    const entry = index.find(isRealWorldData);
    if (entry) return pack.getDocument(entry._id);
  }
  return null;
}

/**
 * Genre abilities that fit the world's genre setting: the lists of CYPHER.genres[genre].abilities,
 * or every list when the genre names none.
 * @returns {Promise<PickerEntry[]>}
 */
export function genreAbilityCandidates() {
  const lists = CONFIG.CYPHER.genres[getSetting("genre")]?.abilities;
  return itemCandidates(
    "ability",
    entry =>
      foundry.utils.getProperty(entry, "system.origin") === "genre" &&
      (!lists?.length || lists.includes(foundry.utils.getProperty(entry, "system.genreList")))
  );
}

/**
 * A list of Items to choose from, with the description of the one clicked beside it. Items can also
 * be dropped on the window. Use ItemPicker.pick() to wait for the choice.
 */
export default class ItemPicker extends HandlebarsApplicationMixin(ApplicationV2) {
  /**
   * @param {object} options
   * @param {PickerEntry[]} options.entries
   * @param {string|string[]} [options.type]   Item type or types accepted when dropped.
   * @param {import("../rules/picker-filters.mjs").PickerFilter[]} [options.filters]
   * @param {(uuid: string|null) => void} options.resolve
   */
  constructor({ entries, type, filters = [], resolve, ...options }) {
    super(options);
    this.#entries = entries;
    this.#type = type;
    this.#resolve = resolve;
    const source = sourceFilter(entries, "CYPHER.Picker.Source");
    this.#filters = usefulFilters([source, ...filters], entries);
  }

  /** @type {PickerEntry[]} */
  #entries;

  /** Filters that can narrow this list. */
  #filters;

  /** Value chosen in each filter. */
  #filterState = {};

  /** @type {string|string[]|undefined} */
  #type;

  /** @type {(uuid: string|null) => void} */
  #resolve;

  /** UUID of the highlighted entry. */
  #selected = null;

  /** Text typed in the filter box. */
  #filter = "";

  /** The GM chose to see items of every genre. */
  #showAll = false;

  /** @override */
  static DEFAULT_OPTIONS = {
    classes: ["cypher", "themed", "theme-dark", "item-picker"],
    position: { width: 620, height: 680 },
    window: { resizable: true, icon: "fa-solid fa-list" },
    actions: {
      filter: ItemPicker.#onFilter,
      select: ItemPicker.#onSelect,
      choose: ItemPicker.#onChoose,
      openGrant: ItemPicker.#onOpenGrant
    }
  };

  /** @override */
  static PARTS = {
    list: { template: "systems/cypher/templates/apps/item-picker.hbs", scrollable: ["ol"] },
    detail: { template: "systems/cypher/templates/apps/item-picker-detail.hbs" }
  };

  /**
   * Open a picker and wait for the choice.
   * @param {object} options
   * @param {string} options.title
   * @param {PickerEntry[]} options.entries
   * @param {string|string[]} [options.type]   Item type or types accepted by drop.
   * @param {import("../rules/picker-filters.mjs").PickerFilter[]} [options.filters]  Besides the
   *        source filter every picker has.
   * @returns {Promise<string|null>}  The chosen UUID, or null if closed.
   */
  static pick({ title, entries, type, filters }) {
    return new Promise(resolve => {
      new this({ entries, type, filters, resolve, window: { title } }).render({ force: true });
    });
  }

  /** @override */
  async _prepareContext(options) {
    const context = await super._prepareContext(options);
    const selected = this.#selected ? await fromUuid(this.#selected) : null;
    const showAll = this.#showAll || getSetting("showAllGenres");
    const inGenre = this.#entries.filter(entry => showAll || !entry.outOfGenre);
    const state = this.#filterState;
    const entries = inGenre.filter(entry => passesFilters(entry.facets, this.#filters, state));
    return Object.assign(context, {
      filter: this.#filter,
      filters: this.#filterContext(),
      toggles: this.#filters
        .filter(filter => filter.mode === "toggle")
        .map(filter => ({ ...filter, active: !!state[filter.key] })),
      entries: entries.map(entry => ({ ...entry, active: entry.uuid === this.#selected })),
      noMatch: inGenre.length > 0,
      isGM: game.user.isGM,
      showAll: this.#showAll,
      hidden: this.#entries.length - inGenre.length,
      preview: selected ? await CypherItemSheet.playView(selected) : null
    });
  }

  /** @override */
  _attachPartListeners(partId, htmlElement, options) {
    super._attachPartListeners(partId, htmlElement, options);
    if (partId !== "list") return;
    const input = htmlElement.querySelector("input[name=filter]");
    input.addEventListener("input", () => {
      this.#filter = input.value;
      this.#applyFilter(htmlElement);
    });
    htmlElement.querySelector("input[name=showAll]")?.addEventListener("change", event => {
      this.#showAll = event.target.checked;
      this.render();
    });
    for (const select of htmlElement.querySelectorAll("select[data-filter]")) {
      select.addEventListener("change", () => this.#setFilter(select.dataset.filter, select.value));
    }
    this.#applyFilter(htmlElement);
  }

  /**
   * The button and drop-down groups shown under the current choices (toggles are listed apart).
   * @returns {object[]}
   */
  #filterContext() {
    const state = this.#filterState;
    return this.#filters
      .filter(filter => filter.mode !== "toggle" && filterShown(filter, state))
      .map(filter => ({
        ...filter,
        select: filter.mode === "select",
        value: state[filter.key] ?? "",
        options: filter.options.map(option => ({ ...option, active: state[filter.key] === option.value }))
      }))
      .map(filter => ({
        ...filter,
        topOptions: filter.options.filter(option => !option.compendium),
        compendiums: filter.options.filter(option => option.compendium)
      }));
  }

  /**
   * @param {string} key
   * @param {string|boolean} value  Empty or false clears it.
   */
  #setFilter(key, value) {
    this.#filterState = setFilter(this.#filters, this.#filterState, key, value);
    this.render({ parts: ["list"] });
  }

  /** @override */
  async _onFirstRender(context, options) {
    await super._onFirstRender(context, options);
    this.element.addEventListener("dragover", event => event.preventDefault());
    this.element.addEventListener("drop", event => this.#onDrop(event));
  }

  /**
   * Hide entries that don't match the filter text.
   * @param {HTMLElement} list  The list part.
   */
  #applyFilter(list) {
    const text = this.#filter.trim().toLowerCase();
    for (const li of list.querySelectorAll("[data-uuid]")) {
      li.hidden = !!text && !li.dataset.name.toLowerCase().includes(text);
    }
  }

  /**
   * A double click on an entry chooses it, like Choose. Bound on every render: a re-drawn list has
   * new entries.
   * @override
   */
  async _onRender(context, options) {
    await super._onRender(context, options);
    for (const entry of this.element.querySelectorAll("li[data-uuid]")) {
      if (entry.dataset.dblBound) continue;
      entry.dataset.dblBound = "true";
      entry.addEventListener("dblclick", () => {
        this.#selected = entry.dataset.uuid;
        ItemPicker.#onChoose.call(this);
      });
    }
  }

  /**
   * Choose a dropped Item.
   * @param {DragEvent} event
   */
  async #onDrop(event) {
    const data = foundry.applications.ux.TextEditor.implementation.getDragEventData(event);
    if (data?.type !== "Item" || !data.uuid) return;
    const item = await fromUuid(data.uuid);
    if (!item || (this.#type && ![this.#type].flat().includes(item.type))) {
      return ui.notifications.warn(game.i18n.localize("CYPHER.Picker.WrongType"));
    }
    this.#finish(item.uuid);
  }

  /**
   * @param {string|null} uuid
   */
  #finish(uuid) {
    this.#resolve?.(uuid);
    this.#resolve = null;
    this.close();
  }

  /** @override */
  _onClose(options) {
    super._onClose(options);
    this.#resolve?.(null);
    this.#resolve = null;
  }

  /**
   * Only the detail is drawn again, so the list keeps its scroll and the focused entry.
   * @this {ItemPicker}
   * @param {PointerEvent} _event
   * @param {HTMLElement} target
   */
  static async #onSelect(_event, target) {
    const entry = target.closest("[data-uuid]");
    this.#selected = entry.dataset.uuid;
    this.element.querySelector("li.active")?.classList.remove("active");
    entry.classList.add("active");
    await this.render({ parts: ["detail"] });
  }

  /**
   * A filter button: a choice (clicking the chosen one again clears it) or a toggle.
   * @this {ItemPicker}
   * @param {PointerEvent} _event
   * @param {HTMLElement} target
   */
  static #onFilter(_event, target) {
    const { filter: key, value } = target.dataset;
    if (value === undefined) return this.#setFilter(key, !this.#filterState[key]);
    this.#setFilter(key, this.#filterState[key] === value ? "" : value);
  }

  /**
   * @this {ItemPicker}
   */
  static #onChoose() {
    if (this.#selected) this.#finish(this.#selected);
  }

  /**
   * @this {ItemPicker}
   * @param {PointerEvent} _event
   * @param {HTMLElement} target
   */
  static async #onOpenGrant(_event, target) {
    const item = await fromUuid(target.dataset.uuid);
    item?.sheet.render(true);
  }
}
