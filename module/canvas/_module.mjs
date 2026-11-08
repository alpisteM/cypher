/**
 * Canvas classes: the range rulers and the character token. Called during init.
 */
import { CypherRuler, CypherTokenRuler } from "./range-ruler.mjs";
import CypherToken from "./token.mjs";

export { CypherRuler, CypherToken, CypherTokenRuler };

/**
 * Register the canvas classes.
 */
export function registerCanvas() {
  CONFIG.Token.objectClass = CypherToken;
  CONFIG.Token.rulerClass = CypherTokenRuler;
  CONFIG.Canvas.rulerClass = CypherRuler;
}
