import AutomationConfig from "./applications/automation-config.mjs";
import ContentSourcesConfig from "./applications/content-sources.mjs";
import { CYPHER } from "./config.mjs";
import { labelChoices } from "./data/fields.mjs";
import { AUTOMATION_KEYS } from "./rules/automation.mjs";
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

  // Automation: each group brings back one kind of side effect. Off by default, so a new world is manual.
  for (const key of AUTOMATION_KEYS) {
    game.settings.register(SYSTEM_ID, `automation.${key}`, {
      name: CYPHER.automation[key].label,
      hint: CYPHER.automation[key].hint,
      scope: "world",
      config: false,
      type: new foundry.data.fields.BooleanField({ initial: false })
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

  // Optional Action rule (p. 35), apart from the genre: the GM may use it in any game or one encounter.
  game.settings.register(SYSTEM_ID, "desperateActions", {
    name: "CYPHER.Setting.DesperateActions.Name",
    hint: "CYPHER.Setting.DesperateActions.Hint",
    scope: "world",
    config: true,
    type: new foundry.data.fields.BooleanField({ initial: false })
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
 * Worlds saved before Phase 6 may hold the old "fantasy" genre (now Dungeon Fantasy). The active GM
 * rewrites the stored value once.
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
  if (migrated !== value) await game.settings.set(SYSTEM_ID, "genre", migrated);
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
  return game.settings.get(SYSTEM_ID, `automation.${key}`) === true;
}
