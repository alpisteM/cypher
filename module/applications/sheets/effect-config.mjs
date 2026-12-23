import BaseEffectConfig from "./base/effect-config.mjs";

/**
 * Classic effect editor.
 */
export default class CypherActiveEffectConfig extends BaseEffectConfig {
  /** @override */
  static DEFAULT_OPTIONS = {
    classes: ["cypher", "themed", "theme-dark", "cypher-effect-config"]
  };
}
