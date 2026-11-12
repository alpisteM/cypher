/**
 * The Play/Edit toggle the item, NPC and vehicle sheets keep in their title bar: a lock in Play mode,
 * a pen in Edit mode. The frame renders once, so the sheet refreshes the icon after each render.
 */

/** Class of the toggle button in the window header. */
const TOGGLE_CLASS = "sheet-mode-toggle";

/**
 * Add the toggle before the header's first control. It fires the sheet's `toggleMode` action.
 * @param {HTMLElement} frame  The frame from `_renderFrame`.
 * @returns {HTMLElement}  The same frame.
 */
export function addModeToggle(frame) {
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
export function updateModeToggle(element, locked) {
  const toggle = element.querySelector(`.${TOGGLE_CLASS}`);
  if (!toggle) return;
  const label = game.i18n.localize(locked ? "CYPHER.Sheet.PlayMode" : "CYPHER.Sheet.EditMode");
  toggle.classList.toggle("fa-lock", locked);
  toggle.classList.toggle("fa-pen-to-square", !locked);
  toggle.setAttribute("aria-label", label);
  toggle.setAttribute("aria-pressed", String(!locked));
  toggle.dataset.tooltip = label;
}
