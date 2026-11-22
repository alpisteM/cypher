/**
 * Canvas classes: the range rulers, the character token and the token layer. Called during init.
 */
import { CypherRuler, CypherTokenRuler } from "./range-ruler.mjs";
import CypherToken from "./token.mjs";
import CypherTokenLayer from "./token-layer.mjs";

export { CypherRuler, CypherToken, CypherTokenLayer, CypherTokenRuler };

/**
 * Register the canvas classes.
 */
export function registerCanvas() {
  CONFIG.Token.objectClass = CypherToken;
  CONFIG.Canvas.layers.tokens.layerClass = CypherTokenLayer;
  CONFIG.Token.rulerClass = CypherTokenRuler;
  CONFIG.Canvas.rulerClass = CypherRuler;
}
