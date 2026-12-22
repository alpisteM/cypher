/**
 * What the sheets of Classic, the system's own set, have in common. Each Classic sheet is a view on a
 * base sheet (`base/`): the CSS classes, size, templates and tabs are all here and in its file.
 */

/** Folder with this system's templates. */
export const TEMPLATES = "systems/cypher/templates";

/** "themed" makes DocumentSheet skip its own theme class; "theme-dark" forces dark. */
export const CLASSES = ["cypher", "themed", "theme-dark", "frameless"];

/** Window options of the character, NPC and vehicle sheets. */
export const ACTOR_WINDOW = {
  resizable: true,
  contentClasses: ["standard-form"],
  controls: [{ icon: "fa-solid fa-palette", label: "CYPHER.Setting.SheetTheme.Name", action: "chooseTheme" }]
};

/**
 * Animate a gauge from the fill it had before a render, which replaced it: jump back without a
 * transition, then let the CSS transition run to the new fill.
 * @param {HTMLElement} gauge  An element filled by `--cy-pct`.
 * @param {string|null} [previous]
 * @returns {string}  The fill now, to pass next time.
 */
export function animateFill(gauge, previous) {
  const target = gauge.style.getPropertyValue("--cy-pct");
  if (previous && previous !== target) {
    gauge.style.transition = "none";
    gauge.style.setProperty("--cy-pct", previous);
    gauge.getBoundingClientRect();
    gauge.style.removeProperty("transition");
    gauge.style.setProperty("--cy-pct", target);
  }
  return target;
}
