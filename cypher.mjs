/**
 * Cypher — entry point.
 * Registers configuration, document classes, data models, rolls and settings.
 */
import * as sheets from "./module/applications/sheets/_module.mjs";
import { registerCanvas } from "./module/canvas/_module.mjs";
import CharacterCreator from "./module/applications/character-creator.mjs";
import CompendiumBrowser from "./module/applications/compendium-browser.mjs";
import RollRequest from "./module/applications/roll-request.mjs";
import { registerChat } from "./module/chat/_module.mjs";
import { registerCombatDamage } from "./module/combat-damage.mjs";
import { registerCombatTiming } from "./module/combat-timing.mjs";
import { registerEffects } from "./module/helpers/effects.mjs";
import { registerEnrichers } from "./module/enrichers.mjs";
import { registerDefaultScene } from "./module/default-scene.mjs";
import { registerHorrorMode } from "./module/horror-mode.mjs";
import { registerKeybindings } from "./module/keybindings.mjs";
import { registerMacros, rollItem, rollPool } from "./module/macros.mjs";
import { CYPHER } from "./module/config.mjs";
import * as dataModels from "./module/data/_module.mjs";
import * as documents from "./module/documents/_module.mjs";
import { dropFromParties, ensureParty, migratePartyIcon, openParty } from "./module/documents/party.mjs";
import { migratePartyInventory, registerPartyAwards } from "./module/party-awards.mjs";
import { registerRerollCards } from "./module/chat/reroll-cards.mjs";
import { registerAbilityCards } from "./module/chat/ability-cards.mjs";
import { registerEffectCards } from "./module/chat/effect-cards.mjs";
import { registerRollRequestCard } from "./module/chat/roll-request-card.mjs";
import { registerUndoCard } from "./module/chat/undo-card.mjs";
import { registerVehicleCard } from "./module/chat/vehicle-card.mjs";
import TaskRoll from "./module/rolls/task-roll.mjs";
import * as advancement from "./module/rules/advancement.mjs";
import * as attack from "./module/rules/attack.mjs";
import * as combat from "./module/rules/combat.mjs";
import * as content from "./module/rules/content.mjs";
import * as creation from "./module/rules/creation.mjs";
import * as effects from "./module/rules/effects.mjs";
import * as cypher from "./module/rules/cypher.mjs";
import * as recovery from "./module/rules/recovery.mjs";
import * as task from "./module/rules/task.mjs";
import * as wounds from "./module/rules/wounds.mjs";
import * as xp from "./module/rules/xp.mjs";
import { migrateGenreSetting, registerSettings } from "./module/settings.mjs";

globalThis.cypher = {
  config: CYPHER,
  dataModels,
  documents,
  rolls: { TaskRoll },
  sheets,
  apps: { CharacterCreator, CompendiumBrowser, RollRequest },
  macros: { rollItem, rollPool },
  rules: { advancement, attack, combat, content, creation, cypher, effects, recovery, task, wounds, xp }
};

Hooks.once("init", () => {
  console.log("Cypher | Initializing system");

  CONFIG.CYPHER = CYPHER;

  CONFIG.Actor.documentClass = documents.CypherActor;
  CONFIG.Item.documentClass = documents.CypherItem;
  CONFIG.Combat.documentClass = documents.CypherCombat;
  CONFIG.Combatant.documentClass = documents.CypherCombatant;
  CONFIG.ActiveEffect.documentClass = documents.CypherActiveEffect;
  // An effect "until you use a ten-minute or longer recovery" ends on that recovery's click and is
  // removed, as is one whose rounds ran out. Both must be set here: core compiles the events once.
  for (const { event, label } of Object.values(CYPHER.recoveryExpiry)) {
    CONFIG.ActiveEffect.expiryEvents[event] = label;
  }
  CONFIG.ActiveEffect.expiryAction = "delete";

  Object.assign(CONFIG.Actor.dataModels, dataModels.actor.config);
  Object.assign(CONFIG.Item.dataModels, dataModels.item.config);

  CONFIG.Dice.rolls.push(TaskRoll);
  CONFIG.Combat.initiative = { formula: "1d20", decimals: 0 };

  registerSettings();
  registerCanvas();
  registerEnrichers();
  registerChat();
  registerCombatDamage();
  registerCombatTiming();
  registerRollRequestCard();
  registerUndoCard();
  registerVehicleCard();
  registerPartyAwards();
  registerRerollCards();
  registerEffectCards();
  registerAbilityCards();
  registerDefaultScene();
  registerHorrorMode();
  registerMacros();
  registerEffects();
  sheets.registerSheets();

  game.keybindings.register("cypher", "openBrowser", {
    name: "CYPHER.Browser.Keybinding",
    editable: [{ key: "KeyB", modifiers: ["Shift"] }],
    onDown: () => {
      CompendiumBrowser.open();
      return true;
    }
  });
  registerKeybindings();
});

/** Everyone opens the Compendium Browser from the Compendiums directory. */
Hooks.on("renderCompendiumDirectory", (app, html) => {
  if (html.querySelector(".cypher-browser-button")) return;
  const button = document.createElement("button");
  button.type = "button";
  button.className = "cypher-browser-button";
  button.innerHTML = `<i class="fa-solid fa-book-open" inert></i> ${game.i18n.localize("CYPHER.Browser.Open")}`;
  button.addEventListener("click", () => CompendiumBrowser.open());
  (html.querySelector(".header-actions") ?? html.querySelector(".directory-header"))?.append(button);
});

/** Everyone opens the Party from the Actors directory. */
Hooks.on("renderActorDirectory", (app, html) => {
  if (html.querySelector(".cypher-party-button")) return;
  const button = document.createElement("button");
  button.type = "button";
  button.className = "cypher-party-button";
  button.innerHTML = `<i class="fa-solid fa-users" inert></i> ${game.i18n.localize("CYPHER.PartySheet.Title")}`;
  button.addEventListener("click", () => openParty());
  (html.querySelector(".header-actions") ?? html.querySelector(".directory-header"))?.append(button);
});

/** The GM opens the roll request window from the token tools. */
Hooks.on("getSceneControlButtons", controls => {
  controls.tokens.tools.rollRequest = {
    name: "rollRequest",
    order: 90,
    title: "CYPHER.RollRequest.Title",
    icon: "fa-solid fa-dice-d20",
    button: true,
    visible: game.user.isGM,
    onChange: () => RollRequest.open()
  };
});

/** A new character opens the creation wizard for whoever created it. */
Hooks.on("createActor", (actor, options, userId) => {
  if (userId !== game.user.id || actor.type !== "character" || !actor.system.needsCreation) return;
  if (options.cypherCreator === false || options.fromCompendium) return;
  CharacterCreator.open(actor);
});

/** A Party's token marks where the group is on a map: it is always the Party itself, never a copy. */
Hooks.on("preCreateToken", document => {
  if (game.actors.get(document.actorId)?.type !== "party") return;
  document.updateSource({ actorLink: true });
});

/** A vehicle takes no turns: its driver and crew act on their own. A Party's token only marks a position. */
Hooks.on("preCreateCombatant", combatant => {
  const key = { vehicle: "VehicleNoCombat", party: "PartyNoCombat" }[combatant.actor?.type];
  if (!key) return;
  ui.notifications.info(`CYPHER.Notify.${key}`, { localize: true });
  return false;
});

Hooks.on("deleteActor", actor => dropFromParties(actor));

/** One-time saves of data migrated in memory. */
Hooks.once("ready", async () => {
  const steps = [
    ensureParty,
    migratePartyInventory,
    () => documents.CypherActor.persistMigratedArcs(),
    () => documents.CypherActor.persistMigratedCurrency(),
    migrateGenreSetting,
    () => documents.CypherItem.migrateDefaultIcons(),
    () => documents.CypherActor.migrateDefaultArtwork(),
    () => documents.CypherActor.migrateNpcAttacks(),
    migratePartyIcon
  ];
  // One at a time, and one that fails doesn't stop the others.
  for (const step of steps) {
    try {
      await step();
    } catch (error) {
      console.error("Cypher | A start-up step failed", error);
    }
  }
});
