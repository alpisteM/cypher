/**
 * The Play/Edit toggle Classic's vehicle and Party sheets keep in their title bar: a lock in
 * Play mode, a pen in Edit mode. The frame renders once, so the sheet refreshes the icon after each render.
 */

/** Class of the toggle button in the window header. */
const TOGGLE_CLASS = "sheet-mode-toggle";

/**
 * Add the toggle before the header's first control. It fires the sheet's `toggleMode` action.
 * @param {HTMLElement} frame  The frame from `_renderFrame`.
 * @returns {HTMLElement}  The same frame.
 */
function addModeToggle(frame) {
  const toggle = document.createElement("button");
  toggle.type = "button";
  toggle.className = `header-control icon fa-solid ${TOGGLE_CLASS}`;
  toggle.dataset.action = "toggleMode";
  frame.querySelector(".window-header .header-control")?.before(toggle);
  return frame;
}

/**
 * Show the current mode on the toggle.
 * @param {HTMLElement} element  The sheet's element.
 * @param {boolean} locked       In Play mode.
 */
function updateModeToggle(element, locked) {
  const toggle = element.querySelector(`.${TOGGLE_CLASS}`);
  if (!toggle) return;
  const label = game.i18n.localize(locked ? "CYPHER.Sheet.PlayMode" : "CYPHER.Sheet.EditMode");
  toggle.classList.toggle("fa-lock", locked);
  toggle.classList.toggle("fa-pen-to-square", !locked);
  toggle.setAttribute("aria-label", label);
  toggle.setAttribute("aria-pressed", String(!locked));
  toggle.dataset.tooltip = label;
}

/**
 * Give a sheet the toggle, where its user may switch modes.
 * @param {typeof BaseSheet} Sheet  A sheet built on `BaseSheetMixin`.
 */
export function ModeToggleMixin(Sheet) {
  return class extends Sheet {
    /** @inheritDoc */
    async _renderFrame(options) {
      const frame = await super._renderFrame(options);
      return this.canToggleMode ? addModeToggle(frame) : frame;
    }

    /** @inheritDoc */
    async _onRender(context, options) {
      await super._onRender(context, options);
      updateModeToggle(this.element, this.locked);
    }
  };
}

/**
 * Show the current mode on the window's Play / Edit switch.
 * @param {HTMLElement} [header]  The window's header.
 * @param {boolean} locked        In Play mode.
 */
function updateModeSwitch(header, locked) {
  const toggle = header?.querySelector(".mode-switch");
  if (!toggle) return;
  const label = game.i18n.localize(locked ? "CYPHER.Sheet.PlayMode" : "CYPHER.Sheet.EditMode");
  toggle.classList.toggle("editing", !locked);
  toggle.setAttribute("aria-pressed", String(!locked));
  toggle.setAttribute("aria-label", label);
  toggle.dataset.tooltip = label;
  toggle.querySelector("i").className = `fa-solid ${locked ? "fa-lock" : "fa-pen"}`;
}

/**
 * The character, NPC and item sheets' version: a sliding switch among the window controls, which a render
 * never replaces.
 * @param {typeof BaseSheet} Sheet  A sheet built on `BaseSheetMixin`.
 */
export function ModeSwitchMixin(Sheet) {
  return class extends Sheet {
    /** @inheritDoc */
    async _renderFrame(options) {
      const frame = await super._renderFrame(options);
      if (this.canToggleMode) {
        const toggle = document.createElement("button");
        toggle.type = "button";
        toggle.className = "mode-switch";
        toggle.dataset.action = "toggleMode";
        toggle.innerHTML = '<span class="mode-switch-knob"><i class="fa-solid fa-lock" inert></i></span>';
        this.window.controls.before(toggle);
      }
      return frame;
    }

    /** @inheritDoc */
    async _onRender(context, options) {
      await super._onRender(context, options);
      updateModeSwitch(this.window.header, this.locked);
    }
  };
}
