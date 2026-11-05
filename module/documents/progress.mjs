/**
 * Character progression at the table: XP awards, advancements, new tiers and character arcs.
 * Every action posts one short progress card to chat, so the GM sees what changed without having to
 * approve it. Hand edits on the sheet post a card of their own (logSheetChanges).
 */
import { CHAT_TEMPLATES } from "../chat.mjs";
import { changeLine, mergeChanges, sheetChanges, trackedValues } from "../helpers/sheet-log.mjs";
import {
  canBuyAdvancement,
  freeAbilitiesAt,
  resourcePointsFor,
  tierComplete
} from "../rules/advancement.mjs";
import { raiseSkillLevel } from "../rules/creation.mjs";
import { arcReward, newArcCost, spendXP } from "../rules/xp.mjs";
import { SYSTEM_ID, automation } from "../settings.mjs";
import { grantedAbility, resolveItems } from "./sentence.mjs";

const { renderTemplate } = foundry.applications.handlebars;
const t = (key, data) => (data ? game.i18n.format(key, data) : game.i18n.localize(key));

/**
 * Post a progress card.
 * @param {object} card
 * @param {Actor} [card.actor]   The character it is about (the speaker).
 * @param {string} card.icon     Font Awesome icon class.
 * @param {string} [card.title]  Without one, the icon sits beside the lines.
 * @param {string[]} [card.lines]
 * @param {string} [card.reason]
 * @param {string} [card.xp]     XP line, e.g. "−4 XP (3 left)".
 * @returns {Promise<ChatMessage>}
 */
export async function postProgress({ actor, ...card }) {
  const speaker = actor
    ? ChatMessage.implementation.getSpeaker({ actor })
    : ChatMessage.implementation.getSpeaker({ alias: game.user.name });
  // Advance tier off: the card keeps what it shows, so its Advance button can render it again.
  const advance = card.advanceTo ? { advanceTier: { actor: actor.uuid, tier: card.advanceTo, card } } : {};
  return ChatMessage.implementation.create({
    speaker,
    content: await renderTemplate(CHAT_TEMPLATES.progress, card),
    flags: { [SYSTEM_ID]: { progress: true, ...advance } }
  });
}

/** "−4 XP (3 left)" or "+2 XP (5 total)". */
function xpLine(change, total) {
  return t(change < 0 ? "CYPHER.Progress.XPSpent" : "CYPHER.Progress.XPGained", {
    xp: Math.abs(change),
    total
  });
}

/* -------------------------------------------- */
/*  XP                                          */
/* -------------------------------------------- */

/**
 * Story award: the GM gives XP to several characters at once, with one card.
 * @param {Actor[]} actors
 * @param {number} amount
 * @param {string} [reason]
 * @returns {Promise<ChatMessage|null>}
 */
export async function awardStoryXP(actors, amount, reason = "") {
  if (!game.user.isGM) return warn("CYPHER.Warning.gmOnly");
  const characters = actors.filter(actor => actor?.type === "character");
  if (!characters.length || !(amount > 0)) return null;
  for (const actor of characters) await actor.update({ "system.xp": actor.system.xp + amount });
  return postProgress({
    icon: "fa-trophy",
    title: t("CYPHER.Progress.StoryAward", { xp: amount }),
    lines: [t("CYPHER.Progress.AwardedTo", { names: listFormat(characters.map(actor => actor.name)) })],
    reason: reason.trim()
  });
}

/**
 * Spend XP on something with no button of its own, such as a lucky shot.
 * @param {Actor} actor
 * @param {number} amount
 * @param {string} [reason]
 * @returns {Promise<ChatMessage|null>}
 */
export async function spendFreeXP(actor, amount, reason = "") {
  const cost = Math.trunc(amount);
  if (!(cost > 0)) return null;
  const spent = spendXP(actor.system.xp, cost);
  if (!spent.ok) return warn(`CYPHER.Warning.${spent.reason}`);
  await actor.update({ "system.xp": spent.xp });
  return postProgress({
    actor,
    icon: "fa-coins",
    title: t("CYPHER.Progress.SpendsXP", { name: actor.name, xp: cost }),
    reason: reason.trim(),
    xp: xpLine(-cost, spent.xp)
  });
}

/* -------------------------------------------- */
/*  Recoveries                                  */
/* -------------------------------------------- */

/**
 * Start a new day: all four recoveries are available again (p. 302). With none used there's nothing
 * to tell.
 * @param {Actor} actor
 * @returns {Promise<ChatMessage|null>}
 */
export async function startNewDay(actor) {
  const keys = Object.keys(CONFIG.CYPHER.recoveries);
  const used = keys.some(key => actor.system.recoveries[key]);
  if (!used) return null;
  await actor.update(Object.fromEntries(keys.map(key => [`system.recoveries.${key}`, false])));
  if (actor.system.needsCreation) return null;
  return postProgress({
    actor,
    icon: "fa-sun",
    title: t("CYPHER.Progress.NewDay", { name: actor.name })
  });
}

/* -------------------------------------------- */
/*  Hand edits                                  */
/* -------------------------------------------- */

/** How long to wait for more clicks before posting, so that three clicks on + make one card. */
const SHEET_LOG_DELAY = 1500;

/** Hand edits waiting to be posted, by actor. */
const pendingLogs = new Map();

/**
 * Make a hand edit on a character's sheet and tell the table what it changed. A character with no
 * sentence yet is still being built, so there's nothing to tell.
 * @param {Actor} actor
 * @param {() => Promise<*>} change
 * @returns {Promise<*>}  What the change returned.
 */
export async function logSheetChanges(actor, change) {
  const before = trackedValues(actor._source.system);
  const result = await change();
  if (actor.system.needsCreation) return result;
  const changes = sheetChanges(before, trackedValues(actor._source.system));
  if (changes.length) queueSheetLog(actor, changes);
  return result;
}

/**
 * @param {Actor} actor
 * @param {object[]} changes
 */
function queueSheetLog(actor, changes) {
  const pending = pendingLogs.get(actor);
  clearTimeout(pending?.timer);
  const merged = mergeChanges(pending?.changes ?? [], changes);
  const timer = setTimeout(() => {
    pendingLogs.delete(actor);
    if (!merged.length) return;
    postProgress({
      actor,
      icon: "fa-pen",
      lines: merged.map(change => changeLine(change, t))
    });
  }, SHEET_LOG_DELAY);
  pendingLogs.set(actor, { changes: merged, timer });
}

/* -------------------------------------------- */
/*  Advancements                                */
/* -------------------------------------------- */

/**
 * @typedef {object} AdvancementChoice
 * @property {Record<string, number>} [pools]  Increasing Capabilities: 4 points split among the Pools.
 * @property {string} [stat]                   Moving Toward Perfection: the Edge raised.
 * @property {string} [variant]                Skill: a key of CYPHER.skillAdvancements.
 * @property {string} [name]                   Skill "train": the skill's name.
 * @property {string} [itemId]                 Skill "specialize"/"cancelInability": the skill;
 *                                             "ability": the ability to be trained in.
 * @property {boolean} [combat]                Skill in attacking or defending (tier warning only).
 * @property {boolean} [attack]                The ability trained in is an attack (tier warning only).
 * @property {string} [option]                 Other: a key of CYPHER.advancementOthers.
 * @property {string} [uuid]                   Other "focus"/"genre": the ability taken.
 */

/**
 * Buy an advancement with 4 XP, apply it, gain resource points and, after the fourth of the tier,
 * reach the next tier.
 * @param {Actor} actor
 * @param {string} key  A key of CYPHER.advancements.
 * @param {AdvancementChoice} [choice]
 * @returns {Promise<ChatMessage|null>}
 */
export async function buyAdvancement(actor, key, choice = {}) {
  const { CYPHER } = CONFIG;
  const { system } = actor;
  const check = canBuyAdvancement(system, key, choice);
  if (!check.ok) return warn(`CYPHER.Warning.${check.reason}`);

  const source = actor._source.system;
  const update = {};
  const lines = [];
  const option = key === "other" ? choice.option : null;

  if (key === "capabilities") {
    const pools = choice.pools ?? {};
    const total = Object.values(pools).reduce((sum, n) => sum + (Number(n) || 0), 0);
    if (total !== CYPHER.capabilityPoints) return warn("CYPHER.Warning.capabilityPoints");
    for (const [stat, points] of Object.entries(pools)) {
      if (!points) continue;
      update[`system.pools.${stat}.max`] = source.pools[stat].max + points;
      update[`system.pools.${stat}.value`] = source.pools[stat].value + points;
      lines.push(t("CYPHER.Progress.PoolPoints", { points, stat: t(CYPHER.stats[stat]) }));
    }
  } else if (key === "perfection") {
    if (!(choice.stat in CYPHER.stats)) return warn("CYPHER.Warning.chooseStat");
    update[`system.pools.${choice.stat}.edge`] = source.pools[choice.stat].edge + 1;
    lines.push(t("CYPHER.Progress.EdgeUp", { stat: t(CYPHER.stats[choice.stat]) }));
  } else if (key === "effort") {
    update["system.effort"] = source.effort + 1;
    lines.push(t("CYPHER.Progress.EffortUp", { effort: source.effort + 1 }));
  } else if (key === "skill") {
    const line = await skillAdvancement(actor, choice);
    if (!line) return null;
    lines.push(line);
  } else if (key === "other") {
    const line = await otherAdvancement(actor, choice, update);
    if (!line) return null;
    lines.push(line);
  }

  const points = resourcePointsFor(system.tier);
  const xp = system.xp - CYPHER.advancementCost;
  update["system.xp"] = xp;
  update[`system.advancements.${key}`] = true;
  if (option) update["system.advancements.otherChoice"] = option;
  update["system.resourcePoints"] = source.resourcePoints + points;
  await actor.update(update);
  lines.push(
    t(points === 1 ? "CYPHER.Progress.ResourcePoint" : "CYPHER.Progress.ResourcePoints", { points })
  );
  for (const warning of check.warnings) lines.push(t(`CYPHER.Progress.Warning.${warning}`));

  const name = t(CYPHER.advancements[key]) + (option ? ` (${t(CYPHER.advancementOthers[option])})` : "");
  // The fourth advancement completes the tier. With Advance tier off, the card offers the step.
  const complete = tierComplete(actor.system.advancements);
  const advance = complete && automation("advanceTier");
  const message = await postProgress({
    actor,
    icon: "fa-arrow-trend-up",
    title: t("CYPHER.Progress.Bought", { name: actor.name, advancement: name }),
    lines,
    xp: xpLine(-CYPHER.advancementCost, xp),
    advanceTo: complete && !advance ? actor.system.tier + 1 : null
  });
  if (advance) await advanceTier(actor);
  return message;
}

/**
 * Apply a Skill advancement.
 * @param {Actor} actor
 * @param {AdvancementChoice} choice
 * @returns {Promise<string|null>}  The card line, or null if the choice is incomplete.
 */
async function skillAdvancement(actor, { variant, name, itemId }) {
  const skills = actor.itemTypes.skill;
  if (variant === "train" || variant === "ability") {
    const skillName = variant === "ability" ? actor.items.get(itemId)?.name : name?.trim();
    if (!skillName) return warn("CYPHER.Warning.chooseSkill");
    const existing = skills.find(skill => skill.name.trim().toLowerCase() === skillName.toLowerCase());
    if (existing) {
      // Already trained: being trained again makes it specialized (p. 20), but never expert.
      const level = raiseSkillLevel(existing.system.level);
      if (level === existing.system.level) return warn("CYPHER.Warning.skillMaxed");
      await existing.update({ "system.level": level });
    } else {
      await actor.createEmbeddedDocuments("Item", [
        { name: skillName, type: "skill", system: { level: "trained" } }
      ]);
    }
    return t("CYPHER.Progress.SkillTrained", { skill: skillName });
  }
  const skill = actor.items.get(itemId);
  if (skill?.type !== "skill") return warn("CYPHER.Warning.chooseSkill");
  const level = raiseSkillLevel(skill.system.level);
  if (level === skill.system.level) return warn("CYPHER.Warning.skillMaxed");
  await skill.update({ "system.level": level });
  return t("CYPHER.Progress.SkillLevel", {
    skill: skill.name,
    level: t(CONFIG.CYPHER.skillLevels[level].label)
  });
}

/**
 * Apply an "Other" advancement, adding what changes on the actor to `update`.
 * @param {Actor} actor
 * @param {AdvancementChoice} choice
 * @param {object} update
 * @returns {Promise<string|null>}
 */
async function otherAdvancement(actor, { option, uuid, name }, update) {
  const { CYPHER } = CONFIG;
  switch (option) {
    case "recovery":
      update["system.recoveries.bonus"] =
        actor._source.system.recoveries.bonus + CYPHER.recoveryAdvancementBonus;
      return t("CYPHER.Progress.RecoveryBonus", { bonus: CYPHER.recoveryAdvancementBonus });
    case "armor":
    case "weapons": {
      const kind = option;
      update[`system.proficiencies.${kind}`] = Object.keys(CYPHER.weaponWeights);
      return t(`CYPHER.Progress.All${kind === "armor" ? "Armor" : "Weapons"}`);
    }
    case "focus":
    case "genre": {
      // A Real World character's genre advancement is a skill (p. 40).
      if (option === "genre" && actor.system.sentence.realWorld) {
        return skillAdvancement(actor, { variant: "train", name });
      }
      const ability = await addAbility(actor, option, uuid);
      return ability ? t("CYPHER.Progress.AbilityGained", { ability: ability.name }) : null;
    }
    default:
      return warn("CYPHER.Warning.chooseOption");
  }
}

/**
 * Add a focus or genre ability to the character. Focus abilities are tied to the focus, so that
 * replacing the focus takes them away too.
 * @param {Actor} actor
 * @param {"focus"|"genre"} kind
 * @param {string} uuid
 * @returns {Promise<Item|null>}
 */
async function addAbility(actor, kind, uuid) {
  const [ability] = uuid ? await resolveItems([uuid]) : [];
  if (ability?.type !== "ability") return warn("CYPHER.Warning.chooseAbility");
  // Focus abilities are of the character's tier or lower (p. 315).
  if (kind === "focus" && ability.system.tier > actor.system.tier) return warn("CYPHER.Warning.abilityTier");
  const focus = actor.system.sentence.focus;
  let data;
  if (kind === "focus" && focus) data = grantedAbility(ability, focus);
  else {
    data = ability.toObject();
    delete data._id;
    foundry.utils.setProperty(data, "_stats.compendiumSource", ability.uuid);
    data.system.origin = kind;
  }
  const [created] = await actor.createEmbeddedDocuments("Item", [data]);
  return created ?? null;
}

/**
 * Reach the next tier: the advancements open again, and the free abilities of the new tier wait to
 * be chosen.
 * @param {Actor} actor
 * @returns {Promise<ChatMessage>}
 */
export async function advanceTier(actor) {
  const tier = actor.system.tier + 1;
  const { sentence } = actor.system;
  const free = freeAbilitiesAt(tier, { realWorld: sentence.realWorld, hasFocus: !!sentence.focus });
  const pending = pendingAbilities(actor);
  const reset = Object.fromEntries(Object.keys(CONFIG.CYPHER.advancements).map(key => [key, false]));
  await actor.update({
    "system.tier": tier,
    "system.advancements": { ...reset, otherChoice: "" },
    [`flags.${SYSTEM_ID}.pendingAbilities`]: {
      focus: pending.focus + free.focus,
      genre: pending.genre + free.genre
    }
  });
  const lines = [];
  if (free.focus) lines.push(t("CYPHER.Progress.PendingFocus"));
  if (free.genre)
    lines.push(t(sentence.realWorld ? "CYPHER.Progress.PendingSkill" : "CYPHER.Progress.PendingGenre"));
  return postProgress({
    actor,
    icon: "fa-stairs",
    title: t("CYPHER.Progress.NewTier", { name: actor.name, tier }),
    lines
  });
}

/**
 * Free abilities still to be chosen after reaching a tier.
 * @param {Actor} actor
 * @returns {{focus: number, genre: number}}
 */
export function pendingAbilities(actor) {
  const pending = actor.getFlag(SYSTEM_ID, "pendingAbilities") ?? {};
  return { focus: pending.focus ?? 0, genre: pending.genre ?? 0 };
}

/**
 * Take one of the free abilities of a new tier.
 * @param {Actor} actor
 * @param {"focus"|"genre"} kind
 * @param {string} uuid
 * @returns {Promise<ChatMessage|null>}
 */
export async function pickFreeAbility(actor, kind, uuid) {
  const pending = pendingAbilities(actor);
  if (!(pending[kind] > 0)) return warn("CYPHER.Warning.noPendingAbility");
  const ability = await addAbility(actor, kind, uuid);
  if (!ability) return null;
  await actor.setFlag(SYSTEM_ID, "pendingAbilities", { ...pending, [kind]: pending[kind] - 1 });
  return postProgress({
    actor,
    icon: "fa-bolt",
    title: t("CYPHER.Progress.FreeAbility", { name: actor.name, ability: ability.name })
  });
}

/**
 * Take the free genre pick of a Real World character: a skill, trained or, if already trained,
 * specialized (p. 40).
 * @param {Actor} actor
 * @param {string} name  The skill.
 * @returns {Promise<ChatMessage|null>}
 */
export async function pickGenreSkill(actor, name) {
  const pending = pendingAbilities(actor);
  if (!(pending.genre > 0)) return warn("CYPHER.Warning.noPendingAbility");
  const line = await skillAdvancement(actor, { variant: "train", name });
  if (!line) return null;
  await actor.setFlag(SYSTEM_ID, "pendingAbilities", { ...pending, genre: pending.genre - 1 });
  return postProgress({
    actor,
    icon: "fa-graduation-cap",
    title: t("CYPHER.Progress.GenreSkill", { name: actor.name }),
    lines: [line]
  });
}

/* -------------------------------------------- */
/*  Character arcs                              */
/* -------------------------------------------- */

/**
 * Start a character arc. The first arc a character takes is free; later ones cost 1 XP.
 * @param {Actor} actor
 * @param {{name: string, description?: string}} arc
 * @returns {Promise<ChatMessage|null>}
 */
export async function startArc(actor, { name, description = "" }) {
  if (!name?.trim()) return warn("CYPHER.Warning.arcName");
  const arcs = actor.system.toObject().arcs;
  const first = arcs.length === 0;
  const cost = newArcCost({ first });
  const spent = spendXP(actor.system.xp, cost);
  if (!spent.ok) return warn(`CYPHER.Warning.${spent.reason}`);
  arcs.push({
    id: foundry.utils.randomID(),
    name: name.trim(),
    description,
    steps: 0,
    status: "active",
    free: first
  });
  await actor.update({ "system.arcs": arcs, "system.xp": spent.xp });
  return postProgress({
    actor,
    icon: "fa-route",
    title: t("CYPHER.Progress.ArcStarted", { name: actor.name, arc: name.trim() }),
    xp: cost ? xpLine(-cost, spent.xp) : t("CYPHER.Progress.FirstArcFree")
  });
}

/**
 * Something happens in a character arc: a step, the climax or the resolution. The GM decides, and
 * the character gets the XP of the arc (1 per step, 4 or 2 at the climax, 1 at the resolution).
 * Abandoning an arc is the player's choice and costs nothing.
 * @param {Actor} actor
 * @param {string} id
 * @param {"step"|"climaxSuccess"|"climaxFailure"|"resolution"|"abandon"} event
 * @returns {Promise<ChatMessage|null>}
 */
export async function arcEvent(actor, id, event) {
  const arcs = actor.system.toObject().arcs;
  const arc = arcs.find(a => a.id === id);
  if (!arc) return null;
  if (event !== "abandon" && !game.user.isGM) return warn("CYPHER.Warning.gmOnly");
  const allowed = {
    step: arc.status === "active",
    climaxSuccess: arc.status === "active",
    climaxFailure: arc.status === "active",
    resolution: arc.status === "succeeded",
    abandon: ["active", "succeeded"].includes(arc.status)
  };
  if (!allowed[event]) return warn("CYPHER.Warning.arcState");

  const statuses = {
    climaxSuccess: "succeeded",
    climaxFailure: "failed",
    resolution: "resolved",
    abandon: "abandoned"
  };
  if (event === "step") arc.steps += 1;
  else arc.status = statuses[event];
  const xp = event === "abandon" ? 0 : arcReward(event);
  const total = actor.system.xp + xp;
  await actor.update({ "system.arcs": arcs, "system.xp": total });
  return postProgress({
    actor,
    icon: event === "abandon" ? "fa-xmark" : "fa-route",
    title: t(`CYPHER.Progress.Arc.${event}`, { name: actor.name, arc: arc.name }),
    xp: xp ? xpLine(xp, total) : ""
  });
}

/* -------------------------------------------- */
/*  Helpers                                     */
/* -------------------------------------------- */

/** @param {string[]} names */
function listFormat(names) {
  return game.i18n.getListFormatter().format(names);
}

/** @param {string} key */
function warn(key) {
  ui.notifications.warn(t(key));
  return null;
}
