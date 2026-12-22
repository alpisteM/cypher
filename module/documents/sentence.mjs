/**
 * Applying and removing the parts of the character sentence (descriptor, species, type, focus).
 * Their benefits are added to the character's stored values once, and the embedded sentence item
 * records what it added so that replacing it can take exactly that away again.
 */
import { lowerSkillLevel, poolChoiceBonuses, raiseSkillLevel } from "../rules/creation.mjs";
import { FOCUS_ROLES } from "../rules/sentence-change.mjs";
import { superheroicsChoices } from "../rules/superhero.mjs";
import { SYSTEM_ID } from "../settings.mjs";

/** Item types that make up the character sentence. */
export const SENTENCE_TYPES = ["descriptor", "species", "type", "focus"];

/**
 * @typedef {object} SentenceChoices
 * @property {string[]} [edge]        Stat for each point of "Edge of your choice".
 * @property {string[]} [pools]       Stat for each Pool bonus of the player's choice.
 * @property {string[]} [skills]      Skill chosen for each training entry with several choices.
 * @property {string[]} [focusPicks]  UUIDs of the focus abilities chosen.
 * @property {string} [superheroics]  The Superheroics Pool, for a type with a rank (p. 130).
 */

/**
 * How a sentence item joins a character that already has one of its kind (GM's Guide p. 42–43):
 * "new" (nothing held), "replace" (correcting a choice or switching descriptor), "switch" (switch
 * focus: the old one stays as a former focus) or "additional" (a second descriptor or focus).
 * @typedef {"new"|"replace"|"switch"|"additional"} ChangeMode
 */

/**
 * @typedef {object} AppliedRecord
 * @property {Record<string, number>} pools   Added to each Pool's maximum and current value.
 * @property {Record<string, number>} wounds  Added to each wound maximum.
 * @property {Record<string, number>} edge    Added to each Edge.
 * @property {{weapons: string[], armor: string[]}} proficiencies  Weights the item added.
 * @property {string[]} raised                Ids of skills the item raised one level.
 * @property {{rank: number, pool: string, before: {rank: number, pool: string}}} [superhero]
 *   A type with a rank: what it wrote, and the values it replaced (restored on removal).
 */

/**
 * Add a sentence item to a character with all its benefits.
 * @param {Actor} actor
 * @param {Item} source            The item to copy, from a compendium, the world or another actor.
 * @param {SentenceChoices} [choices]
 * @param {ChangeMode} [mode="new"]
 * @returns {Promise<Item|null>}   The embedded sentence item.
 */
export async function applySentenceItem(actor, source, choices = {}, mode = "new") {
  const item = await addSentenceItem(actor, source, mode);
  return item && applySentenceBenefits(actor, item, choices);
}

/**
 * Add a sentence item to a character without its benefits (Apply character options off). It shows
 * Apply benefits on the sheet until they are applied. A switch or an additional item records its mode
 * until its benefits are applied (the focus picks depend on it); a switched-to focus keeps its role.
 * @param {Actor} actor
 * @param {Item} source  The item to copy.
 * @param {ChangeMode} [mode="new"]
 * @returns {Promise<Item|null>}  The embedded sentence item.
 */
export async function addSentenceItem(actor, source, mode = "new") {
  const data = source.toObject();
  delete data._id;
  foundry.utils.setProperty(data, "_stats.compendiumSource", source.uuid);
  const flags = data.flags?.[SYSTEM_ID];
  if (flags) for (const key of ["applied", "changeMode", "focusRole"]) delete flags[key];
  if (mode === "switch" || mode === "additional")
    foundry.utils.setProperty(data, `flags.${SYSTEM_ID}.changeMode`, mode);
  if (mode === "switch" && data.type === "focus")
    foundry.utils.setProperty(data, `flags.${SYSTEM_ID}.focusRole`, FOCUS_ROLES.switched);
  const [item] = await actor.createEmbeddedDocuments("Item", [data]);
  return item ?? null;
}

/** Sentence items whose benefits are being applied right now, by UUID. */
const APPLYING = new Set();

/**
 * Apply an embedded sentence item's benefits, once: refused while the item records what it applied.
 * @param {Actor} actor
 * @param {Item} item  An embedded sentence item.
 * @param {SentenceChoices} [choices]
 * @returns {Promise<Item|null>}  The item, or null if refused.
 */
export async function applySentenceBenefits(actor, item, choices = {}) {
  item = actor.items.get(item.id);
  if (!item || !SENTENCE_TYPES.includes(item.type)) return null;
  if (item.getFlag(SYSTEM_ID, "applied") || APPLYING.has(item.uuid)) return null;
  APPLYING.add(item.uuid);
  try {
    return await applyOnce(actor, item, choices);
  } finally {
    APPLYING.delete(item.uuid);
  }
}

/**
 * @param {Actor} actor
 * @param {Item} item
 * @param {SentenceChoices} choices
 * @returns {Promise<Item>}
 */
async function applyOnce(actor, item, choices) {
  const { system } = item;
  const stats = Object.keys(CONFIG.CYPHER.stats);

  /** @type {AppliedRecord} */
  const applied = {
    pools: Object.fromEntries(stats.map(stat => [stat, system.pools[stat]])),
    wounds: { ...system.wounds },
    edge: {},
    proficiencies: { weapons: [], armor: [] },
    raised: []
  };
  // A type with a rank makes a superhero (p. 126): rank and Superheroics Pool, written with its benefits.
  const rank = item.type === "type" ? (system.rank ?? 0) : 0;
  const heroPool = rank > 0 && CONFIG.CYPHER.stats[choices.superheroics] ? choices.superheroics : "";
  const chosenPools = poolChoiceBonuses(
    system.poolChoices,
    superheroicsChoices(system.poolChoices, choices.pools, heroPool)
  );
  for (const stat of stats) applied.pools[stat] += chosenPools[stat];
  for (const stat of (choices.edge ?? []).slice(0, system.edge))
    applied.edge[stat] = (applied.edge[stat] ?? 0) + 1;

  const update = {};
  for (const stat of stats) {
    // From the stored points: a value capped by a lowered maximum (INT-34) keeps what it holds.
    const pool = actor._source.system.pools[stat];
    const bonus = applied.pools[stat];
    const edge = applied.edge[stat] ?? 0;
    if (bonus) {
      update[`system.pools.${stat}.max`] = pool.max + bonus;
      update[`system.pools.${stat}.value`] = pool.value + bonus;
    }
    if (edge) update[`system.pools.${stat}.edge`] = pool.edge + edge;
  }
  for (const [key, bonus] of Object.entries(applied.wounds)) {
    if (bonus) update[`system.wounds.${key}.max`] = actor._source.system.wounds[key].max + bonus;
  }
  if (rank > 0) {
    const { rank: oldRank, pool: oldPool } = actor._source.system.superhero;
    applied.superhero = { rank, pool: heroPool, before: { rank: oldRank, pool: oldPool } };
    update["system.superhero.rank"] = rank;
    update["system.superhero.pool"] = heroPool;
  }
  for (const kind of ["weapons", "armor"]) {
    const have = actor.system.proficiencies[kind];
    const added = [...(system[kind] ?? [])].filter(weight => !have.has(weight));
    if (added.length) {
      applied.proficiencies[kind] = added;
      update[`system.proficiencies.${kind}`] = [...have, ...added];
    }
  }

  const granted = [];
  const skillUpdates = [];
  system.skills.forEach(({ choices: names }, index) => {
    const name = names.length > 1 ? (choices.skills?.[index] ?? names[0]) : names[0];
    if (!name) return;
    const existing = actor.itemTypes.skill.find(skill => sameName(skill.name, name));
    if (existing) {
      const level = raiseSkillLevel(existing.system.level);
      if (level === existing.system.level) return;
      applied.raised.push(existing.id);
      skillUpdates.push({ _id: existing.id, "system.level": level });
    } else {
      granted.push({ name, type: "skill", system: { level: "trained" } });
    }
  });

  const tier = actor.system.tier;
  const abilityUuids =
    item.type === "focus"
      ? (choices.focusPicks ?? [])
      : system.abilities.filter(entry => entry.tier <= tier).map(entry => entry.uuid);
  for (const ability of await resolveItems(abilityUuids)) granted.push(grantedAbility(ability, item));

  for (const entry of granted) foundry.utils.setProperty(entry, `flags.${SYSTEM_ID}.grantedBy`, item.id);
  if (!foundry.utils.isEmpty(update)) await actor.update(update);
  if (skillUpdates.length) await actor.updateEmbeddedDocuments("Item", skillUpdates);
  if (granted.length) await actor.createEmbeddedDocuments("Item", granted);
  // A switched-to or additional focus takes the place of the tier's free focus pick, if one waits.
  // Its additional equipment is not granted: the GM adds it by hand (INT-25).
  const mode = item.getFlag(SYSTEM_ID, "changeMode");
  if (item.type === "focus" && (mode === "switch" || mode === "additional")) {
    const pending = actor.getFlag(SYSTEM_ID, "pendingAbilities") ?? {};
    if (pending.focus > 0)
      await actor.setFlag(SYSTEM_ID, "pendingAbilities", { ...pending, focus: pending.focus - 1 });
  }
  await item.setFlag(SYSTEM_ID, "applied", applied);
  if (mode) await item.unsetFlag(SYSTEM_ID, "changeMode");
  return item;
}

/**
 * Remove a sentence item and everything it gave the character.
 * @param {Actor} actor
 * @param {Item} item  An embedded sentence item.
 * @returns {Promise<void>}
 */
export async function removeSentenceItem(actor, item) {
  // Only the actor's current copy counts, and only one removal of it at a time: two dialogs or two
  // clicks must never take the bonuses away twice.
  item = actor.items.get(item.id);
  if (!item || REMOVING.has(item.uuid)) return;
  REMOVING.add(item.uuid);
  try {
    await removeOnce(actor, item);
  } finally {
    REMOVING.delete(item.uuid);
  }
}

/** Sentence items being removed right now, by UUID. */
const REMOVING = new Set();

/**
 * @param {Actor} actor
 * @param {Item} item
 */
async function removeOnce(actor, item) {
  /** @type {AppliedRecord|undefined} */
  const applied = item.getFlag(SYSTEM_ID, "applied");
  if (applied) await item.unsetFlag(SYSTEM_ID, "applied");
  const update = {};
  if (applied) {
    const source = actor._source.system;
    for (const [stat, bonus] of Object.entries(applied.pools ?? {})) {
      if (!bonus) continue;
      update[`system.pools.${stat}.max`] = Math.max(source.pools[stat].max - bonus, 0);
      update[`system.pools.${stat}.value`] = Math.max(source.pools[stat].value - bonus, 0);
    }
    for (const [stat, edge] of Object.entries(applied.edge ?? {})) {
      // No floor at 0: a negative Edge is a weakness (INT-32), which taking this Edge back must not erase.
      update[`system.pools.${stat}.edge`] = source.pools[stat].edge - edge;
    }
    for (const [key, bonus] of Object.entries(applied.wounds ?? {})) {
      if (bonus) update[`system.wounds.${key}.max`] = Math.max(source.wounds[key].max - bonus, 0);
    }
    // The rank and Superheroics Pool the type wrote go back to what they were before it.
    if (applied.superhero) {
      update["system.superhero.rank"] = applied.superhero.before?.rank ?? 0;
      update["system.superhero.pool"] = applied.superhero.before?.pool ?? "";
    }
    for (const kind of ["weapons", "armor"]) {
      const added = applied.proficiencies?.[kind] ?? [];
      if (added.length) {
        update[`system.proficiencies.${kind}`] = [...actor.system.proficiencies[kind]].filter(
          w => !added.includes(w)
        );
      }
    }
    const lowered = (applied.raised ?? [])
      .map(id => actor.items.get(id))
      .filter(Boolean)
      .map(skill => ({ _id: skill.id, "system.level": lowerSkillLevel(skill.system.level) }));
    if (lowered.length) await actor.updateEmbeddedDocuments("Item", lowered);
  }
  // A granted skill that was also trained another way (a core skill, another sentence item) stays,
  // one level lower; everything else the item gave goes with it.
  const granted = grantedItems(actor, item);
  const keptUpdates = granted
    .filter(other => other.type === "skill" && CONFIG.CYPHER.skillLevels[other.system.level].steps > 1)
    .map(skill => ({
      _id: skill.id,
      "system.level": lowerSkillLevel(skill.system.level),
      [`flags.${SYSTEM_ID}.grantedBy`]: null
    }));
  const keptIds = new Set(keptUpdates.map(entry => entry._id));
  const ids = [item.id, ...granted.filter(other => !keptIds.has(other.id)).map(other => other.id)];
  if (!foundry.utils.isEmpty(update)) await actor.update(update);
  if (keptUpdates.length) await actor.updateEmbeddedDocuments("Item", keptUpdates);
  await actor.deleteEmbeddedDocuments("Item", ids);
}

/**
 * The items a sentence item gave the character.
 * @param {Actor} actor
 * @param {Item} item
 * @returns {Item[]}
 */
export function grantedItems(actor, item) {
  return actor.items.filter(other => other.getFlag(SYSTEM_ID, "grantedBy") === item.id);
}

/**
 * Data for an ability granted by a sentence item, marked with where it came from.
 * @param {Item} ability
 * @param {Item} from  The embedded sentence item.
 * @returns {object}
 */
export function grantedAbility(ability, from) {
  const data = ability.toObject();
  delete data._id;
  foundry.utils.setProperty(data, "_stats.compendiumSource", ability.uuid);
  data.system.origin = from.type;
  foundry.utils.setProperty(data, `flags.${SYSTEM_ID}.grantedBy`, from.id);
  return data;
}

/**
 * Load the Items behind a list of UUIDs, warning about the ones that no longer exist.
 * @param {string[]} uuids
 * @returns {Promise<Item[]>}
 */
export async function resolveItems(uuids) {
  const items = [];
  for (const uuid of uuids) {
    const item = await fromUuid(uuid);
    if (item) items.push(item);
    else ui.notifications.warn(game.i18n.format("CYPHER.Warning.missingItem", { uuid }));
  }
  return items;
}

/**
 * Whether two skill names are the same skill.
 * @param {string} a
 * @param {string} b
 * @returns {boolean}
 */
function sameName(a, b) {
  return a.trim().toLowerCase() === b.trim().toLowerCase();
}
