import KeyboardMixin from "../helpers/a11y.mjs";
import { BROWSER_CATEGORIES, categoryFilters } from "../rules/browser-categories.mjs";
import { missingAllowed, narrowEntries } from "../rules/browser-narrow.mjs";
import {
  filterShown,
  passesFilters,
  setFilter,
  sourceFilter,
  usefulFilters
} from "../rules/picker-filters.mjs";
import { getSetting } from "../settings.mjs";
import { browserEntries, entriesFromUuids } from "./browser-data.mjs";
import ContentSourcesConfig from "./content-sources.mjs";
import { WINDOW } from "./dialogs.mjs";
import { watchFlowcharts } from "./flowchart.mjs";
import CypherItemSheet from "./sheets/item-sheet.mjs";

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;

/**
 * What the free browser remembers between openings on this client: the tab, and the filters and search
 * of each tab. Choose mode never reads or writes it.
 */
const memory = { category: BROWSER_CATEGORIES[0].key, filters: {}, search: {} };

/**
 * Every Item the user can see, by category, with filters, search, a preview and drag. In choose mode
 * (CompendiumBrowser.choose) the category is locked, the caller may narrow the list, and the window
 * resolves the chosen UUID.
 */
export default class CompendiumBrowser extends KeyboardMixin(HandlebarsApplicationMixin(ApplicationV2)) {
  /**
   * @param {object} options
   * @param {"free"|"choose"} [options.mode="free"]
   * @param {string|string[]} [options.category]  Category key; in choose mode the category or the
   *        categories the window is locked to (tabs show only when there are several).
   * @param {import("../rules/browser-narrow.mjs").BrowserNarrowing} [options.narrow]  Choose mode only.
   * @param {(uuid: string|null) => void} [options.resolve]  Choose mode only.
   */
  constructor({ mode = "free", category, narrow, resolve, ...options } = {}) {
    super(options);
    this.#mode = mode;
    this.#narrow = narrow;
    this.#resolve = resolve;
    if (this.#choosing) {
      this.#allowed = [category].flat();
      this.#category = this.#allowed[0];
    } else {
      this.#category = category ?? memory.category;
      this.#filterState = memory.filters;
      this.#search = memory.search;
    }
  }

  /** The one free browser of this client. */
  static #instance = null;

  /** @type {"free"|"choose"} */
  #mode;

  /** @type {import("../rules/browser-narrow.mjs").BrowserNarrowing|undefined} */
  #narrow;

  /** @type {((uuid: string|null) => void)|null|undefined} */
  #resolve;

  /** Shown category key. */
  #category;

  /** Category keys a choose-mode window may show (all of them in free mode). @type {string[]|null} */
  #allowed = null;

  /** Entries and filters loaded per category. @type {Map<string, {entries: object[], filters: object[]}>} */
  #loaded = new Map();

  /** Filter values per category. @type {Record<string, Record<string, string|boolean>>} */
  #filterState = {};

  /** Search text per category. @type {Record<string, string>} */
  #search = {};

  /** UUID of the highlighted entry. */
  #selected = null;

  /** How the preview of a focus with a flowchart shows its abilities. @type {"list"|"flowchart"} */
  #abilityView = "list";

  /** Redraws the preview's flowchart lines when it changes size. */
  #flowchartObserver = null;

  /** The GM chose to see items of every genre. */
  #showAll = false;

  /** Hook id of the Content Sources watcher. */
  #settingHook = null;

  get #choosing() {
    return this.#mode === "choose";
  }

  /** @override */
  static DEFAULT_OPTIONS = {
    classes: [...WINDOW, "frameless", "compendium-browser"],
    position: { width: 900, height: 640 },
    window: { title: "CYPHER.Browser.Title", resizable: true, icon: "fa-solid fa-book-open" },
    actions: {
      category: CompendiumBrowser.#onCategory,
      clearFilters: CompendiumBrowser.#onClearFilters,
      select: CompendiumBrowser.#onSelect,
      choose: CompendiumBrowser.#onChoose,
      configureSources: CompendiumBrowser.#onConfigureSources,
      openGrant: CompendiumBrowser.#onOpenGrant,
      toggleFlowchart: CompendiumBrowser.#onToggleFlowchart
    }
  };

  /** @override */
  static PARTS = {
    head: { template: "systems/cypher/templates/apps/browser/head.hbs" },
    tabs: { template: "systems/cypher/templates/apps/browser/tabs.hbs" },
    filters: { template: "systems/cypher/templates/apps/browser/filters.hbs" },
    list: { template: "systems/cypher/templates/apps/browser/list.hbs", scrollable: ["ol"] },
    detail: { template: "systems/cypher/templates/apps/browser/detail.hbs" },
    footer: { template: "systems/cypher/templates/apps/browser/footer.hbs" }
  };

  /**
   * Open the free browser, or bring it to the front.
   * @param {{category?: string}} [options]
   * @returns {CompendiumBrowser}
   */
  static open({ category } = {}) {
    const browser = (this.#instance ??= new this({ category }));
    if (category && category !== browser.#category) browser.#category = category;
    browser.render({ force: true });
    if (browser.rendered) browser.bringToFront();
    return browser;
  }

  /**
   * Open a browser locked on a category and wait for the choice.
   * @param {object} options
   * @param {string} options.title
   * @param {string|string[]} options.category  Category key, or several keys shown as tabs.
   * @param {import("../rules/browser-narrow.mjs").BrowserNarrowing} [options.narrow]
   * @returns {Promise<string|null>}  The chosen UUID, or null if closed.
   */
  static choose({ title, category, narrow }) {
    return new Promise(resolve => {
      new this({ mode: "choose", category, narrow, resolve, window: { title } }).render({ force: true });
    });
  }

  /** @override */
  _configureRenderParts(options) {
    const parts = super._configureRenderParts(options);
    if (this.#choosing && this.#allowed.length < 2) delete parts.tabs;
    if (!this.#choosing) delete parts.footer;
    return parts;
  }

  /** @override */
  async _renderFrame(options) {
    const frame = await super._renderFrame(options);
    if (game.user.isGM) {
      const label = game.i18n.localize("CYPHER.Browser.Sources");
      frame.querySelector('[data-action="close"]')?.insertAdjacentHTML(
        "beforebegin",
        `<button type="button" class="header-control icon fa-solid fa-gear" data-action="configureSources"
          data-tooltip="${label}" aria-label="${label}"></button>`
      );
    }
    return frame;
  }

  /**
   * The category's entries and filters, loaded on first use.
   * @param {string} category
   * @returns {Promise<{entries: object[], filters: object[]}>}
   */
  async #load(category) {
    if (!this.#loaded.has(category)) {
      let entries = await browserEntries(category);
      if (this.#choosing) {
        const missing = missingAllowed(entries, this.#narrow?.allow);
        if (missing.length) {
          entries = [...entries, ...(await entriesFromUuids(missing))].sort((x, y) =>
            x.name.localeCompare(y.name)
          );
        }
        entries = narrowEntries(entries, this.#narrow);
        // Entries the caller named one by one (a focus's abilities) are offered whatever their genre.
        if (this.#narrow?.allow) entries = entries.map(entry => ({ ...entry, outOfGenre: false }));
      }
      const source = sourceFilter(entries, "CYPHER.Picker.Source");
      const filters = usefulFilters([source, ...categoryFilters(category, CONFIG.CYPHER, entries)], entries);
      this.#loaded.set(category, { entries, filters });
    }
    return this.#loaded.get(category);
  }

  /** @override */
  async _prepareContext(options) {
    const context = await super._prepareContext(options);
    const category = this.#category;
    const { entries, filters } = await this.#load(category);
    const showAll = this.#showAll || getSetting("showAllGenres");
    const inGenre = entries.filter(entry => showAll || !entry.outOfGenre);
    const state = this.#filterState[category] ?? {};
    const shown = inGenre.filter(entry => passesFilters(entry.facets, filters, state));
    return Object.assign(context, {
      title: this.title,
      choosing: this.#choosing,
      categories: BROWSER_CATEGORIES.filter(({ key }) => !this.#allowed || this.#allowed.includes(key)).map(
        ({ key }) => ({
          key,
          label: `CYPHER.Browser.Category.${key}`,
          active: key === category
        })
      ),
      search: this.#search[category] ?? "",
      filters: this.#filterContext(filters, state),
      toggles: filters
        .filter(filter => filter.mode === "toggle")
        .map(filter => ({ ...filter, active: !!state[filter.key] })),
      entries: shown.map(entry => ({ ...entry, active: entry.uuid === this.#selected })),
      filtered: filters.some(filter => filterShown(filter, state) && state[filter.key]),
      noMatch: inGenre.length > 0,
      isGM: game.user.isGM,
      showAll: this.#showAll,
      hidden: entries.length - inGenre.length
    });
  }

  /** @override */
  async _preparePartContext(partId, context, options) {
    context = await super._preparePartContext(partId, context, options);
    if (partId === "detail") {
      const selected = this.#selected ? await fromUuid(this.#selected) : null;
      context.preview = selected
        ? await CypherItemSheet.playView(selected, { abilityView: this.#abilityView })
        : null;
    }
    if (partId === "footer") {
      context.preview = this.#selected ? { name: (await fromUuid(this.#selected))?.name } : null;
    }
    return context;
  }

  /**
   * The drop-downs shown under the current choices (toggles are listed apart).
   * @param {object[]} filters
   * @param {Record<string, string|boolean>} state
   * @returns {object[]}
   */
  #filterContext(filters, state) {
    return filters
      .filter(filter => filter.mode !== "toggle" && filterShown(filter, state))
      .map(filter => {
        const options = filter.options.map(option => ({
          ...option,
          active: state[filter.key] === option.value
        }));
        return {
          ...filter,
          value: state[filter.key] ?? "",
          options,
          topOptions: options.filter(option => !option.compendium),
          compendiums: options.filter(option => option.compendium)
        };
      });
  }

  /** @override */
  _attachPartListeners(partId, htmlElement, options) {
    super._attachPartListeners(partId, htmlElement, options);
    if (partId === "filters") {
      htmlElement.querySelector("input[name=showAll]")?.addEventListener("change", event => {
        this.#showAll = event.target.checked;
        this.render({ parts: ["filters", "list"] });
      });
      for (const input of htmlElement.querySelectorAll("[data-filter]")) {
        input.addEventListener("change", () =>
          this.#setFilter(input.dataset.filter, input.type === "checkbox" ? input.checked : input.value)
        );
      }
    }
    if (partId === "head") {
      const input = htmlElement.querySelector("input[name=search]");
      input.addEventListener("input", () => {
        this.#search[this.#category] = input.value;
        this.#applySearch(this.element.querySelector(".browser-list"));
      });
    }
    if (partId === "list") {
      this.#applySearch(htmlElement);
      for (const entry of htmlElement.querySelectorAll("li[data-uuid]")) {
        entry.addEventListener("dblclick", () => this.#onDoubleClick(entry.dataset.uuid));
        entry.addEventListener("dragstart", event => {
          event.dataTransfer.setData(
            "text/plain",
            JSON.stringify({ type: "Item", uuid: entry.dataset.uuid })
          );
        });
      }
    }
  }

  /** @override */
  async _onFirstRender(context, options) {
    await super._onFirstRender(context, options);
    this.#settingHook = Hooks.on("updateSetting", setting => {
      if (setting.key !== "cypher.disabledSources") return;
      this.#loaded.clear();
      this.render();
    });
    if (!this.#choosing) return;
    this.element.addEventListener("dragover", event => event.preventDefault());
    this.element.addEventListener("drop", event => this.#onDrop(event));
  }

  /**
   * Hide entries whose name doesn't contain the search text.
   * @param {HTMLElement} list  The list part.
   */
  #applySearch(list) {
    const text = (this.#search[this.#category] ?? "").trim().toLowerCase();
    for (const li of list.querySelectorAll("li[data-uuid]")) {
      li.hidden = !!text && !li.dataset.name.toLowerCase().includes(text);
    }
  }

  /**
   * @param {string} key
   * @param {string|boolean} value  Empty or false clears it.
   */
  async #setFilter(key, value) {
    const { filters } = await this.#load(this.#category);
    this.#filterState[this.#category] = setFilter(
      filters,
      this.#filterState[this.#category] ?? {},
      key,
      value
    );
    this.render({ parts: ["filters", "list"] });
  }

  /**
   * A double click chooses in choose mode and opens the item's sheet otherwise.
   * @param {string} uuid
   */
  async #onDoubleClick(uuid) {
    if (this.#choosing) return this.#finish(uuid);
    const item = await fromUuid(uuid);
    item?.sheet.render(true);
  }

  /**
   * Choose a dropped Item of one of the allowed categories' types.
   * @param {DragEvent} event
   */
  async #onDrop(event) {
    const data = foundry.applications.ux.TextEditor.implementation.getDragEventData(event);
    if (data?.type !== "Item" || !data.uuid) return;
    const item = await fromUuid(data.uuid);
    const types = BROWSER_CATEGORIES.filter(category => this.#allowed.includes(category.key)).flatMap(
      category => category.types
    );
    const narrowed = item && narrowEntries([{ uuid: item.uuid, name: item.name, raw: item }], this.#narrow);
    if (!item || !types.includes(item.type) || !narrowed.length) {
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
  async _onRender(context, options) {
    await super._onRender(context, options);
    this.element.dataset.category = this.#category;
    this.#flowchartObserver?.disconnect();
    this.#flowchartObserver = watchFlowcharts(this.element);
  }

  /** @override */
  _onClose(options) {
    super._onClose(options);
    this.#flowchartObserver?.disconnect();
    this.#flowchartObserver = null;
    if (this.#settingHook !== null) Hooks.off("updateSetting", this.#settingHook);
    this.#settingHook = null;
    if (this.#choosing) {
      this.#resolve?.(null);
      this.#resolve = null;
    } else {
      memory.category = this.#category;
      if (CompendiumBrowser.#instance === this) CompendiumBrowser.#instance = null;
    }
  }

  /**
   * @this {CompendiumBrowser}
   * @param {PointerEvent} _event
   * @param {HTMLElement} target
   */
  static async #onCategory(_event, target) {
    if (target.dataset.category === this.#category) return;
    this.#category = target.dataset.category;
    if (!this.#choosing) memory.category = this.#category;
    this.#selected = null;
    await this.render();
  }

  /**
   * Only the detail and footer are drawn again, so the list keeps its scroll and the focused entry.
   * @this {CompendiumBrowser}
   * @param {PointerEvent} _event
   * @param {HTMLElement} target
   */
  static async #onSelect(_event, target) {
    const entry = target.closest("[data-uuid]");
    this.#selected = entry.dataset.uuid;
    this.element.querySelector("li.active")?.classList.remove("active");
    entry.classList.add("active");
    await this.render({ parts: this.#choosing ? ["detail", "footer"] : ["detail"] });
  }

  /**
   * @this {CompendiumBrowser}
   */
  static #onClearFilters() {
    this.#filterState[this.#category] = {};
    this.render({ parts: ["filters", "list"] });
  }

  /**
   * @this {CompendiumBrowser}
   */
  static #onChoose() {
    if (this.#selected) this.#finish(this.#selected);
  }

  /**
   * Open an item the preview lists (a type's or focus's grants).
   * @this {CompendiumBrowser}
   * @param {PointerEvent} _event
   * @param {HTMLElement} target
   */
  static async #onOpenGrant(_event, target) {
    const item = await fromUuid(target.dataset.uuid);
    item?.sheet.render(true);
  }

  /**
   * Switch the previewed focus's abilities between the list and the flowchart.
   * @this {CompendiumBrowser}
   */
  static #onToggleFlowchart() {
    this.#abilityView = this.#abilityView === "list" ? "flowchart" : "list";
    this.render({ parts: ["detail"] });
  }

  /**
   * @this {CompendiumBrowser}
   */
  static #onConfigureSources() {
    new ContentSourcesConfig().render({ force: true });
  }
}
