import CypherActiveEffectConfig from "./active-effect-config.mjs";
import CharacterSheet from "./character-sheet.mjs";
import CypherItemSheet from "./item-sheet.mjs";
import NPCSheet from "./npc-sheet.mjs";
import PartySheet from "./party-sheet.mjs";
import VehicleSheet from "./vehicle-sheet.mjs";

export { CharacterSheet, CypherActiveEffectConfig, CypherItemSheet, NPCSheet, PartySheet, VehicleSheet };
export * as base from "./base/_module.mjs";
export * as contract from "./contract.mjs";

/**
 * Register this system's sheets as the defaults for its Actor and Item types.
 */
export function registerSheets() {
  const { DocumentSheetConfig } = foundry.applications.apps;
  const options = { makeDefault: true, label: "CYPHER.Sheet.Label" };
  DocumentSheetConfig.registerSheet(Actor, "cypher", CharacterSheet, {
    ...options,
    types: ["character"]
  });
  DocumentSheetConfig.registerSheet(Actor, "cypher", NPCSheet, { ...options, types: ["npc"] });
  DocumentSheetConfig.registerSheet(Actor, "cypher", PartySheet, { ...options, types: ["party"] });
  DocumentSheetConfig.registerSheet(Actor, "cypher", VehicleSheet, { ...options, types: ["vehicle"] });
  DocumentSheetConfig.registerSheet(Item, "cypher", CypherItemSheet, options);
  DocumentSheetConfig.registerSheet(ActiveEffect, "cypher", CypherActiveEffectConfig, options);
}
