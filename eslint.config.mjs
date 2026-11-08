import js from "@eslint/js";
import globals from "globals";

/** Globals provided by Foundry VTT at runtime. */
const foundryGlobals = Object.fromEntries(
  [
    "foundry",
    "game",
    "canvas",
    "ui",
    "CONFIG",
    "CONST",
    "Hooks",
    "Actor",
    "Item",
    "ActiveEffect",
    "ChatMessage",
    "Combat",
    "Combatant",
    "Roll",
    "TextEditor",
    "fromUuid",
    "fromUuidSync",
    "PIXI"
  ].map(name => [name, "readonly"])
);

export default [
  { ignores: ["node_modules/", ".foundry/", "docs/", "dist/"] },
  js.configs.recommended,
  {
    files: ["cypher.mjs", "module/**/*.mjs"],
    languageOptions: {
      ecmaVersion: "latest",
      sourceType: "module",
      globals: { ...globals.browser, ...foundryGlobals }
    }
  },
  {
    files: ["scripts/**/*.mjs", "tests/**/*.mjs", "*.config.mjs"],
    languageOptions: {
      ecmaVersion: "latest",
      sourceType: "module",
      globals: { ...globals.node }
    }
  },
  {
    rules: {
      "no-unused-vars": ["error", { argsIgnorePattern: "^_" }],
      "prefer-const": "error",
      eqeqeq: ["error", "smart"]
    }
  }
];
