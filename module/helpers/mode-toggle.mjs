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
 * Give a sheet the Play / Edit switch, where its user may change modes. It slides among the window
 * controls, which a render never replaces.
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
