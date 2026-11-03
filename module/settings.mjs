import ContentSourcesConfig from "./applications/content-sources.mjs";
import { CYPHER } from "./config.mjs";
import { labelChoices } from "./data/fields.mjs";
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

  game.settings.register(SYSTEM_ID, "partyInventory", {
    scope: "world",
    config: false,
    type: new foundry.data.fields.ArrayField(new foundry.data.fields.ObjectField())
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
