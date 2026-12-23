import { bindKeyboardClicks } from "../../../helpers/a11y.mjs";

const { HandlebarsApplicationMixin } = foundry.applications.api;

/** Buttons that change nothing: tabs, an item's description, a granted item, the flowchart or its list. */
const SHOWING = [
  '[role="tab"]',
  ...["toggleDescription", "openGrant", "toggleFlowchart"].map(action => `[data-action="${action}"]`)
]
  .map(selector => `button${selector}`)
  .join(", ");

/**
 * What every sheet of this system shares, whatever it looks like: Play and Edit mode, the context of
 * each template part, tabs and keyboard clicks. The base sheets built on it hold data and actions only:
 * no CSS class, no template, no size. A set of sheets extends them and brings its own (`contract.mjs`
 * lists what its templates must offer).
 * @param {typeof DocumentSheetV2} DocumentSheet
 */
export default function BaseSheetMixin(DocumentSheet) {
  return class BaseSheet extends HandlebarsApplicationMixin(DocumentSheet) {
    /** @override */
    static DEFAULT_OPTIONS = {
      actions: { toggleMode: BaseSheet.#onToggleMode }
    };

    /**
     * Context sections each part of a set needs, by part id, e.g. `{ main: ["abilities", "skills"] }`.
     * A part not listed gets the section with its own id, if there is one.
     * @type {Record<string, string[]>}
     */
    static SECTIONS = {};

    /**
     * Play mode reads and uses the document; Edit mode shows its fields.
     * @type {"play"|"edit"|null}
     * @protected
     */
    _mode = null;

    /**
     * The mode a sheet opens in.
     * @returns {"play"|"edit"}
     * @protected
     */
    _initialMode() {
      return "play";
    }

    /** Whether this user can switch to Edit mode. */
    get canToggleMode() {
      return this.isEditable;
    }

    /** In Play mode, or a user who can't edit. */
    get locked() {
      return !this.canToggleMode || this._mode === "play";
    }

    /** The effects list offers only its switch while locked. */
    get effectsLocked() {
      return this.locked;
    }

    /** @inheritDoc */
    _configureRenderOptions(options) {
      super._configureRenderOptions(options);
      if (options.editing) this._mode = "edit";
      this._mode ??= this._initialMode();
    }

    /** @inheritDoc */
    async _preparePartContext(partId, context, options) {
      context = await super._preparePartContext(partId, context, options);
      if (context.tabs?.[partId]) context.tab = context.tabs[partId];
      for (const section of this.constructor.SECTIONS[partId] ?? [partId]) {
        await this._prepareSection(section, context);
      }
      return context;
    }

    /**
     * Add one section's data to the context of the part that shows it.
     * @param {string} _section
     * @param {object} _context  Changed in place.
     * @protected
     */
    async _prepareSection(_section, _context) {}

    /** @inheritDoc */
    async _onRender(context, options) {
      await super._onRender(context, options);
      bindKeyboardClicks(this.element);
    }

    /**
     * Foundry disables every button of a sheet its user can't edit. Those that only show stay on.
     * @inheritDoc
     */
    _toggleDisabled(disabled) {
      super._toggleDisabled(disabled);
      for (const button of this.element.querySelectorAll(SHOWING)) button.disabled = false;
    }

    /** @inheritDoc */
    changeTab(tab, group, options) {
      super.changeTab(tab, group, options);
      for (const button of this.element.querySelectorAll(`[role="tab"][data-group="${group}"]`)) {
        button.setAttribute("aria-selected", String(button.dataset.tab === tab));
      }
    }

    /**
     * Switch between Play and Edit mode.
     * @this {BaseSheet}
     */
    static async #onToggleMode() {
      this._mode = this._mode === "play" ? "edit" : "play";
      await this.render();
    }
  };
}
