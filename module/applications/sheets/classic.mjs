/**
 * What the sheets of Classic, the system's own set, have in common. Each Classic sheet is a view on a
 * base sheet (`base/`): the CSS classes, size, templates and tabs are all here and in its file.
 */

/** Folder with this system's templates. */
export const TEMPLATES = "systems/cypher/templates";

/** "themed" makes DocumentSheet skip its own theme class; "theme-dark" forces dark. */
export const CLASSES = ["cypher", "themed", "theme-dark", "frameless"];

/**
 * On the sheets redesigned with the shared look of `styles/base.css` ("The Classic look"): the character,
 * the NPC and the items so far.
 */
export const LOOK = "classic";

/** Window options of the character, NPC and vehicle sheets. */
export const ACTOR_WINDOW = {
  resizable: true,
  contentClasses: ["standard-form"]
};

/**
 * Animate a gauge from the fill it had before a render, which replaced it: jump back without a
 * transition, then let the CSS transition run to the new fill.
 * @param {HTMLElement} gauge
 * @param {string|null} [previous]
 * @param {string} [property]  The CSS property that holds the fill.
 * @returns {string}  The fill now, to pass next time.
 */
export function animateFill(gauge, previous, property = "--cy-pct") {
  const target = gauge.style.getPropertyValue(property);
  if (previous && previous !== target) {
    gauge.style.transition = "none";
    gauge.style.setProperty(property, previous);
    gauge.getBoundingClientRect();
    gauge.style.removeProperty("transition");
    gauge.style.setProperty(property, target);
  }
  return target;
}
