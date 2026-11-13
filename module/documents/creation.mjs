/**
 * Applying a finished creation wizard to a new character in one go.
 */
import {
  cleanWeakness,
  raiseSkillLevel,
  replaceBackground,
  replaceExtraPoints,
  skillsToRestore,
  weaknessEdgeDelta,
  woundBonusDelta
} from "../rules/creation.mjs";
import { SENTENCE_TYPES, applySentenceItem, removeSentenceItem, resolveItems } from "./sentence.mjs";

/**
 * @typedef {object} CreationResult
 * @property {string} name
 * @property {Record<string, number>} extra             The 6 extra Pool points, by stat.
 * @property {Array<{item: Item, choices: import("./sentence.mjs").SentenceChoices}>} sentence
 *                                                      Sentence items in order (species, descriptors,
 *                                                      type, focus) with their choices.
 * @property {string[]} coreSkills                      The 2 core skills (the first is the background skill).
 * @property {string} thirdSkill
 * @property {string} inability
 * @property {Array<{uuid: string, quantity: number}>} equipment
 * @property {string} background
 * @property {string} [profession]                      Real World profession (blank otherwise).
 * @property {string} [professionSkill]                 The skill the profession trains.
 * @property {Record<string, number>} [woundBonus]      Action Wound boxes the genre adds (p. 35).
 * @property {{stat: string, edge: string}} [weakness]  The weakness trade (GM's Guide p. 49); blank for none.
 * @property {{shifts: Record<string, number>, targets: object}|null} [superhero]  Power shifts and their
 *                                                      targets, for a superhero type (p. 127).
 */

/**
 * Build a new character from the wizard's choices.
 * @param {Actor} actor
 * @param {CreationResult} result
 * @returns {Promise<Actor>}
 */
export async function applyCreation(actor, result) {
  // The wizard replaces whatever sentence the character had.
  for (const item of actor.items.filter(i => SENTENCE_TYPES.includes(i.type))) {
    if (actor.items.has(item.id)) await removeSentenceItem(actor, item);
  }

  // Running it again replaces what the last run gave: its items, and the skills it raised.
  const lastItems = actor.items.filter(i => i.getFlag("cypher", "creation")).map(i => i.id);
  if (lastItems.length) await actor.deleteEmbeddedDocuments("Item", lastItems);
  const restore = skillsToRestore(actor.getFlag("cypher", "creationRaised") ?? [], actor.itemTypes.skill);
  for (const { id, level } of restore) await actor.items.get(id)?.update({ "system.level": level });

  const source = actor._source.system;
  const update = {
    "system.creation.extraPoints": result.extra,
    "system.profession": result.profession?.trim() ?? ""
  };
  // Action Wounds: the last run's bonus is replaced, never added twice. Only the maximum changes.
  const woundChange = woundBonusDelta(source.creation.woundBonus, result.woundBonus);
  for (const [key, change] of Object.entries(woundChange)) {
    if (change) update[`system.wounds.${key}.max`] = Math.max(source.wounds[key].max + change, 0);
  }
  update["system.creation.woundBonus"] = { minor: 0, moderate: 0, major: 0, ...result.woundBonus };
  if (result.name?.trim()) update.name = result.name.trim();
  if (result.superhero) {
    for (const key of Object.keys(CONFIG.CYPHER.powerShifts))
      update[`system.superhero.shifts.${key}`] = result.superhero.shifts[key] ?? 0;
    const { singleAttack = "", savant = [], power = "" } = result.superhero.targets ?? {};
    update["system.superhero.targets"] = { singleAttack, savant: [savant[0] ?? "", savant[1] ?? ""], power };
  }
  // Weakness (GM's Guide p. 49, INT-32): −1 Edge in one stat for +1 in another; a rerun replaces the trade.
  const weakness = cleanWeakness(result.weakness);
  const edgeChange = weaknessEdgeDelta(source.creation.weakness, weakness);
  update["system.creation.weakness"] = weakness;
  // Running the wizard again replaces the extra points of the last run.
  for (const stat of Object.keys(source.pools)) {
    if (edgeChange[stat]) update[`system.pools.${stat}.edge`] = source.pools[stat].edge + edgeChange[stat];
    const pool = replaceExtraPoints(
      source.pools[stat],
      source.creation.extraPoints[stat],
      result.extra[stat]
    );
    update[`system.pools.${stat}.max`] = pool.max;
    update[`system.pools.${stat}.value`] = pool.value;
  }
  let paragraph = "";
  const label = game.i18n.localize("CYPHER.Creator.Background");
  if (result.background?.trim()) {
    const text = foundry.utils.escapeHTML(result.background.trim());
    paragraph = `<strong>${label}:</strong> ${text}`;
  }
  update["system.biography"] = replaceBackground(source.biography ?? "", paragraph, label);
  await actor.update(update);

  for (const { item, choices } of result.sentence) await applySentenceItem(actor, item, choices);

  const skills = [
    ...result.coreSkills.map(name => ({ name, level: "trained" })),
    { name: result.thirdSkill, level: "trained" },
    { name: result.professionSkill, level: "trained" },
    { name: result.inability, level: "inability" }
  ].filter(skill => skill.name?.trim());
  const created = [];
  const raisedNow = [];
  for (const { name, level } of skills) {
    // INT-13: a core skill the sentence already trains is raised (the wizard warns about it).
    const existing = actor.itemTypes.skill.find(
      s => s.name.trim().toLowerCase() === name.trim().toLowerCase()
    );
    if (existing && level !== "inability") {
      const raised = raiseSkillLevel(existing.system.level);
      if (raised !== existing.system.level) {
        raisedNow.push({ id: existing.id, from: existing.system.level, to: raised });
        await existing.update({ "system.level": raised });
      }
    } else if (!existing) {
      created.push({
        name: name.trim(),
        type: "skill",
        system: { level },
        flags: { cypher: { creation: true } }
      });
    }
  }

  const equipment = [];
  for (const { uuid, quantity = 1 } of result.equipment) {
    const [item] = await resolveItems([uuid]);
    if (!item) continue;
    const data = item.toObject();
    delete data._id;
    foundry.utils.setProperty(data, "flags.cypher.creation", true);
    foundry.utils.setProperty(data, "_stats.compendiumSource", item.uuid);
    if (quantity > 1 && "quantity" in data.system) data.system.quantity = quantity;
    equipment.push(data);
  }
  await actor.setFlag("cypher", "creationRaised", raisedNow);
  if (created.length || equipment.length)
    await actor.createEmbeddedDocuments("Item", [...created, ...equipment]);
  return actor;
}
