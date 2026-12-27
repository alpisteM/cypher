import { typedTargets } from "../chat/damage.mjs";
import { woundLabel } from "../chat/defense-text.mjs";
import { defenseButtons, poolTakenText } from "../chat/pending-defense.mjs";
import { spentLine, taskChoices, untickedLine } from "../helpers/display.mjs";
import { applyButtonsShown, damageRaised, refundAmount } from "../rules/automation.mjs";
import { healChoice } from "../rules/recovery.mjs";
import { isConcealed, poolChanged, rerollOpen } from "../rules/roll-request.mjs";
import { cardSuccess, graduatedDifficulty, hitDamage, rollOutcome, verdictNeeded } from "../rules/task.mjs";

/**
 * @typedef {object} TaskData
 * @property {string} stat              Pool the task uses.
 * @property {string} [label]           What is being attempted.
 * @property {boolean} [isDefense]       A defense roll: its label names the Pool, so the card shows no Pool line.
 * @property {number|null} base         Difficulty before easing and hindering; null if not announced.
 * @property {number} steps             Net steps eased (negative when hindered).
 * @property {number|null} difficulty   Final difficulty; null if not announced.
 * @property {number|null} target       Target number; null if not announced.
 * @property {"success"|"failure"|null} [verdict]  The GM's ruling on a task with no announced difficulty.
 * @property {{ease: number, damage: number, free: number}} effort
 * @property {number} cost              Pool points spent, after Edge.
 * @property {boolean} refunded         Whether a 20 gave the points back.
 * @property {boolean} [costPending]    Spend costs off: the cost waits for the card's Spend button.
 * @property {object} [defensePending]  Apply defense results off: what the defense's apply buttons use.
 * @property {number|null} damage       Damage on a hit (before choosing an effect over the bonus).
 * @property {string} [actor]           UUID of the character who attempted the task.
 * @property {boolean} [routine]        Whether the task was routine, so no die was rolled.
 * @property {{die: number, by: string}[]} [rerolls]  Rerolls bought with XP, in order.
 * @property {boolean} [intruded]       Whether the GM has intruded on this task.
 * @property {number} [horrorRange]     Horror Mode range when rolled (INT-28); 0 or absent when off.
 * @property {boolean} [graduated]       Graduated success was on when rolled: the card names the difficulty beaten.
 * @property {object} [choices]         What the player chose in the dialog, for the card.
 * @property {object|null} [request]    The GM's roll request this task answers.
 */

/**
 * A d20 task roll. The die is never modified; the task data travels in the roll options,
 * so the outcome can be read back from a chat message.
 */
export default class TaskRoll extends Roll {
  /** @override */
  static CHAT_TEMPLATE = "systems/cypher/templates/chat/task-roll.hbs";

  /**
   * @param {string} [formula="1d20"]
   * @param {object} [data]
   * @param {object} [options]
   * @param {TaskData} [options.task]
   */
  constructor(formula = "1d20", data = {}, options = {}) {
    super(formula, data, options);
  }

  /** @type {TaskData} */
  get task() {
    return this.options.task;
  }

  /** The natural d20 result, once evaluated. */
  get die() {
    return this.dice[0]?.total ?? null;
  }

  /** Success, margin and special results, once evaluated. */
  get outcome() {
    if (!this._evaluated) return null;
    // The Horror Mode range stored at roll time (INT-28): a reroll is read against it too.
    return rollOutcome(this.die, this.task.target, this.task.verdict, this.task.horrorRange ?? 0);
  }

  /** @override */
  async _prepareChatRenderContext(options = {}) {
    const context = await super._prepareChatRenderContext(options);
    if (options.isPrivate) return context;
    return { ...context, ...TaskRoll.cardContext(this.task, this.outcome, this.die) };
  }

  /**
   * Context for the parts of a task card shared by rolled and routine tasks.
   * @param {TaskData} task
   * @param {ReturnType<typeof rollOutcome>} outcome
   * @param {number|null} die
   * @returns {object}
   */
  static cardContext(task, outcome, die) {
    const damage = hitDamage({ damage: task.damage, success: cardSuccess(task, outcome.success), die });
    const unannounced = task.target === null;
    // No wound and no roll request depends on the verdict: the card shows its number without waiting.
    const optionalVerdict = outcome.success === null && !verdictNeeded(task);
    const awaitingVerdict = outcome.success === null && !optionalVerdict;
    const spent = spentLine(task, outcome);
    const choices = taskChoices(task, {
      t: (key, data) => (data ? game.i18n.format(key, data) : game.i18n.localize(key)),
      stats: CONFIG.CYPHER.stats,
      skillLevels: CONFIG.CYPHER.skillLevels,
      spent: !!spent
    });
    const heal = healChoice(task, outcome.success);
    const raised = damageRaised({ task, damage });
    const t = (key, data) => (data ? game.i18n.format(key, data) : game.i18n.localize(key));
    // The scale may reach 15 (really impossible tasks): the stored difficulty tells which one was in use.
    const graduated =
      task.graduated && !task.routine && outcome.success !== null
        ? graduatedDifficulty(
            { die, difficulty: task.difficulty, base: task.base },
            {
              maxDifficulty: Math.max(
                CONFIG.CYPHER.limits.maxDifficulty,
                task.base ?? 0,
                task.difficulty ?? 0
              )
            }
          )
        : null;
    return {
      task,
      outcome,
      unannounced,
      awaitingVerdict,
      optionalVerdict,
      canChangeVerdict: unannounced && outcome.success !== null,
      outcomeClass: outcome.success === null ? "" : outcome.success ? "success" : "failure",
      // Marks the whole card of a 19 or 20 for the styles; not while the result is still concealed.
      effectClass: outcome.effect && !isConcealed(task.request) ? `effect-${outcome.effect}` : "",
      stat: CONFIG.CYPHER.stats[task.stat],
      // A plain Pool roll has no label of its own: the card names it ("Might Roll").
      statTitle: task.label
        ? null
        : game.i18n.format("CYPHER.Task.StatRoll", {
            stat: game.i18n.localize(CONFIG.CYPHER.stats[task.stat])
          }),
      // The net steps on the card ("3 steps eased"); Details lists where each came from. 0 says nothing.
      stepsLine: task.steps
        ? Math.abs(task.steps) === 1
          ? game.i18n.localize(task.steps > 0 ? "CYPHER.Task.StepsEasedOne" : "CYPHER.Task.StepsHinderedOne")
          : game.i18n.format(
              task.steps > 0 ? "CYPHER.Task.StepsEasedLine" : "CYPHER.Task.StepsHinderedLine",
              {
                steps: Math.abs(task.steps)
              }
            )
        : null,
      // A skill rolled from its row is already the card's title.
      skillName: task.skill === task.label ? null : task.skill,
      choices,
      unticked: untickedLine(task, t),
      // Spend costs off: the cost waits for its button, which a 20 (even after a reroll) takes away.
      spendCost: task.costPending && !outcome.free && task.cost > 0 ? task.cost : 0,
      costFree: !!task.costPending && !!outcome.free && task.cost > 0,
      // Apply defense results off: the wound, shield and Pool damage wait for their buttons.
      defenseButtons: defenseButtons(
        task.defensePending,
        outcome.success,
        task.defensePending ? fromUuidSync(task.actor) : null
      ),
      healButton: heal
        ? game.i18n.format("CYPHER.Card.Apply.Heal", {
            patient: heal.patientName,
            wound: woundLabel(heal.severity)
          })
        : null,
      // Spent at the roll with Spend from Pool: Refund gives it back once (not on cards from before).
      refundCost:
        task.spend === true
          ? refundAmount({ ...task, pending: !!task.costPending, free: !!outcome.free })
          : 0,
      refundedLine:
        task.costRefunded && task.cost > 0
          ? game.i18n.format("CYPHER.Card.Apply.Refunded", {
              amount: task.cost,
              pool: game.i18n.localize(CONFIG.CYPHER.stats[task.stat])
            })
          : null,
      // With a Details list the spent cost is its "Spent" row; the separate line is only for cards without one.
      spentLine:
        spent && !choices
          ? game.i18n.format("CYPHER.Card.Apply.SpentCost", {
              amount: spent.amount,
              pool: game.i18n.localize(CONFIG.CYPHER.stats[spent.stat])
            })
          : null,
      poolTakenLine: poolTakenText(task.defensePending) || null,
      xpLine: task.xpSpent > 0 ? game.i18n.format("CYPHER.Card.XPSpent", { xp: task.xpSpent }) : null,
      // Superheroics push (p. 130): its wound stays on a 20 (INT-29); left on the card, it waits for a button.
      pushLine: task.push && !task.pushPending ? game.i18n.localize("CYPHER.Card.Pushed") : null,
      pushWound: !!(task.push && task.pushPending),
      treatedLine: task.treated
        ? game.i18n.format("CYPHER.Card.Apply.Healed", {
            patient: task.treated.patientName,
            wound: woundLabel(task.treated.severity)
          })
        : null,
      damage,
      // Damage on hit applied it already: the buttons stay only for what it left out.
      applyShown: applyButtonsShown({
        applied: !!task.damageApplied,
        choice: damage !== null && !!outcome.effect,
        targets: task.damageApplied ? typedTargets(task) : [],
        appliedTo: task.damageAppliedTo ?? null,
        raised
      }),
      // A reroll raised the damage after it was applied on its own: the button adds the difference.
      raisedLine: raised
        ? game.i18n.format("CYPHER.Card.Apply.DamageRaised", { damage, applied: task.damageAppliedAmount })
        : null,
      effectDamage:
        damage !== null && outcome.effect
          ? hitDamage({ damage: task.damage, success: true, die, useEffect: true })
          : null,
      targetNames: (task.targets ?? []).map(uuid => fromUuidSync(uuid)?.name ?? "?").join(", "),
      rerolls: task.rerolls ?? [],
      canReroll: !task.routine && rerollOpen(task.request),
      desperate: !!task.desperate && !task.routine && rerollOpen(task.request),
      concealed: isConcealed(task.request),
      poolChange: poolChanged(task.request, task.stat)
        ? game.i18n.format("CYPHER.RollRequest.PoolChanged", {
            requested: game.i18n.localize(CONFIG.CYPHER.stats[task.request.requestedStat]),
            rolled: game.i18n.localize(CONFIG.CYPHER.stats[task.stat])
          })
        : null,
      graduatedLine: graduated
        ? t(graduated.steps > 0 ? "CYPHER.Task.GraduatedHigher" : "CYPHER.Task.GraduatedLower", {
            difficulty: graduated.beaten,
            steps: Math.abs(graduated.steps)
          })
        : null,
      horrorLine: outcome.horror
        ? game.i18n.format("CYPHER.Task.HorrorIntrusion", { range: task.horrorRange })
        : null,
      canIntrude: !task.intruded && !outcome.intrusion
    };
  }
}
