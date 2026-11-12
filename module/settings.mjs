import AutomationConfig from "./applications/automation-config.mjs";
import ContentSourcesConfig from "./applications/content-sources.mjs";
import { CYPHER } from "./config.mjs";
import { labelChoices } from "./data/fields.mjs";
import { AUTOMATION_KEYS, AUTOMATION_PRESETS, automationFlags } from "./rules/automation.mjs";
import { migrateGenre } from "./rules/content.mjs";

/** Namespace for this system's settings. */
export const SYSTEM_ID = "cypher";

/**
 * Register world settings. Called during init.
 */
export function registerSettings() {
  game.settings.register(SYSTEM_ID, "genre", {
    name: "CYPHER.Setting.Genre.Name",
    hint: "CYPHER.Setting.Genre.Hint",
    scope: "world",
    config: true,
    type: new foundry.data.fields.StringField({
      required: true,
      choices: () => labelChoices(CYPHER.genres),
      initial: "standard"
    })
  });

  game.settings.register(SYSTEM_ID, "showAllGenres", {
    name: "CYPHER.Setting.ShowAllGenres.Name",
    hint: "CYPHER.Setting.ShowAllGenres.Hint",
    scope: "world",
    config: true,
    type: new foundry.data.fields.BooleanField({ initial: false })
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

  // Optional Action rule (p. 35), apart from the genre: the GM may use it in any game or one encounter.
  game.settings.register(SYSTEM_ID, "desperateActions", {
    name: "CYPHER.Setting.DesperateActions.Name",
    hint: "CYPHER.Setting.DesperateActions.Hint",
    scope: "world",
    config: true,
    type: new foundry.data.fields.BooleanField({ initial: false })
  });

  // Optional Action rules (p. 35), apart from the genre like Desperate Actions.
  game.settings.register(SYSTEM_ID, "actionWounds", {
    name: "CYPHER.Setting.ActionWounds.Name",
    hint: "CYPHER.Setting.ActionWounds.Hint",
    scope: "world",
    config: true,
    type: new foundry.data.fields.BooleanField({ initial: false })
  });

  game.settings.register(SYSTEM_ID, "actionTreatment", {
    name: "CYPHER.Setting.ActionTreatment.Name",
    hint: "CYPHER.Setting.ActionTreatment.Hint",
    scope: "world",
    config: true,
    type: new foundry.data.fields.BooleanField({ initial: false })
  });

  // Optional rule: Splitting XP (p. 314). Only a reminder on the sheet.
  game.settings.register(SYSTEM_ID, "xpSplit", {
    name: "CYPHER.Setting.XPSplit.Name",
    hint: "CYPHER.Setting.XPSplit.Hint",
    scope: "world",
    config: true,
    type: new foundry.data.fields.StringField({
      required: true,
      choices: () => labelChoices(CYPHER.xpSplit),
      initial: "off"
    })
  });

  game.settings.register(SYSTEM_ID, "majorRally", {
    name: "CYPHER.Setting.MajorRally.Name",
    hint: "CYPHER.Setting.MajorRally.Hint",
    scope: "world",
    config: true,
    type: new foundry.data.fields.BooleanField({ initial: false })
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
