import { askChoice } from "../applications/dialogs.mjs";
import TaskDialog from "../applications/task-dialog.mjs";
import { ACTOR_ICONS, PARTY_ICON, PARTY_TOKEN, replacementActorIcon } from "../rules/item-icons.mjs";
import { renderAttackCard } from "../chat/attack-card.mjs";
import { renderCostCard } from "../chat/cost-card.mjs";
import { autoApplyDamage } from "../chat/damage.mjs";
import { renderIntrusionCard } from "../chat/intrusion-card.mjs";
import { patchTask, renderRoutineCard } from "../chat/task-message.mjs";
import { defenseApplication, spendPlan } from "../rules/automation.mjs";
import { showScrollingChanges } from "../canvas/scrolling-text.mjs";
import {
  defeatedChange,
  rememberDead,
  rememberScrolling,
  scrollingChanges,
  scrollingSnapshot,
  shouldSnapshot
} from "../rules/canvas.mjs";
import TaskRoll from "../rolls/task-roll.mjs";
import { damageVehiclePart, stateChange, targetableParts } from "../rules/vehicle.mjs";
import { postVehiclePartCard } from "../chat/vehicle-card.mjs";
import { canShieldBlock, damageNPC, defenseSkill, shieldTakesWound } from "../rules/combat.mjs";
import {
  healingSkill,
  nextRecovery,
  rally,
  recoveryPoints,
  settleRecovery,
  settleTreatment,
  treatment
} from "../rules/recovery.mjs";
import {
  applyEdge,
  initiativeFormula,
  initiativeSteps,
  resolveTask,
  taskCost,
  validateEffort
} from "../rules/task.mjs";
import {
  activeRules,
  applyRules,
  armorSpeedRule,
  attackRules,
  cooperativeDefenseRules,
  defenseRules,
  effortDamagePerLevel,
  modificationRules,
  presetRules,
  untickedRules,
  weaponRules,
  weaponStats,
  woundRule
} from "../rules/attack.mjs";
import { effectRules, endedByRecovery, templateCopy, templateTarget } from "../rules/effects.mjs";
import { abilityHazard, attackItemData, followUpsOf } from "../rules/creature-ability.mjs";
import { postItemEffects } from "../chat/effect-cards.mjs";
import { deferredDefense } from "../rules/roll-request.mjs";
import { hitTaken, shieldAllowed, undoHit } from "../rules/defense-card.mjs";
import { attackDifficulty, deadStatusChange } from "../rules/npc.mjs";
import { damagePool, desperateAction, healWounds, takeWounds } from "../rules/wounds.mjs";
import { gmIntrusionXP, spendXP } from "../rules/xp.mjs";
import { tierComplete } from "../rules/advancement.mjs";
import { distributeFromCard, renderRecoveryCard } from "../chat/reroll-cards.mjs";
import { applyCreation } from "./creation.mjs";
import * as progress from "./progress.mjs";
import {
  addSentenceItem,
  applySentenceBenefits,
  applySentenceItem,
  removeSentenceItem
} from "./sentence.mjs";
import { SYSTEM_ID, automation, currentLimits, getSetting, horrorRange } from "../settings.mjs";
import { canPush, shiftRules } from "../rules/superhero.mjs";

/** Characters advancing a tier right now, so two clicks can't advance twice. */
const ADVANCING = new Set();

/**
 * Actor document for Cypher. Data lives in the type data models; this class holds the
 * actions players and the GM take with an actor. The rules themselves are in module/rules/.
 */
export default class CypherActor extends Actor {
  /**
   * A Party made by hand gets the same images as the one the system creates: the emblem as portrait and its
   * ring-ready cut as token. The other types get the system's icon for them.
   * @override
   */
  static getDefaultArtwork(actorData = {}) {
    const artwork = super.getDefaultArtwork(actorData);
    const icon = ACTOR_ICONS[actorData.type];
    if (icon) return { ...artwork, img: icon, texture: { ...artwork.texture, src: icon } };
    if (actorData.type !== "party") return artwork;
    return { ...artwork, img: PARTY_ICON, texture: { ...artwork.texture, src: PARTY_TOKEN } };
  }

  /**
   * Actors that still have a Foundry default image, and their tokens, get the system's icon for their type.
   * Run by the active GM when the world is ready; a chosen image is kept.
   * @returns {Promise<void>}
   */
  static async migrateDefaultArtwork() {
    if (!game.user.isActiveGM) return;
    const updates = [];
    for (const { id, type, _source } of game.actors) {
      const update = {};
      const img = replacementActorIcon(type, _source.img);
      const src = replacementActorIcon(type, _source.prototypeToken.texture.src);
      if (img) update.img = img;
      if (src) update["prototypeToken.texture.src"] = src;
      if (img || src) updates.push({ _id: id, ...update });
    }
    if (updates.length) await Actor.implementation.updateDocuments(updates);
    for (const scene of game.scenes) {
      const tokens = scene.tokens
        .map(token => ({
          _id: token.id,
          "texture.src": replacementActorIcon(token.actor?.type, token._source.texture.src)
        }))
        .filter(token => token["texture.src"]);
      if (tokens.length) await scene.updateEmbeddedDocuments("Token", tokens);
    }
  }

  /**
   * Clear the rule changes from effects (`cypher.ease` and the others) before the effects run; the change
   * handler collects them into `appliedRules`, read by `rulesFor`. Not a class field: data is prepared in
   * the constructor, before field initializers run.
   * @override
   */
  prepareBaseData() {
    this.appliedRules = [];
    super.prepareBaseData();
  }

  /**
   * Remember whether a character was dead and the values that make scrolling text, so every client can tell
   * what changed after the update.
   * @override
   */
  async _preUpdate(changes, options, user) {
    if ((await super._preUpdate(changes, options, user)) === false) return false;
    if (this.type === "character") rememberDead(options, this.id, this.system.dead);
    if (this.type === "npc" && foundry.utils.hasProperty(changes, "system.health.value")) {
      options.cypherNpcHealth ??= {};
      options.cypherNpcHealth[this.id] = this.system.health.value;
    }
    if (shouldSnapshot(this.type, changes)) {
      rememberScrolling(options, this.id, scrollingSnapshot(this.type, this.system));
    }
  }

  /** @override */
  _onUpdate(changed, options, userId) {
    super._onUpdate(changed, options, userId);
    const before = options.cypherOldValues?.[this.id];
    showScrollingChanges(this, scrollingChanges(before, scrollingSnapshot(this.type, this.system), changed));
    if (this.type === "npc") return this.#updateDeadStatus(options, userId);
    if (this.type !== "character") return;
    for (const token of this.getActiveTokens())
      token.renderFlags.set({ refreshBars: true, redrawEffects: true });
    if (game.users.activeGM?.isSelf && automation("markDefeated")) {
      const change = defeatedChange(options.cypherWasDead?.[this.id], this.system.dead);
      if (change) this.#setDefeated(change === "mark");
    }
  }

  /**
   * An NPC at 0 health gets the core `dead` status, and loses it when healed above 0 (INT-23). The GM
   * changes it by hand on the token HUD for another outcome. Runs on the updating user's client only.
   * @param {object} options  The update options, with the health before it.
   * @param {string} userId
   */
  #updateDeadStatus(options, userId) {
    if (userId !== game.user.id) return;
    const before = options.cypherNpcHealth?.[this.id];
    if (before === undefined) return;
    const change = deadStatusChange({ before, after: this.system.health.value });
    if (change === "add") this.toggleStatusEffect("dead", { active: true, overlay: true });
    else if (change === "remove") this.toggleStatusEffect("dead", { active: false });
  }

  /**
   * Mark or unmark this character's combatants as defeated, in every combat.
   * @param {boolean} defeated
   * @returns {Promise<void>}
   */
  async #setDefeated(defeated) {
    for (const combat of game.combats) {
      const updates = combat.combatants
        .filter(combatant => combatant.actorId === this.id && combatant.defeated !== defeated)
        .map(combatant => ({ _id: combatant.id, defeated }));
      if (updates.length) await combat.updateEmbeddedDocuments("Combatant", updates);
    }
  }

  /**
   * Turn the attacks of old NPCs (`system.attacks`, before 0.2) into attack items, once, on the active GM:
   * world actors and unlinked tokens. The item keeps the attack's id, so cards and links still find it.
   * @returns {Promise<void>}
   */
  static async migrateNpcAttacks() {
    if (!game.user.isActiveGM) return;
    const unnamed = game.i18n.localize("CYPHER.Sheet.UnnamedAttack");
    const actors = [
      ...game.actors.filter(actor => actor.type === "npc"),
      // Unlinked tokens whose own data still holds old attacks.
      ...game.scenes.contents.flatMap(scene =>
        scene.tokens
          .filter(token => !token.actorLink && token.delta?._source.system?.attacks?.length)
          .map(token => token.actor)
          .filter(actor => actor?.type === "npc")
      )
    ];
    let count = 0;
    for (const actor of actors) {
      const legacy = actor._source.system.attacks ?? [];
      if (!legacy.length) continue;
      const items = legacy
        .filter(attack => !actor.items.has(attack.id))
        .map((attack, index) => attackItemData(attack, index, unnamed));
      if (items.length) await actor.createEmbeddedDocuments("Item", items, { keepId: true });
      await actor.update({ "system.attacks": [] });
      count++;
    }
    if (count) console.log(`Cypher | migrated the attacks of ${count} NPCs to attack items`);
  }

  /**
   * Save arcs migrated from the old single arc text, so that every client keeps the same list.
   * Run once by the GM when the world is ready.
   * @returns {Promise<void>}
   */
  static async persistMigratedArcs() {
    if (!game.user.isActiveGM) return;
    const legacy = CONFIG.Actor.dataModels.character.LEGACY_ARC_ID;
    const updates = game.actors
      .filter(actor => actor.type === "character" && actor._source.system.arcs.some(arc => arc.id === legacy))
      .filter(actor => !actor.getFlag(SYSTEM_ID, "arcsMigrated"))
      .map(actor => ({
        _id: actor.id,
        "system.arcs": actor._source.system.arcs,
        [`flags.${SYSTEM_ID}.arcsMigrated`]: true
      }));
    if (updates.length) await Actor.implementation.updateDocuments(updates);
  }

  /**
   * Save, once per world, the currency migrated in memory from free text to a number (with any other
   * text moved to the notes), so a later edit of the notes alone cannot add that text again.
   */
  static async persistMigratedCurrency() {
    if (!game.user.isActiveGM || game.settings.get(SYSTEM_ID, "currencyMigrated")) return;
    const updates = game.actors
      .filter(actor => actor.type === "character")
      .map(actor => ({
        _id: actor.id,
        "system.currency": actor._source.system.currency,
        "system.notes": actor._source.system.notes
      }));
    if (updates.length) await Actor.implementation.updateDocuments(updates);
    await game.settings.set(SYSTEM_ID, "currencyMigrated", true);
  }

  /* -------------------------------------------- */
  /*  Tasks                                       */
  /* -------------------------------------------- */

  /**
   * @typedef {object} TaskOptions
   * @property {string} [stat="might"]
   * @property {number} [difficulty=0]
   * @property {string|null} [skill]          Id of an embedded skill item.
   * @property {number} [assets=0]
   * @property {{ease?: number, damage?: number, ability?: number, free?: number}} [effort]  `ability`: levels on
   *   the ability's own options.
   * @property {number} [ease=0]              Easing that isn't an asset.
   * @property {number} [hinder=0]            Hindrance besides the rule rows (wounds are a row).
   * @property {number} [abilityCost=0]       Pool cost of the ability used.
   * @property {boolean} [abilityOptions=false]  Whether Effort can go to the ability's own options.
   * @property {boolean} [attack=false]       Whether the task is an attack.
   * @property {number|null} [damage=null]    Base damage on a hit; null when it deals none (no Effort on it).
   * @property {boolean} [damageField=false]  Whether the dialog lets the player change the damage.
   * @property {string} [label]
   * @property {boolean} [dialog=true]        Whether to let the player adjust the task first.
   * @property {"block"|"dodge"|null} [defense]  The defense being rolled, if any (dodge already carries the armor penalty).
   * @property {import("../rules/attack.mjs").TaskRule[]} [rules]  Suggested rules; detected from the actor if omitted.
   * @property {{messageId: string, visibility: string, revealed: boolean, requestedStat: string|null, hint: string}} [request]  The GM's roll request this answers.
   * @property {{stat?: boolean, difficulty?: "locked"|"hidden"}} [dialogLock]  What the dialog doesn't let the player change or see.
   */

  /**
   * @typedef {object} RoutineTask
   * @property {true} routine
   * @property {import("../rolls/task-roll.mjs").TaskData} task
   * @property {{success: true}} outcome
   * @property {string} messageId
   */

  /**
   * Attempt a task: resolve the difficulty, spend Pool points, roll a d20 and post the result.
   * A 20 gives the points back. A task eased to difficulty 0 is routine: it succeeds without a roll
   * (though the GM can still intrude).
   * @param {TaskOptions} [options]
   * @returns {Promise<TaskRoll|RoutineTask|null>}  The evaluated roll or the routine result, or null
   *                                                if cancelled or not allowed.
   */
  async rollTask(options = {}) {
    if (!this.#requireCharacter()) return null;
    let config = {
      stat: "might",
      // The GM doesn't have to announce it (p. 7), so a free roll starts without one.
      difficulty: null,
      skill: null,
      assets: 0,
      ease: 0,
      hinder: 0,
      abilityCost: 0,
      attack: false,
      damage: null,
      label: "",
      // The dialog's Spend from Pool box starts from the Spend costs setting.
      spend: automation("spendCosts"),
      ...options,
      effort: { ease: 0, damage: 0, ability: 0, free: 0, ...options.effort }
    };
    config.rules ??= this.rulesFor({
      stat: config.stat,
      defense: config.defense,
      context: config.context ?? { kind: "stat", stat: config.stat }
    });
    if (!options.isDefense) config.rules = [...config.rules, ...this.#targetModificationRules(config)];
    if (options.dialog !== false) {
      config = await TaskDialog.prompt(this, config);
      if (!config) return null;
    }
    if (!config.attack || config.damage === null) config.effort.damage = 0;
    if (!config.abilityOptions) config.effort.ability = 0;

    const pool = this.system.pools[config.stat];
    if (!pool) throw new Error(`Unknown stat: ${config.stat}`);
    // Really impossible tasks and Superheroics (spec §6.7): the limits of this roll, read now.
    const limits = currentLimits(this, config.stat);
    // A push (p. 130) gives two free levels on the Superheroics Pool only, and only when Effort is applied.
    const push =
      config.push && canPush(this.system.superhero, config.stat) ? CONFIG.CYPHER.superhero.pushLevels : 0;
    const effort = validateEffort({ ...config.effort, push }, limits.effort, limits);
    if (!effort.valid) return this.#warn(`CYPHER.Warning.${effort.reason}`);
    const cost = taskCost({ abilityCost: config.abilityCost, effortLevels: effort.paid, edge: pool.edge });
    // Spend from Pool unchecked: nothing is subtracted, the card offers to spend it, and the GM may allow
    // a roll the Pool can't pay for (a warning only). With no dialog, the Spend costs setting decides.
    const spend = config.spend !== false;
    const base = taskCost({ abilityCost: config.abilityCost, effortLevels: effort.paid });
    const plan = spendPlan({ cost, base, value: pool.value, spend });
    if (plan.warn) this.#warn(`CYPHER.Warning.${plan.warn}`);
    if (plan.refuse) return null;

    const skill = this.items.get(config.skill);
    // Suggested rules the player left checked (and that fit the final stat) add to the manual modifiers.
    const applied = applyRules(config.rules, config.stat);
    // A lucky shot pays its XP here, once nothing can cancel the roll any more.
    const spent = spendXP(this.system.xp, applied.xp);
    if (!spent.ok) return this.#warn(`CYPHER.Warning.${spent.reason}`);
    if (applied.xp) await this.update({ "system.xp": spent.xp });
    const resolved = resolveTask(
      {
        ...config,
        // A ticked target modification sets the difficulty (the NPC acts as that level for this task).
        difficulty: applied.difficulty ?? config.difficulty,
        skill: skill?.system.steps ?? 0,
        assets: config.assets + applied.assets,
        ease: config.ease + applied.ease,
        hinder: config.hinder + applied.hinder
      },
      limits
    );
    // Damage rows (power shifts) add to the damage like Effort on damage.
    const damage =
      config.damage === null
        ? null
        : config.damage + config.effort.damage * effortDamagePerLevel(applied.area) + applied.damage;
    // INT-30: the push costs its wound whenever Effort is applied with it.
    const pushed = push > 0 && effort.levels > 0;

    const task = {
      stat: config.stat,
      label: config.label,
      // A defense's label already names its Pool (Block, Dodge, Intellect Defense): the card colours it.
      isDefense: !!options.isDefense,
      skill: skill?.name ?? null,
      ...resolved,
      effort: { ...config.effort, free: effort.free },
      // What the player chose, for the card; the sums above are all the rules need.
      choices: {
        skillLevel: skill?.system.level ?? null,
        assets: config.assets,
        ease: config.ease,
        hinder: config.hinder,
        // The wound row keeps its own line on the card, as before it was a row.
        woundHindrance:
          activeRules(config.rules, config.stat).find(rule => rule.key === "wounds")?.hinder ?? 0,
        rules: activeRules(config.rules, config.stat)
          .filter(rule => rule.key !== "wounds")
          .map(({ reason, data, source, ease, hinder, assets, damage }) => ({
            reason,
            data,
            source,
            ease,
            hinder,
            assets,
            damage: damage ?? 0
          })),
        // Detected rows left unticked (Pre-check rule rows off), for the card's "Not ticked" line.
        unticked: untickedRules(config.rules, config.stat)
      },
      cost,
      xpSpent: applied.xp,
      refunded: false,
      // Spend from Pool at the roll; Refund gives it back once (`costRefunded`).
      spend: !!spend,
      // Absent when the cost was spent at the roll (or on cards from before): the cost was spent.
      ...(plan.pending ? { costPending: true } : {}),
      damage,
      ignoreArmor: applied.ignoreArmor,
      area: applied.area,
      // Only attacks keep their targets, for Apply damage on the card.
      targets:
        config.attack || damage !== null ? [...game.user.targets].map(token => token.document.uuid) : [],
      // Damage on hit, read at the roll: the card applies its damage once the success is known.
      autoDamage: damage !== null && automation("damageOnHit"),
      actor: this.uuid,
      request: config.request ?? null,
      // Desperate Actions (p. 35): a hint on the card, decided at roll time. Defenses don't use an action
      // (p. 291), so they never qualify. Read from the options, not from what the dialog returns.
      desperate: getSetting("desperateActions") && !options.isDefense && desperateAction(this.system.wounds),
      // Horror Mode (INT-28): the range in force now; the card and any reroll read the die against it.
      horrorRange: horrorRange(),
      // Graduated success (GM's Guide p. 52): the card names the difficulty the die beat. Not for attacks
      // and defenses, where a roll either hits or doesn't.
      graduated:
        getSetting("graduatedSuccess") === true && !options.isDefense && !config.attack && damage === null,
      // Superheroics push (p. 130): its moderate wound is a cost, taken with the Pool points (INT-29: a 20
      // never removes it). With the cost left on the card, it waits for the card's button.
      ...(pushed ? { push: true, pushPending: !spend } : {})
    };
    const speaker = ChatMessage.implementation.getSpeaker({ actor: this });
    if (pushed && spend) await this.takePushWound();
    if (resolved.routine) return this.#routineTask({ ...task, routine: true }, speaker);

    const roll = new TaskRoll("1d20", {}, { task });
    await roll.evaluate();

    // A 20 makes the action free, so the points are never spent. A pending cost is never spent either.
    const refunded = plan.subtract && roll.outcome.free;
    roll.options.task.refunded = refunded;
    if (plan.subtract && !refunded)
      await this.update({ [`system.pools.${config.stat}.value`]: pool.value - cost });

    // The card already names the Pool, so only a label goes in the flavor.
    const message = await roll.toMessage({ speaker, flavor: config.label });
    roll.messageId = message.id;
    // Not awaited: a caller waiting on the roll doesn't wait on the GM writing the damage.
    autoApplyDamage(message).catch(console.error);
    return roll;
  }

  /**
   * Rules the system suggests for a task: the detected ones arrive checked when the Pre-check rule rows
   * automation is on, and are left out when it is off. Includes the weapon's rows when `weapon` is given, the armor penalty for Speed
   * tasks (INT-18) and the wound hindrance. The rows say which stat they
   * apply to, so the dialog re-evaluates them if the player changes the stat.
   * @param {object} [options]
   * @param {Item} [options.weapon]
   * @param {{area: boolean, ignoreArmor: boolean}} [options.abilityAttack]  The attack of an ability.
   * @param {"block"|"dodge"|null} [options.defense]
   * @param {boolean} [options.area]  Whether the defense is against an area attack.
   * @param {string} [options.defenseStat]  The stat of any defense, for the rows every defense can use.
   * @param {import("../rules/superhero.mjs").RollContext} [options.context]  What the roll is, for the
   *   power shift rows (spec §6.3); every entry point passes one.
   * @returns {import("../rules/attack.mjs").TaskRule[]}
   */
  rulesFor({ weapon, abilityAttack, defense, area, defenseStat, context } = {}) {
    // NPCs have no proficiencies: no suggested rows for them.
    const proficiencies = this.system.proficiencies;
    if (!proficiencies) return [];
    const rules = [];
    // A weapon, or a weapon artifact's block.
    const stats = weaponStats(weapon);
    if (stats) {
      const typeFamilies = this.itemTypes.type[0]?.system.weaponFamilies ?? [];
      rules.push(
        ...weaponRules(
          {
            weight: stats.weight,
            families: stats.families,
            inabilityCancelled: stats.inabilityCancelled
          },
          { weapons: proficiencies.weapons, typeFamilies }
        )
      );
    }
    if (abilityAttack) rules.push(...attackRules(abilityAttack));
    const armor = this.wornArmor;
    if (defense) rules.push(...defenseRules(defense, { armor: armor?.system, armorName: armor?.name, area }));
    if (defenseStat) rules.push(...cooperativeDefenseRules(defenseStat));
    const armorRule = armor && armorSpeedRule(armor.system, proficiencies.armor, { defense });
    if (armorRule) rules.push(armorRule);
    const wounds = woundRule(this.system.hindrance);
    if (wounds) rules.push(wounds);
    if (context) rules.push(...shiftRules(this.system.superhero, context));
    // Effects' rule changes: a row each, never summed without one (rows that do not fit the roll are dropped).
    rules.push(...effectRules(this.appliedRules, { ...context, itemId: context?.itemId ?? weapon?.id }));
    // With the Pre-check rule rows automation off the detected rows arrive unticked; the player ticks what applies.
    return presetRules(rules, automation("ruleRows"));
  }

  /**
   * The equipped armor that counts: the heaviest, if there are several.
   * @type {Item|null}
   */
  get wornArmor() {
    return this.itemTypes.armor
      .filter(a => a.system.equipped)
      .reduce((best, a) => (!best || a.system.steps > best.system.steps ? a : best), null);
  }

  /**
   * A routine task: spend the points (unless the cost is left pending) and post the automatic success.
   * @param {object} task
   * @param {object} speaker
   * @returns {Promise<RoutineTask>}
   */
  async #routineTask(task, speaker) {
    const pool = this.system.pools[task.stat];
    if (task.cost > 0 && !task.costPending)
      await this.update({ [`system.pools.${task.stat}.value`]: pool.value - task.cost });
    const message = await ChatMessage.implementation.create({
      speaker,
      content: await renderRoutineCard(task),
      flags: { [SYSTEM_ID]: { task } }
    });
    // A routine attack is a known success: Damage on hit applies it as for a rolled one (not awaited).
    autoApplyDamage(message).catch(console.error);
    return { routine: true, task, outcome: { success: true }, messageId: message.id };
  }

  /**
   * Post a cost left to spend by hand (initiative Effort with Spend costs off).
   * @param {string} stat
   * @param {number} amount
   * @param {string} label
   * @returns {Promise<ChatMessage>}
   */
  async #postCost(stat, amount, label) {
    const cost = { actor: this.uuid, stat, amount, label, pending: true };
    return ChatMessage.implementation.create({
      speaker: ChatMessage.implementation.getSpeaker({ actor: this }),
      content: await renderCostCard(cost),
      flags: { [SYSTEM_ID]: { cost } }
    });
  }

  /* -------------------------------------------- */
  /*  Intrusions and XP                           */
  /* -------------------------------------------- */

  /**
   * The GM intrudes on this character. Unless the intrusion is free (a roll of 1), the character
   * gets 2 XP and their player passes 1 to another player's character from the chat card.
   * @param {object} [options]
   * @param {boolean} [options.free=false]
   * @returns {Promise<ChatMessage|null>}
   */
  async gmIntrusion({ free = false, group = false } = {}) {
    if (!this.#requireCharacter()) return null;
    if (!game.user.isGM) return this.#warn("CYPHER.Warning.gmOnly");
    // A group intrusion gives each character 1 XP with nothing to share (GM p. 15).
    const recipients = group
      ? []
      : game.actors
          .filter(a => a.type === "character" && a.hasPlayerOwner && a !== this)
          .map(a => ({ uuid: a.uuid, name: a.name }));
    const xp = gmIntrusionXP({ free, group, hasRecipient: recipients.length > 0 });
    if (xp.award) await this.update({ "system.xp": this.system.xp + xp.award });
    const intrusion = {
      kind: "gmIntrusion",
      actor: this.uuid,
      actorName: this.name,
      free,
      award: xp.award,
      // A group intrusion has nothing to pass on, so its card says so instead of "keeps both".
      share: group ? "group" : xp.share ? "pending" : "none",
      recipients
    };
    return ChatMessage.implementation.create({
      speaker: ChatMessage.implementation.getSpeaker({ alias: game.user.name }),
      content: await renderIntrusionCard(intrusion),
      flags: { [SYSTEM_ID]: { intrusion } }
    });
  }

  /**
   * Propose a player intrusion. The GM accepts or refuses it from the chat card, and the 1 XP is only
   * spent on accepting (if the GM refuses, the XP is not spent).
   * @param {string} [description]   What the player changes in the world.
   * @returns {Promise<ChatMessage|null>}
   */
  async playerIntrusion(description = "") {
    if (!this.#requireCharacter()) return null;
    const cost = CONFIG.CYPHER.xp.playerIntrusion;
    const spent = spendXP(this.system.xp, cost);
    if (!spent.ok) return this.#warn(`CYPHER.Warning.${spent.reason}`);
    const intrusion = {
      kind: "playerIntrusion",
      actor: this.uuid,
      actorName: this.name,
      cost,
      description: description.trim(),
      status: "pending"
    };
    return ChatMessage.implementation.create({
      speaker: ChatMessage.implementation.getSpeaker({ actor: this }),
      content: await renderIntrusionCard(intrusion),
      flags: { [SYSTEM_ID]: { intrusion } }
    });
  }

  /**
   * Prepare this character's initiative roll: the player may ease it like any Speed task, paying
   * for Effort from the Speed Pool. Wounds hinder it.
   * @param {object} [options]
   * @param {boolean} [options.dialog=true]
   * @returns {Promise<string|null>}  The initiative formula, or null if cancelled or not allowed.
   */
  async prepareInitiative({ dialog = true } = {}) {
    if (!this.#requireCharacter()) return null;
    let config = {
      stat: "speed",
      skill: null,
      assets: 0,
      ease: 0,
      hinder: 0,
      effort: { ease: 0, free: 0 },
      spend: automation("spendCosts"),
      // Initiative is a Speed task, so armor not freely used hinders it too (INT-18).
      rules: this.rulesFor({ stat: "speed", context: { kind: "initiative", stat: "speed" } })
    };
    if (dialog) {
      config = await TaskDialog.prompt(this, {
        ...config,
        initiative: true,
        label: game.i18n.localize("CYPHER.Task.Initiative")
      });
      if (!config) return null;
    }
    const pool = this.system.pools.speed;
    const limits = currentLimits(this, "speed");
    const effort = validateEffort({ ...config.effort, damage: 0 }, limits.effort, limits);
    if (!effort.valid) return this.#warn(`CYPHER.Warning.${effort.reason}`);
    const cost = taskCost({ effortLevels: effort.paid, edge: pool.edge });
    const base = taskCost({ effortLevels: effort.paid });
    const plan = spendPlan({ cost, base, value: pool.value, spend: config.spend !== false });
    if (plan.warn) this.#warn(`CYPHER.Warning.${plan.warn}`);
    if (plan.refuse) return null;
    if (plan.subtract) await this.update({ "system.pools.speed.value": pool.value - cost });
    // Spend from Pool unchecked: a card shows the Effort's cost with a button to spend it.
    else if (plan.pending) await this.#postCost("speed", cost, game.i18n.localize("CYPHER.Task.Initiative"));
    const applied = applyRules(config.rules, "speed");
    const steps = initiativeSteps(
      {
        ...config,
        skill: this.items.get(config.skill)?.system.steps ?? 0,
        assets: config.assets + applied.assets,
        ease: config.ease + applied.ease,
        hinder: config.hinder + applied.hinder
      },
      limits
    );
    return initiativeFormula(steps);
  }

  /**
   * Make a defense roll against an attack. Worn armor eases block and hinders dodge. A stat defense
   * (poison, mental attacks, traps) rolls the given stat with no armor modifiers and avoids the
   * outcome on success. The skill marked with that kind of defense starts chosen, so the player can
   * still change it (the GM may forbid skills on a surprise attack, p. 306). If the incoming wound
   * is given, the wound that gets through is taken
   * automatically; a successful block that only reduces it, with an equipped shield, offers to let
   * the shield take it instead. Pool damage is taken unless the attack was avoided entirely (INT-20).
   * An attack with Pool damage and no wound is avoided on a success and taken on a failure.
   * @param {"block"|"dodge"|"stat"} defense
   * @param {object} [options]
   * @param {number|null} [options.difficulty]  The attacker's level; none for a defense rolled from the sheet.
   * @param {string|null} [options.wound]     Severity of the incoming wound (none for a Pool-only attack).
   * @param {boolean} [options.area=false]    Whether it's an area attack.
   * @param {string} [options.stat]           The stat rolled for a "stat" defense.
   * @param {string} [options.shieldId]       The shield item to offer on a successful block.
   * @param {{stat: string, amount: number}} [options.poolDamage]  Applied unless the attack is avoided.
   * @param {number} [options.count=1]       Wounds the attack inflicts (one defense for all).
   * @param {string|null} [options.onDodge]   Wound taken even on a successful dodge (INT-24).
   * @param {boolean} [options.ignoreArmor=false]  Pool damage that ignores Armor (GM p. 156).
   * @param {TaskOptions} [options.task]      Extra task options.
   * @param {boolean} [options.defer=false]   Only roll: apply nothing and ask nothing about shields,
   *                                          so `settleDefense` can do it when the GM reveals the result.
   * @param {boolean} [options.pendingCard=true]  With Apply defense results off, put the apply buttons on
   *                                          the roll's card. An NPC attack card shows its own instead.
   * With Apply defense results off, nothing is applied: the result has `pending` (the inputs the apply
   * buttons recompute from) and no `hit`.
   * @returns {Promise<{roll: TaskRoll, outcome: "avoided"|"reduced"|"taken"|null, wound: string|null, shield: boolean}|{roll: TaskRoll, deferred: true}|null>}
   *   `outcome` is null when neither an incoming wound nor Pool damage was given.
   */
  async rollDefense(
    defense,
    {
      difficulty = null,
      wound,
      area = false,
      stat,
      shieldId,
      poolDamage,
      count = 1,
      onDodge = null,
      ignoreArmor = false,
      task = {},
      defer = false,
      pendingCard = true
    } = {}
  ) {
    if (!this.#requireCharacter()) return null;
    const isStat = defense === "stat";
    if (isStat && !CONFIG.CYPHER.stats[stat])
      throw new Error(`rollDefense("stat") needs a valid stat, got: ${stat}`);
    const defenseStat = isStat ? stat : CONFIG.CYPHER.defenses[defense].stat;
    const roll = await this.rollTask({
      stat: defenseStat,
      difficulty,
      label:
        defense === "block" && this.shieldUsable(shieldId)
          ? game.i18n.format("CYPHER.Defense.Shield.Title", { shield: this.items.get(shieldId).name })
          : game.i18n.localize(
              isStat ? CONFIG.CYPHER.statDefenses[stat] : CONFIG.CYPHER.defenses[defense].label
            ),
      skill: defenseSkill(this.itemTypes.skill, isStat ? stat : defense)?.id ?? null,
      defense: isStat ? null : defense,
      rules: this.rulesFor({
        defense: isStat ? null : defense,
        area,
        defenseStat,
        context: { kind: "defense", stat: defenseStat, defense: isStat ? null : defense }
      }),
      ...task,
      isDefense: true
    });
    if (!roll) return null;
    if (defer) return { roll, deferred: true };
    const success = roll.outcome.success;

    // Apply defense results off: the card offers the wound, the shield and the Pool damage as buttons.
    if ((wound || poolDamage) && !automation("defenseResults")) {
      const pending = {
        defense,
        wound: wound || null,
        poolDamage: poolDamage ?? null,
        shieldId: shieldId ?? null,
        count,
        onDodge: onDodge || null,
        ignoreArmor,
        done: { wound: false, pool: false }
      };
      const shown = defenseApplication({ ...pending, success, shieldUsable: this.shieldUsable(shieldId) });
      if (pendingCard) await patchTask(game.messages.get(roll.messageId), { defensePending: pending });
      return {
        roll,
        outcome: shown.outcome,
        wound: shown.wound,
        wounds: shown.wounds,
        shield: false,
        hit: null,
        pending
      };
    }

    const applied = defenseApplication({
      defense,
      wound: wound || null,
      success,
      poolDamage: poolDamage ?? null,
      count,
      onDodge: onDodge || null,
      ignoreArmor
    });
    let wounds = applied.wounds;
    let outcome = wound || poolDamage ? applied.outcome : null;

    // A successful block that still lets a wound through may let an equipped, unbroken shield take it
    // (only against a single wound).
    let shield = false;
    if (wound && wounds.length && defense === "block" && success && shieldId && shieldAllowed(count)) {
      const item = this.items.get(shieldId);
      if (item?.system.shield && item.system.equipped && canShieldBlock(item.system.wounds)) {
        shield = await this.#chooseShield(item, wound);
        if (shield) {
          await this.#shieldAbsorb(item, wound);
          wounds = [];
          outcome = "avoided";
        }
      }
    }

    // INT-20: Pool damage comes with any hit, i.e. unless the attack was avoided entirely (a dodge,
    // a stat defense, a block that left no wound, or the shield took it). A reduced wound still takes it.
    // Pool damage that ignores Armor lands through a block or dodge (GM p. 156).
    const hit = await this.applyHit({
      wounds,
      poolDamage: (ignoreArmor || !shield) && applied.poolDamage ? poolDamage : undefined
    });
    return { roll, outcome, wound: wounds[0] ?? null, wounds, shield, hit };
  }

  /**
   * The modifications of the one NPC this user targets, as unticked task rows (labels localized for the
   * dialog and the card). None with no target, several targets, or a target that isn't an NPC, and
   * none for a player: an NPC's modifications are the GM's to reveal.
   * @param {{attack?: boolean}} config
   * @returns {object[]}
   */
  #targetModificationRules(config) {
    if (!game.user?.isGM) return [];
    const targets = [...(game.user?.targets ?? [])];
    if (targets.length !== 1) return [];
    const npc = targets[0].actor;
    if (npc?.type !== "npc") return [];
    return modificationRules(npc.system.modificationList, { attack: !!config.attack }).map(rule => ({
      ...rule,
      data: {
        ...rule.data,
        task: (
          rule.data.label || game.i18n.localize(CONFIG.CYPHER.npcModificationTasks[rule.data.task])
        ).toLocaleLowerCase()
      }
    }));
  }

  /**
   * Apply a hit's wounds and Pool damage, and measure what they changed.
   * @param {object} [options]
   * @param {string[]} [options.wounds]  Severities taken, one at a time so they roll over.
   * @param {{stat: string, amount: number}} [options.poolDamage]
   * @returns {Promise<{wounds: Record<string, number>, pool: number}>}
   */
  async applyHit({ wounds = [], poolDamage } = {}) {
    const state = () => ({
      wounds: foundry.utils.deepClone(this.system.wounds),
      pool: poolDamage ? this.system.pools[poolDamage.stat].value : 0
    });
    const before = state();
    for (const wound of wounds) await this.takeWound(wound);
    if (poolDamage) await this.applyDamage(poolDamage.amount, { stat: poolDamage.stat });
    return hitTaken(before, state());
  }

  /**
   * Give back a hit measured by `applyHit`, when someone else takes the attack.
   * @param {{wounds: Record<string, number>, pool: number}|null} hit
   * @param {string} [stat]  The Pool the hit damaged.
   * @returns {Promise<boolean>}  False if part of it has to be fixed by hand.
   */
  async restoreHit(hit, stat) {
    const pool = this.system.pools[stat];
    const undone = undoHit({ wounds: this.system.wounds, pool: pool ?? { value: 0, max: 0 } }, hit);
    await this.update({
      ...Object.fromEntries(
        Object.entries(undone.wounds).map(([s, value]) => [`system.wounds.${s}.value`, value])
      ),
      ...(pool ? { [`system.pools.${stat}.value`]: undone.pool } : {})
    });
    return undone.clean;
  }

  /**
   * Apply a defense rolled earlier with `defer`, once the GM reveals its result.
   * @param {object} options
   * @param {"block"|"dodge"|"shield"|"stat"|"none"} options.defense
   * @param {string|null} [options.wound]      Severity of the incoming wound.
   * @param {{stat: string, amount: number}} [options.poolDamage]
   * @param {string} [options.shieldId]        The shield chosen on the card.
   * @param {boolean} options.success          Whether the kept roll succeeded.
   * @param {number} [options.count=1]         Wounds the attack inflicts.
   * @param {string|null} [options.onDodge]    Wound taken even on a successful dodge (INT-24).
   * @param {boolean} [options.ignoreArmor=false]
   * @returns {Promise<{wound: string|null, wounds: string[], outcome: "avoided"|"reduced"|"taken", shield: boolean,
   *   hit: {wounds: Record<string, number>, pool: number}}>}  `hit` is what it changed, for an Undo.
   */
  async settleDefense({
    defense,
    wound = null,
    poolDamage,
    shieldId,
    success,
    count = 1,
    onDodge = null,
    ignoreArmor = false
  }) {
    const item = shieldId ? this.items.get(shieldId) : null;
    const shieldUsable = !!item?.system.shield && item.system.equipped && canShieldBlock(item.system.wounds);
    const result = deferredDefense({ defense, wound, success, shieldUsable, count, onDodge, ignoreArmor });
    if (result.shield) await this.#shieldAbsorb(item, wound);
    // Measured as `applyHit` does, so an Undo can give it back.
    const state = () => ({
      wounds: foundry.utils.deepClone(this.system.wounds),
      pool: poolDamage ? this.system.pools[poolDamage.stat].value : 0
    });
    const before = state();
    for (const taken of result.wounds) await this.takeWound(taken);
    if (poolDamage && result.poolDamage) {
      await this.applyDamage(poolDamage.amount, { stat: poolDamage.stat });
    }
    return {
      wound: result.wound,
      wounds: result.wounds,
      outcome: result.outcome,
      shield: result.shield,
      hit: hitTaken(before, state())
    };
  }

  /**
   * Whether an item of this character is a shield that could take a wound now: equipped and unbroken.
   * @param {string|null} [shieldId]
   * @returns {boolean}
   */
  shieldUsable(shieldId) {
    const item = shieldId ? this.items.get(shieldId) : null;
    return !!item?.system.shield && item.system.equipped && canShieldBlock(item.system.wounds);
  }

  /**
   * Apply one choice of a defense left pending (Apply defense results off), recomputed now from its
   * inputs and the defense roll's current success: the wound that gets through, the shield taking the
   * incoming wound instead, or the Pool damage.
   * @param {{defense: string, wound: string|null, poolDamage: object|null, shieldId: string|null}} pending
   * @param {boolean} success
   * @param {"wound"|"shield"|"pool"} choice
   * @returns {Promise<{wounds: Record<string, number>, pool: number}>}  What it changed (none for the shield).
   */
  async applyDefenseChoice(pending, success, choice) {
    const shieldUsable = this.shieldUsable(pending.shieldId);
    const result = defenseApplication({ ...pending, success, shieldUsable });
    if (choice === "shield" && result.shield) {
      await this.#shieldAbsorb(this.items.get(pending.shieldId), pending.wound);
      return this.applyHit({});
    }
    if (choice === "wound" && result.wound) return this.applyHit({ wounds: result.wounds });
    if (choice === "pool" && result.poolDamage) return this.applyHit({ poolDamage: result.poolDamage });
    throw new Error("CYPHER.Warning.notAllowed");
  }

  /**
   * A shield takes a wound on its own track.
   * @param {Item} shield
   * @param {string} wound
   */
  async #shieldAbsorb(shield, wound) {
    const absorbed = shieldTakesWound(shield.system.wounds, wound);
    await shield.update({ "system.wounds": absorbed.track });
    if (absorbed.broken) {
      ui.notifications.info(game.i18n.format("CYPHER.Defense.Shield.Broken", { shield: shield.name }));
    }
  }

  /**
   * Ask whether the shield takes a blocked wound or the wound is reduced one step.
   * @param {Item} shield
   * @param {string} wound  Severity of the incoming wound.
   * @returns {Promise<boolean>}  True only on an explicit "Shield takes it"; closing the dialog reduces one step.
   */
  async #chooseShield(shield, wound) {
    const label = game.i18n.localize(CONFIG.CYPHER.wounds[wound]?.label ?? "").toLocaleLowerCase();
    const content = game.i18n.format("CYPHER.Defense.Shield.Content", {
      wound: foundry.utils.escapeHTML(label)
    });
    const choice = await askChoice({ title: shield.name, img: shield.img, content: `<p>${content}</p>` }, [
      { action: "shield", label: "CYPHER.Defense.Shield.Absorb" },
      { action: "reduce", label: "CYPHER.Defense.Shield.Reduce" }
    ]);
    return choice === "shield";
  }

  /* -------------------------------------------- */
  /*  NPC attacks                                 */
  /* -------------------------------------------- */

  /**
   * Make one of this NPC's attacks: its creature ability of that id (see `useAbility`). Kept for macros
   * and calls made before attacks became items; the id of a migrated attack is its item's id.
   * @param {string} attackId
   * @param {object} [options]  As `useAbility`.
   * @returns {Promise<ChatMessage[]>}
   */
  async attack(attackId, options = {}) {
    if (this.type !== "npc") {
      this.#warn("CYPHER.Warning.npcOnly");
      return [];
    }
    const item = this.items.get(attackId);
    if (item?.type !== "creatureAbility") {
      this.#warn("CYPHER.Warning.unknownAttack");
      return [];
    }
    return this.useAbility(item, options);
  }

  /**
   * Use one of this NPC's attacks or creature abilities. One with a defense goes out as an attack card per
   * targeted character, naming the items that follow it and holding copies of its effects for another
   * creature (they reach a defender who fails); one without posts its text, and its effects card if it
   * has templates. Its effects for itself reach this NPC as any item's do.
   * @param {Item} item  A creature ability of this NPC.
   * @param {object} [options]
   * @param {Iterable<Token|TokenDocument|Actor>} [options.targets]  The current user's targets by default.
   * @param {string[]} [options.chain]  Items already used in this chain of follow-ups (never offered again).
   * @returns {Promise<ChatMessage[]>}
   */
  async useAbility(item, { targets = [...(game.user.targets ?? [])], chain = [] } = {}) {
    if (this.type !== "npc" || item?.type !== "creatureAbility" || item.parent !== this) {
      this.#warn("CYPHER.Warning.abilityNotUsable");
      return [];
    }
    if (!item.system.usable) {
      this.#warn("CYPHER.Warning.abilityNotUsable");
      return [];
    }
    if (!item.system.defense.roll) {
      const shown = await item.toChat({ action: "CYPHER.CreatureAbility.Used" });
      const effects = await postItemEffects(item);
      return [shown, effects].filter(Boolean);
    }
    const source = { uuid: item.uuid, name: item.name };
    const effects = item.effects
      .filter(effect => !effect.transfer && templateTarget(effect.flags) === "other")
      .map(effect => ({ id: effect.id, name: effect.name, data: templateCopy(effect.toObject(), source) }));
    const text = await foundry.applications.ux.TextEditor.implementation.enrichHTML(item.system.description, {
      relativeTo: item,
      secrets: false
    });
    const cards = await this.#postHazard(
      abilityHazard({ id: item.id, name: item.name, defense: item.system.defense }),
      targets,
      {
        ability: item.uuid,
        text,
        effects,
        // The sibling items that follow it on a defender it hurt or touched (INT-37), never one already
        // in this chain of follow-ups.
        chain: [...chain, item.id],
        then: followUpsOf(
          item.system.then,
          this.items.filter(other => other.type === "creatureAbility"),
          [...chain, item.id]
        ),
        thenOn: item.system.thenOn
      }
    );
    // Its effects for this NPC; those for another creature are on the attack cards.
    const own = await postItemEffects(item, { target: "self" });
    return own ? [...cards, own] : cards;
  }

  /**
   * Post an attack card per targeted character (one any character can answer without a target).
   * @param {object} attack     The hazard, shaped like an NPC attack.
   * @param {Iterable<Token|TokenDocument|Actor>} targets
   * @param {object} [extra]    More of the card: `then`, `thenOn`, `ability`, `text`, `effects`.
   * @returns {Promise<ChatMessage[]>}
   */
  async #postHazard(attack, targets, extra = {}) {
    const characters = new Map();
    let skipped = false;
    for (const target of targets) {
      const actor = target instanceof Actor ? target : target.actor;
      if (actor?.type === "character") characters.set(actor.uuid, actor);
      else skipped = true;
    }
    if (skipped) this.#warn("CYPHER.Warning.attackCharactersOnly");

    const base = {
      npc: this.uuid,
      npcName: this.name,
      attack,
      difficulty: attackDifficulty(attack, this.system.level),
      // Prompt for defense, read at the post: a targeted character's player gets the choice on their own.
      prompt: automation("promptDefense"),
      // Read at the post: what a row does on its own once its result is known.
      auto: { effects: automation("effectsOnTargets"), followUps: automation("followUps") },
      then: [],
      thenOn: "damage",
      effects: [],
      ...extra,
      results: {}
    };
    const cards = characters.size
      ? [...characters.values()].map(actor => ({ ...base, target: actor.uuid, targetName: actor.name }))
      : [{ ...base, target: null, targetName: null }];
    const speaker = ChatMessage.implementation.getSpeaker({ actor: this, token: this.token });
    const data = [];
    for (const card of cards) {
      data.push({
        speaker,
        content: await renderAttackCard(card),
        flags: { [SYSTEM_ID]: { npcAttack: card } }
      });
    }
    return ChatMessage.implementation.createDocuments(data);
  }

  /* -------------------------------------------- */
  /*  Pools and damage                            */
  /* -------------------------------------------- */

  /**
   * Spend points from a Pool, subtracting Edge unless told not to.
   * @param {string} stat
   * @param {number} amount
   * @param {object} [options]
   * @param {boolean} [options.edge=true]
   * @returns {Promise<number|null>}  Points spent, or null if the Pool can't pay.
   */
  async spendPoints(stat, amount, { edge = true } = {}) {
    if (!this.#requireCharacter()) return null;
    const pool = this.system.pools[stat];
    const base = Math.max(amount, 0);
    const cost = edge ? applyEdge(base, pool.edge) : base;
    const plan = spendPlan({ cost, base, value: pool.value, spend: true });
    if (plan.refuse) return this.#warn(`CYPHER.Warning.${plan.warn}`);
    await this.update({ [`system.pools.${stat}.value`]: pool.value - cost });
    return cost;
  }

  /**
   * Apply damage. For a character, Pool damage past 0 converts to a wound; for an NPC, Armor
   * reduces the damage unless ignored; an NPC in object mode loses level instead (its level is its
   * Armor, so `ignoreArmor` has no effect).
   * @param {number} amount
   * @param {object} [options]
   * @param {string} [options.stat]              Pool to damage (characters).
   * @param {boolean} [options.ignoreArmor=false] For NPCs and vehicles.
   * @param {string} [options.partId]            Vehicles: the part hit (default: the first body that can be hit).
   * @returns {Promise<object>}  What happened: the rule helper's result.
   */
  async applyDamage(amount, { stat, ignoreArmor = false, partId } = {}) {
    if (this.type === "vehicle") return this.#damageVehicle(amount, { partId, ignoreArmor });
    if (this.type === "npc") {
      const { health, armor } = this.system;
      const result = damageNPC(health.value, amount, { armor, ignoreArmor });
      await this.update({ "system.health.value": result.health });
      return result;
    }
    if (!this.#requireCharacter()) return null;
    if (!this.system.pools[stat]) throw new Error(`Unknown stat: ${stat}`);
    const result = damagePool(this.system.pools[stat].value, amount);
    await this.update({ [`system.pools.${stat}.value`]: result.value });
    if (result.wound) await this.takeWound(result.wound);
    return result;
  }

  /**
   * Damage one part of a vehicle: vehicle Armor first, then the part's level (INT-26). Only the
   * shields can be hit while one stands (INT-27). A part that becomes broken or destroyed posts its card.
   * @param {number} amount
   * @param {object} options
   * @param {string} [options.partId]
   * @param {boolean} [options.ignoreArmor]
   * @returns {Promise<object|null>}  `{name, part, taken, current, state, broken, destroyed}`, or null.
   */
  async #damageVehicle(amount, { partId, ignoreArmor }) {
    const parts = this.system.parts;
    const open = targetableParts(parts);
    const part = partId ? open.find(p => p.id === partId) : (open.find(p => p.kind === "body") ?? open[0]);
    if (!part) {
      ui.notifications.warn(game.i18n.format("CYPHER.Warning.vehicleNoPart", { name: this.name }));
      return null;
    }
    const hit = damageVehiclePart(part, amount, { armor: this.system.armor, ignoreArmor });
    const name = part.name || game.i18n.localize(CONFIG.CYPHER.vehicleParts[part.kind]);
    const result = {
      name: this.name,
      part: name,
      taken: hit.taken,
      current: hit.current,
      state: hit.after,
      broken: hit.after === "broken",
      destroyed: hit.after === "destroyed"
    };
    if (hit.lost === part.lost && hit.excess === part.excess) return result;
    const source = this.system
      .toObject()
      .parts.map(p => (p.id === part.id ? { ...p, lost: hit.lost, excess: hit.excess } : p));
    await this.update({ "system.parts": source });
    const change = stateChange(part.kind, hit.before, hit.after);
    if (change) await postVehiclePartCard(this, { ...part, name }, change);
    return result;
  }

  /**
   * Take wounds of a severity; full severities roll over to the next.
   * @param {string} severity
   * @param {number} [count=1]
   * @returns {Promise<this>}
   */
  async takeWound(severity, count = 1) {
    if (!this.#requireCharacter()) return this;
    const wounds = takeWounds(this.system.wounds, severity, count);
    await this.#updateWounds(wounds);
    if (this.system.dead) ui.notifications.error(game.i18n.format("CYPHER.Notify.Dead", { name: this.name }));
    return this;
  }

  /**
   * Take the moderate wound of a Superheroics push (p. 130), rolling over like any wound.
   * @returns {Promise<this>}
   */
  async takePushWound() {
    return this.takeWound("moderate");
  }

  /**
   * Remove wounds of a severity.
   * @param {string} severity
   * @param {number} [count=1]
   * @returns {Promise<this>}
   */
  async healWound(severity, count = 1) {
    if (!this.#requireCharacter()) return this;
    await this.#updateWounds(healWounds(this.system.wounds, severity, count));
    return this;
  }

  /* -------------------------------------------- */
  /*  Healing                                     */
  /* -------------------------------------------- */

  /**
   * Rally to remove one wound by spending Might (no roll, no Edge).
   * @param {string} severity
   * @returns {Promise<boolean>}
   */
  async rally(severity) {
    if (!this.#requireCharacter()) return false;
    const result = rally(this.system.pools.might.value, this.system.wounds, severity, {
      majorRally: getSetting("majorRally")
    });
    if (!result.ok) return !!this.#warn(`CYPHER.Warning.${result.reason}`);
    await this.update({
      "system.pools.might.value": result.might,
      ...this.#woundUpdate(result.wounds)
    });
    await this.#chat(
      "CYPHER.Notify.Rallied",
      { wound: game.i18n.localize(CONFIG.CYPHER.wounds[severity].label), cost: result.cost },
      "fa-hand-fist"
    );
    return true;
  }

  /**
   * Treat a patient's wound: this character makes the Intellect (healing) task.
   * @param {string} severity
   * @param {object} [options]
   * @param {Actor} [options.patient=this]
   * @param {TaskOptions} [options.task]
   * @returns {Promise<TaskRoll|null>}
   */
  async treat(severity, { patient = this, task = {} } = {}) {
    if (!this.#requireCharacter()) return null;
    if (!patient.system.wounds?.[severity]?.value) return this.#warn("CYPHER.Warning.noWound");
    const { difficulty, time } = treatment(severity, getSetting("genre"), {
      actionTreatment: getSetting("actionTreatment")
    });
    const healing = healingSkill(
      this.itemTypes.skill.map(({ id, name, flags }) => ({ id, name, key: flags.cypher?.key }))
    );
    const roll = await this.rollTask({
      stat: "intellect",
      difficulty,
      skill: healing?.id ?? null,
      label: game.i18n.format("CYPHER.Task.Treatment", {
        wound: game.i18n.localize(CONFIG.CYPHER.wounds[severity].label),
        time: game.i18n.localize(CONFIG.CYPHER.durations[time])
      }),
      ...task
    });
    if (!roll) return roll;
    const { heal, patch } = settleTreatment({
      apply: automation("treatmentResults"),
      success: roll.outcome.success,
      patient,
      severity
    });
    if (heal) await patient.healWound(severity);
    // The card says it healed, or keeps a Heal button for its success (even one a reroll brings).
    const message = game.messages.get(roll.messageId);
    if (message) await patchTask(message, patch);
    return roll;
  }

  /**
   * Take a recovery: roll 1d6 + tier, restore Pool points and, for longer rests, remove wounds.
   * @param {string} [key]                 Recovery to use; the next unused one by default.
   * @param {object} [options]
   * @param {Record<string, number>} [options.allocation]  Points per Pool; automatic if omitted.
   * @param {boolean} [options.lastAction=false]   Take the one-action recovery as a Last action (+2).
   * @param {"moderate"|"minor"} [options.choice]   Which wounds a one- or ten-hour rest removes.
   * @returns {Promise<object|null>}
   */
  async useRecovery(key, { allocation, lastAction = false, choice } = {}) {
    if (!this.#requireCharacter()) return null;
    const { recoveries, tier } = this.system;
    key ??= nextRecovery(recoveries);
    if (!key) return this.#warn("CYPHER.Warning.noRecoveries");
    if (recoveries[key]) return this.#warn("CYPHER.Warning.recoveryUsed");

    // An effect lasting until a recovery ends when the player decides to use it (rules module 09,
    // § Reading a cypher description, p. 267), so before the roll. End effects off: the card's button
    // ends them.
    const endNow = automation("endEffects");
    const ended = endNow ? await this.endEffects(key) : this.effectsEndedBy(key).map(effect => effect.name);
    const effects = ended.length ? { names: ended, pending: !endNow } : null;

    const bonus =
      recoveries.bonus + (lastAction && key === "action" ? CONFIG.CYPHER.lastActionRecoveryBonus : 0);
    const roll = await new Roll("1d6 + @tier + @bonus", { tier, bonus }).evaluate();
    const die = roll.dice[0].total;
    const points = recoveryPoints(die, tier, bonus);
    // Apply recovery results off: the recovery is used now, the points and wounds wait for the card's
    // Apply recovery button, which works them out against the character then.
    const apply = automation("recoveryResults");

    // A ten-hour rest can also remove a major wound with a difficulty 6 Might task.
    let majorSuccess = false;
    const majorTried = key === "tenHours" && this.system.wounds.major.value > 0;
    if (majorTried) {
      const task = await this.rollTask({
        stat: "might",
        difficulty: CONFIG.CYPHER.restMajorDifficulty,
        label: game.i18n.localize("CYPHER.Task.RestMajor")
      });
      majorSuccess = !!task?.outcome.success;
      // A reroll can still succeed (p. 314): the failed task's card keeps a Heal button for it.
      const message = task && !majorSuccess ? game.messages.get(task.messageId) : null;
      if (message) {
        const { patch } = settleTreatment({ apply: false, success: false, patient: this, severity: "major" });
        await patchTask(message, patch);
      }
    }
    // INT-40: only now, since the Might task may have spent Effort from the Pools.
    const { wounds, removed, superheroics, ...placed } = settleRecovery({
      key,
      points,
      pools: this.system.pools,
      wounds: this.system.wounds,
      superhero: this.system.superhero,
      allocation,
      choice,
      majorSuccess
    });

    if (!apply) {
      await this.update({ [`system.recoveries.${key}`]: true });
      const none = values => Object.fromEntries(Object.keys(values).map(k => [k, 0]));
      const card = {
        key,
        tier,
        bonus,
        dice: [die],
        points,
        pending: 0,
        lost: 0,
        restored: none(placed.restored),
        removed: none(removed),
        rerolls: [],
        effects,
        applyPending: true,
        // What the button removes is worked out again on the click; this is what it would remove now.
        preview: removed,
        majorSuccess,
        majorTried,
        choice: choice ?? null,
        allocation: allocation ?? null,
        superheroics: superheroics && { ...superheroics, restored: 0, lost: 0 }
      };
      await ChatMessage.implementation.create({
        speaker: ChatMessage.implementation.getSpeaker({ actor: this }),
        content: await renderRecoveryCard(card),
        rolls: [roll],
        sound: CONFIG.sounds.dice,
        flags: { [SYSTEM_ID]: { recovery: card } }
      });
      return { key, points, applyPending: true };
    }

    await this.update({
      [`system.recoveries.${key}`]: true,
      ...Object.fromEntries(
        Object.entries(placed.pools).map(([s, p]) => [`system.pools.${s}.value`, p.value])
      ),
      ...this.#woundUpdate(wounds)
    });
    const card = {
      key,
      tier,
      bonus,
      dice: [die],
      points,
      pending: placed.pending,
      lost: placed.lost,
      restored: placed.restored,
      removed,
      majorSuccess,
      majorTried,
      rerolls: [],
      effects,
      superheroics
    };
    const message = await ChatMessage.implementation.create({
      speaker: ChatMessage.implementation.getSpeaker({ actor: this }),
      content: await renderRecoveryCard(card),
      rolls: [roll],
      sound: CONFIG.sounds.dice,
      flags: { [SYSTEM_ID]: { recovery: card } }
    });
    if (placed.pending) await distributeFromCard(message);
    return { key, points, ...placed, wounds };
  }

  /**
   * The Active Effects using a recovery ends: those lasting until that recovery or a shorter one, on
   * this actor or passed on by its items. The one-action recovery ends none.
   * @param {string} key  The recovery used.
   * @returns {ActiveEffect[]}
   */
  effectsEndedBy(key) {
    const effects = [...this.allApplicableEffects()].map(effect => ({
      effect,
      expiry: effect.duration.expiry,
      remaining: effect.duration.remaining
    }));
    return endedByRecovery(effects, key).map(entry => entry.effect);
  }

  /**
   * End the effects a recovery ends, removing them. Done here, on the client that clicked, and not
   * through core's expiry registry, which only writes on the active GM's client.
   * @param {string} key  The recovery used.
   * @returns {Promise<string[]>}  The names of the effects ended.
   */
  async endEffects(key) {
    const effects = this.effectsEndedBy(key);
    const byParent = Map.groupBy(effects, effect => effect.parent);
    for (const [parent, list] of byParent) {
      await parent.deleteEmbeddedDocuments(
        "ActiveEffect",
        list.map(effect => effect.id)
      );
    }
    return effects.map(effect => effect.name);
  }

  /**
   * Apply a recovery card left pending (Apply recovery results off): place its points and remove the
   * wounds of its rest, worked out against the character now, since the Pools may have changed since
   * the roll. The card's points count a reroll made in the meantime.
   * @param {object} card  The `recovery` flag.
   * @returns {Promise<{pending: number, lost: number, restored: Record<string, number>, removed: Record<string, number>}>}
   */
  async applyRecoveryCard(card) {
    const { wounds, removed, superheroics, ...placed } = settleRecovery({
      key: card.key,
      points: card.points,
      pools: this.system.pools,
      wounds: this.system.wounds,
      // The Superheroics bonus of the roll, placed in the Pools as they are now.
      superhero: card.superheroics
        ? { ...this.system.superhero, pool: card.superheroics.stat, rank: card.superheroics.points }
        : null,
      allocation: card.allocation,
      choice: card.choice,
      majorSuccess: !!card.majorSuccess
    });
    await this.update({
      ...Object.fromEntries(
        Object.entries(placed.pools).map(([s, p]) => [`system.pools.${s}.value`, p.value])
      ),
      ...this.#woundUpdate(wounds)
    });
    return {
      pending: placed.pending,
      lost: placed.lost,
      restored: placed.restored,
      removed,
      ...(superheroics ? { superheroics } : {})
    };
  }

  /**
   * Spend a recovery against an ongoing effect (p. 307): it takes its time, but gives no points and
   * removes no wounds. A defense can come with it; cancelling that defense spends nothing.
   * @param {string} key
   * @param {object} [options]
   * @param {string} [options.stat]  The stat of the defense to attempt, if any.
   * @returns {Promise<string|null>}  The recovery spent.
   */
  async useNonRestRecovery(key, { stat } = {}) {
    if (!this.#requireCharacter()) return null;
    if (this.system.recoveries[key]) return this.#warn("CYPHER.Warning.recoveryUsed");
    if (stat && !(await this.rollDefense("stat", { stat }))) return null;
    await this.update({ [`system.recoveries.${key}`]: true });
    await this.#chat(
      "CYPHER.Sheet.NonRestRecoveryCard",
      {
        name: foundry.utils.escapeHTML(this.name),
        recovery: game.i18n.localize(CONFIG.CYPHER.recoveries[key])
      },
      "fa-hourglass-half"
    );
    return key;
  }

  /**
   * Start a new day: all four recoveries become available again, posting a card.
   * @returns {Promise<ChatMessage|null>}
   */
  resetRecoveries() {
    if (!this.#requireCharacter()) return null;
    return progress.startNewDay(this);
  }

  /* -------------------------------------------- */
  /*  Progression                                 */
  /* -------------------------------------------- */

  /**
   * The GM gives XP to several characters at once (a story award), posting one card.
   * @param {Actor[]} actors
   * @param {number} amount
   * @returns {Promise<ChatMessage|null>}
   */
  static awardStoryXP(actors, amount) {
    return progress.awardStoryXP(actors, amount);
  }

  /**
   * Spend XP on something with no button of its own, posting a card.
   * @param {number} amount
   * @param {string} [reason]
   * @returns {Promise<ChatMessage|null>}
   */
  spendXP(amount, reason) {
    if (!this.#requireCharacter()) return null;
    return progress.spendFreeXP(this, amount, reason);
  }

  /**
   * Buy an advancement for 4 XP; the fourth of the tier reaches the next tier.
   * @param {string} key  A key of CONFIG.CYPHER.advancements.
   * @param {import("./progress.mjs").AdvancementChoice} [choice]
   * @returns {Promise<ChatMessage|null>}
   */
  async buyAdvancement(key, choice) {
    if (!this.#requireCharacter()) return null;
    return progress.buyAdvancement(this, key, choice);
  }

  /**
   * Free abilities still to choose from the tiers reached.
   * @returns {{focus: number, genre: number}}
   */
  get pendingAbilities() {
    return progress.pendingAbilities(this);
  }

  /**
   * Advance to the next tier once all four advancements of this one are bought (Advance tier off: the
   * progress card or the sheet's button).
   * @returns {Promise<ChatMessage|null>}
   */
  async advanceTier() {
    if (!this.#requireCharacter()) return null;
    if (!tierComplete(this.system.advancements) || ADVANCING.has(this.uuid)) {
      return this.#warn("CYPHER.Warning.tierNotComplete");
    }
    ADVANCING.add(this.uuid);
    try {
      return await progress.advanceTier(this);
    } finally {
      ADVANCING.delete(this.uuid);
    }
  }

  /**
   * Take a free focus or genre ability of a new tier.
   * @param {"focus"|"genre"} kind
   * @param {string} uuid  The ability to copy.
   * @param {string|null} [focusId]  The active focus it comes from (default: the first).
   * @param {boolean} [unlinked]      Taken with no line on the focus's flowchart.
   * @returns {Promise<ChatMessage|null>}
   */
  async pickFreeAbility(kind, uuid, focusId = null, unlinked = false) {
    if (!this.#requireCharacter()) return null;
    return progress.pickFreeAbility(this, kind, uuid, focusId, unlinked);
  }

  /**
   * Take a Real World character's free genre pick (a skill).
   * @param {string} name  The skill.
   * @returns {Promise<ChatMessage|null>}
   */
  async pickGenreSkill(name) {
    if (!this.#requireCharacter()) return null;
    return progress.pickGenreSkill(this, name);
  }

  /**
   * Start a character arc (the first one is free, later ones cost 1 XP).
   * @param {{name: string, description?: string}} arc
   * @returns {Promise<ChatMessage|null>}
   */
  async startArc(arc) {
    if (!this.#requireCharacter()) return null;
    return progress.startArc(this, arc);
  }

  /**
   * Record a step, climax or resolution of an arc (GM), or abandon it (player).
   * @param {string} id
   * @param {"step"|"climaxSuccess"|"climaxFailure"|"resolution"|"abandon"} event
   * @returns {Promise<ChatMessage|null>}
   */
  async arcEvent(id, event) {
    if (!this.#requireCharacter()) return null;
    return progress.arcEvent(this, id, event);
  }

  /* -------------------------------------------- */
  /*  Character sentence                          */
  /* -------------------------------------------- */

  /**
   * Add a descriptor, species, type or focus with its benefits: Pool bonuses, Edge, extra wounds,
   * skills, weapons and armor used freely, and abilities (type and others: every ability of tier ≤
   * the character's tier; focus: the picks in `choices`).
   * @param {Item} source
   * @param {import("./sentence.mjs").SentenceChoices} [choices]
   * @param {import("./sentence.mjs").ChangeMode} [mode="new"]  How it joins the sentence.
   * @returns {Promise<Item|null>}
   */
  async applySentenceItem(source, choices = {}, mode = "new") {
    if (!this.#requireCharacter()) return null;
    return applySentenceItem(this, source, choices, mode);
  }

  /**
   * Add a descriptor, species, type or focus without its benefits (Apply character options off).
   * @param {Item} source
   * @param {import("./sentence.mjs").ChangeMode} [mode="new"]  How it joins the sentence.
   * @returns {Promise<Item|null>}
   */
  async addSentenceItem(source, mode = "new") {
    if (!this.#requireCharacter()) return null;
    return addSentenceItem(this, source, mode);
  }

  /**
   * Apply the benefits of a sentence item added without them. Refused once applied.
   * @param {Item} item  An embedded descriptor, species, type or focus.
   * @param {import("./sentence.mjs").SentenceChoices} [choices]
   * @returns {Promise<Item|null>}
   */
  async applySentenceBenefits(item, choices = {}) {
    if (!this.#requireCharacter()) return null;
    const applied = await applySentenceBenefits(this, item, choices);
    if (!applied) this.#warn("CYPHER.Warning.benefitsApplied");
    return applied;
  }

  /**
   * Build a new character from the creation wizard's choices.
   * @param {import("./creation.mjs").CreationResult} result
   * @returns {Promise<Actor|null>}
   */
  async applyCreation(result) {
    if (!this.#requireCharacter()) return null;
    return applyCreation(this, result);
  }

  /**
   * Remove a sentence item, taking back what it gave the character.
   * @param {Item} item  An embedded descriptor, species, type or focus.
   * @returns {Promise<void>}
   */
  async removeSentenceItem(item) {
    if (!this.#requireCharacter()) return;
    await removeSentenceItem(this, item);
  }

  /* -------------------------------------------- */
  /*  Helpers                                     */
  /* -------------------------------------------- */

  /**
   * Only characters roll and have Pools; warn otherwise.
   * @returns {boolean}
   */
  #requireCharacter() {
    if (this.type === "character") return true;
    this.#warn("CYPHER.Warning.characterOnly");
    return false;
  }

  /**
   * @param {string} key
   * @returns {null}
   */
  #warn(key) {
    ui.notifications.warn(game.i18n.localize(key));
    return null;
  }

  /**
   * @param {object} wounds  A wound track.
   * @returns {object}       Update data for the wound values.
   */
  #woundUpdate(wounds) {
    return Object.fromEntries(
      Object.entries(wounds).map(([s, box]) => [`system.wounds.${s}.value`, box.value])
    );
  }

  /**
   * @param {object} wounds
   * @returns {Promise<this>}
   */
  #updateWounds(wounds) {
    return this.update(this.#woundUpdate(wounds));
  }

  /**
   * Post a short chat message as this actor.
   * @param {string} key
   * @param {object} data
   * @returns {Promise<ChatMessage>}
   */
  #chat(key, data, icon = "fa-circle-info") {
    // A one-line system card, in the same dark frame as the others (styles/chat.css).
    const text = game.i18n.format(key, data);
    return ChatMessage.implementation.create({
      speaker: ChatMessage.implementation.getSpeaker({ actor: this }),
      content: `<div class="cypher cypher-card"><div class="cypher-card-title"><i class="fa-solid ${icon}" inert></i> ${text}</div></div>`
    });
  }
}
