import AutomationConfig from "./applications/automation-config.mjs";
import ContentSourcesConfig from "./applications/content-sources.mjs";
import RulesConfig from "./applications/rules-config.mjs";
import { CYPHER } from "./config.mjs";
import { labelChoices } from "./data/fields.mjs";
import { AUTOMATION_KEYS, AUTOMATION_PRESETS, automationFlags } from "./rules/automation.mjs";
import { migrateGenre } from "./rules/content.mjs";
import { OPTIONAL_RULE_KEYS, addOnContent, ruleLabel, taskHorrorRange } from "./rules/rule-variants.mjs";
import { taskLimits } from "./rules/superhero.mjs";

/** Namespace for this system's settings. */
export const SYSTEM_ID = "cypher";

/**
 * Put the chosen colour theme on the page body; styles/tokens.css swaps the tokens under it.
 * @param {string} theme  A key of CYPHER.sheetThemes.
 */
function applySheetTheme(theme) {
  const body = document.body;
  for (const cls of [...body.classList]) if (cls.startsWith("cypher-theme-")) body.classList.remove(cls);
  if (theme && theme !== "default") body.classList.add(`cypher-theme-${theme}`);
}

/**
 * Register world settings. Called during init.
 */
export function registerSettings() {
  // The Rules menu: genre, optional rules and add-ons, from one registry. Same keys as before the menu,
  // so stored values need no migration.
  for (const key of OPTIONAL_RULE_KEYS) {
    const rule = CYPHER.optionalRules[key];
    const label = ruleLabel(key);
    game.settings.register(SYSTEM_ID, key, {
      name: label.name,
      hint: label.hint,
      scope: "world",
      config: false,
      type:
        rule.type === "choice"
          ? new foundry.data.fields.StringField({
              required: true,
              choices: () => labelChoices(CYPHER[rule.choices]),
              initial: rule.default
            })
          : new foundry.data.fields.BooleanField({ initial: rule.default })
    });
  }

  // Horror Mode (GM's Guide p. 127): 0 is off, otherwise the top of the die-roll intrusion range. Moved only
  // by the GM's banner buttons (`module/horror-mode.mjs`).
  game.settings.register(SYSTEM_ID, "horrorRange", {
    scope: "world",
    config: false,
    type: new foundry.data.fields.NumberField({ required: true, integer: true, min: 0, initial: 0 })
  });

  game.settings.registerMenu(SYSTEM_ID, "rules", {
    name: "CYPHER.Rules.Name",
    label: "CYPHER.Rules.Label",
    hint: "CYPHER.Rules.Hint",
    icon: "fa-solid fa-scroll",
    type: RulesConfig,
    restricted: true
  });

  game.settings.register(SYSTEM_ID, "disabledSources", {
    scope: "world",
    config: false,
    type: new foundry.data.fields.ArrayField(new foundry.data.fields.StringField())
  });

  game.settings.registerMenu(SYSTEM_ID, "contentSources", {
    name: "CYPHER.Setting.ContentSources.Name",
    label: "CYPHER.Setting.ContentSources.Label",
    hint: "CYPHER.Setting.ContentSources.Hint",
    icon: "fa-solid fa-book",
    type: ContentSourcesConfig,
    restricted: true
  });

  // Automation: each group is one kind of side effect. Each starts at its Assisted value (the default level).
  for (const key of AUTOMATION_KEYS) {
    game.settings.register(SYSTEM_ID, `automation.${key}`, {
      name: CYPHER.automation[key].label,
      hint: CYPHER.automation[key].hint,
      scope: "world",
      config: false,
      type: new foundry.data.fields.BooleanField({ initial: AUTOMATION_PRESETS.assisted[key] })
    });
  }

  game.settings.registerMenu(SYSTEM_ID, "automation", {
    name: "CYPHER.Setting.Automation.Name",
    label: "CYPHER.Setting.Automation.Label",
    hint: "CYPHER.Setting.Automation.Hint",
    icon: "fa-solid fa-gears",
    type: AutomationConfig,
    restricted: true
  });

  game.settings.register(SYSTEM_ID, "partyInventory", {
    scope: "world",
    config: false,
    type: new foundry.data.fields.ArrayField(new foundry.data.fields.ObjectField())
  });

  // Display only, per user: the Pool ring on character tokens and the range categories on rulers.
  game.settings.register(SYSTEM_ID, "tokenPoolRing", {
    name: "CYPHER.Setting.TokenPoolRing.Name",
    hint: "CYPHER.Setting.TokenPoolRing.Hint",
    scope: "client",
    config: true,
    type: new foundry.data.fields.BooleanField({ initial: true }),
    onChange: () => {
      for (const token of canvas?.tokens?.placeables ?? []) {
        token.renderFlags.set({ refreshBars: true, redrawEffects: true });
      }
    }
  });

  game.settings.register(SYSTEM_ID, "rulerRanges", {
    name: "CYPHER.Setting.RulerRanges.Name",
    hint: "CYPHER.Setting.RulerRanges.Hint",
    scope: "client",
    config: true,
    type: new foundry.data.fields.BooleanField({ initial: true })
  });

  game.settings.register(SYSTEM_ID, "scrollingPoolText", {
    name: "CYPHER.Setting.ScrollingPoolText.Name",
    hint: "CYPHER.Setting.ScrollingPoolText.Hint",
    scope: "client",
    config: true,
    type: new foundry.data.fields.BooleanField({ initial: true })
  });

  // Display only, per user: the colour theme of every system window and chat card (styles/tokens.css).
  game.settings.register(SYSTEM_ID, "sheetTheme", {
    name: "CYPHER.Setting.SheetTheme.Name",
    hint: "CYPHER.Setting.SheetTheme.Hint",
    scope: "client",
    config: true,
    type: new foundry.data.fields.StringField({
      required: true,
      choices: () => labelChoices(CYPHER.sheetThemes),
      initial: "default"
    }),
    onChange: applySheetTheme
  });
  applySheetTheme(game.settings.get(SYSTEM_ID, "sheetTheme"));

  // The name of the money in this world (e.g. shins); blank shows "Currency".
  game.settings.register(SYSTEM_ID, "currencyName", {
    name: "CYPHER.Setting.CurrencyName.Name",
    hint: "CYPHER.Setting.CurrencyName.Hint",
    scope: "world",
    config: true,
    type: new foundry.data.fields.StringField({ required: true, blank: true }),
    onChange: () => {
      for (const app of foundry.applications.instances.values()) {
        if (app.document?.type === "character") app.render();
      }
    }
  });

  game.settings.register(SYSTEM_ID, "currencyMigrated", {
    scope: "world",
    config: false,
    type: new foundry.data.fields.BooleanField()
  });

  game.settings.register(SYSTEM_ID, "cypherTable", {
    name: "CYPHER.Setting.CypherTable.Name",
    hint: "CYPHER.Setting.CypherTable.Hint",
    scope: "world",
    config: true,
    type: new foundry.data.fields.DocumentUUIDField({ type: "RollTable", required: false, blank: true })
  });
}

/**
 * Worlds saved before Phase 6 may hold the old "fantasy" genre (now Dungeon Fantasy), and older worlds
 * the "realWorldAction" genre (now Real World with the Action Wounds and Wound Treatment settings on).
 * The active GM rewrites the stored value once.
 */
export async function migrateGenreSetting() {
  if (!game.user.isActiveGM) return;
  const stored = game.settings.storage.get("world").getSetting(`${SYSTEM_ID}.genre`);
  if (!stored) return;
  let value;
  try {
    value = JSON.parse(stored.value);
  } catch {
    value = stored.value;
  }
  const migrated = migrateGenre(value);
  if (migrated === value) return;
  await game.settings.set(SYSTEM_ID, "genre", migrated);
  if (value === "realWorldAction") {
    await game.settings.set(SYSTEM_ID, "actionWounds", true);
    await game.settings.set(SYSTEM_ID, "actionTreatment", true);
  }
}

/**
 * Read a system setting.
 * @param {string} key
 * @returns {*}
 */
export function getSetting(key) {
  return game.settings.get(SYSTEM_ID, key);
}

/**
 * Whether the GM turned an automation group on. Read when the action happens; a card stores what it was
 * posted with.
 * @param {string} key  One of `AUTOMATION_KEYS`.
 * @returns {boolean}
 */
export function automation(key) {
  if (!AUTOMATION_KEYS.includes(key)) throw new Error(`Unknown automation group: ${key}`);
  // The registration's initial value is the Assisted default for a world that never stored the group;
  // `automationFlags` reads anything that isn't a boolean as off.
  return automationFlags({ [key]: game.settings.get(SYSTEM_ID, `automation.${key}`) })[key];
}

/**
 * What the genre add-ons switched on open in the pickers (see `addOnContent`).
 * @returns {{flagTags: string[], abilities: string[], artifactGenres: string[]}}
 */
export function activeAddOns() {
  return addOnContent(
    Object.fromEntries(
      Object.keys(CYPHER.addOns).map(key => [key, game.settings.get(SYSTEM_ID, key) === true])
    )
  );
}

/**
 * The Horror Mode range a task stores when it is rolled (INT-28): 0 unless the Horror add-on is on and the
 * GM started Horror Mode.
 * @returns {number}
 */
export function horrorRange() {
  return taskHorrorRange(game.settings.get(SYSTEM_ID, "horror"), game.settings.get(SYSTEM_ID, "horrorRange"));
}

/**
 * The limits a roll is made under now (spec §6.7): the maximum difficulty and NPC level (15 with really
 * impossible tasks) and, for a character's Superheroics Pool, Effort + rank. `CYPHER` itself never changes.
 * @param {Actor|null} [actor]  The character rolling; none for the world's limits only.
 * @param {string} [stat]       The Pool the task uses.
 * @returns {{maxDifficulty: number, maxEffort: number, effort: number, superheroics: boolean}}
 */
export function currentLimits(actor = null, stat = "") {
  return taskLimits({
    reallyImpossible: game.settings.get(SYSTEM_ID, "reallyImpossible") === true,
    effort: actor?.system.effort ?? 0,
    superhero: actor?.system.superhero,
    stat
  });
}

/**
 * Whether this user shows the Pool ring on character tokens.
 * @returns {boolean}
 */
export function showPoolRing() {
  return game.settings.get(SYSTEM_ID, "tokenPoolRing") === true;
}

/**
 * Whether this user shows range categories on rulers.
 * @returns {boolean}
 */
export function showRulerRanges() {
  return game.settings.get(SYSTEM_ID, "rulerRanges") === true;
}

/**
 * Whether this user shows scrolling text over tokens when Pools, wounds or health change.
 * @returns {boolean}
 */
export function showScrollingText() {
  return game.settings.get(SYSTEM_ID, "scrollingPoolText") === true;
}
