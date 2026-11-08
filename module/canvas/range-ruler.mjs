/**
 * Rulers that label and colour the book's range categories (p. 296). Display only: on scenes measured in
 * other units, or with the user's setting off, they behave exactly as core.
 */
import { CYPHER } from "../config.mjs";
import { rangeCategory } from "../rules/canvas.mjs";
import { showRulerRanges } from "../settings.mjs";

/**
 * The range category of a waypoint's cumulative distance, or null to leave core's drawing alone.
 * @param {object} waypoint
 * @returns {string|null}
 */
function waypointCategory(waypoint) {
  if (!showRulerRanges()) return null;
  return rangeCategory(waypoint?.measurement?.distance, canvas.grid.units);
}

/**
 * @param {string} category
 * @returns {foundry.utils.Color}
 */
function categoryColor(category) {
  return foundry.utils.Color.from(CYPHER.rangeColors[category]);
}

/**
 * Add range categories to a core ruler class (the token ruler or the measuring ruler).
 * @template {typeof foundry.canvas.interaction.BaseRuler} T
 * @param {T} Base
 * @returns {T}
 */
export function RangeRulerMixin(Base) {
  return class extends Base {
    /** @override */
    _getWaypointLabelContext(waypoint, state) {
      const context = super._getWaypointLabelContext(waypoint, state);
      const category = context && waypointCategory(waypoint);
      if (!category) return context;
      // The label shows the cost when core gives one (the token ruler), otherwise the distance.
      const shown = context.cost ?? context.distance;
      if (shown) {
        shown.total = game.i18n.format("CYPHER.Range.Label", {
          range: game.i18n.localize(CYPHER.rangeLabels[category]),
          distance: shown.total
        });
      }
      return context;
    }

    /** @override */
    _getSegmentStyle(waypoint) {
      const style = super._getSegmentStyle(waypoint);
      const category = style.width > 0 && waypointCategory(waypoint);
      return category ? { ...style, color: categoryColor(category) } : style;
    }

    /** @override */
    _getGridHighlightStyle(waypoint, offset) {
      const style = super._getGridHighlightStyle(waypoint, offset);
      const category = style.alpha !== 0 && waypointCategory(waypoint);
      return category ? { ...style, color: categoryColor(category) } : style;
    }
  };
}

export const CypherTokenRuler = RangeRulerMixin(foundry.canvas.placeables.tokens.TokenRuler);
export const CypherRuler = RangeRulerMixin(foundry.canvas.interaction.Ruler);
