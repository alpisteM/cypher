import { fitsGenre } from "../rules/content.mjs";
import { getSetting } from "../settings.mjs";
import CypherItemSheet from "./sheets/item-sheet.mjs";

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;

/**
 * @typedef {object} PickerEntry
 * @property {string} uuid
 * @property {string} name
 * @property {string} [img]
 * @property {string} [hint]   Short text after the name (e.g. the tier or the compendium).
 * @property {boolean} [outOfGenre]  The item does not fit the world's genre (hidden unless the GM
 *                                   shows every genre).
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
  "flags.cypher.realWorldData"
];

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
      hint: game.i18n.localize("DOCUMENT.Items"),
      outOfGenre: !fitsGenre(item.system.genres, genre)
    }));
  for (const pack of contentPacks()) {
    const index = await pack.getIndex({ fields: ["type", ...INDEX_FIELDS] });
    for (const entry of index) {
      if (entry.type !== type || isRealWorldData(entry) || !filter(entry)) continue;
      entries.push({
        uuid: entry.uuid,
        name: entry.name,
        img: entry.img,
        hint: pack.title,
        outOfGenre: !fitsGenre(foundry.utils.getProperty(entry, "system.genres"), genre)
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
   * @param {(uuid: string|null) => void} options.resolve
   */
  constructor({ entries, type, resolve, ...options }) {
    super(options);
    this.#entries = entries;
    this.#type = type;
    this.#resolve = resolve;
  }

  /** @type {PickerEntry[]} */
  #entries;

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
    position: { width: 840, height: 420 },
    window: { resizable: true, icon: "fa-solid fa-list" },
    actions: {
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
   * @returns {Promise<string|null>}  The chosen UUID, or null if closed.
   */
  static pick({ title, entries, type }) {
    return new Promise(resolve => {
      new this({ entries, type, resolve, window: { title } }).render({ force: true });
    });
  }

  /** @override */
  async _prepareContext(options) {
    const context = await super._prepareContext(options);
    const selected = this.#selected ? await fromUuid(this.#selected) : null;
    const showAll = this.#showAll || getSetting("showAllGenres");
    const entries = this.#entries.filter(entry => showAll || !entry.outOfGenre);
    return Object.assign(context, {
      filter: this.#filter,
      entries: entries.map(entry => ({ ...entry, active: entry.uuid === this.#selected })),
      isGM: game.user.isGM,
      showAll: this.#showAll,
      hidden: this.#entries.length - entries.length,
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
    this.#applyFilter(htmlElement);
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
