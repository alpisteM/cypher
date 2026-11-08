/**
 * Canvas classes: the range rulers and the character token. Called during init.
 */
import { CypherRuler, CypherTokenRuler } from "./range-ruler.mjs";

export { CypherRuler, CypherTokenRuler };

/**
 * Register the canvas classes.
 */
export function registerCanvas() {
  CONFIG.Token.rulerClass = CypherTokenRuler;
  CONFIG.Canvas.rulerClass = CypherRuler;
}
