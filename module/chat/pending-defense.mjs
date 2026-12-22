/**
 * A defense left pending on a card (Apply defense results off): its buttons and what it gives now.
 */
import { defenseApplication, openDefenseChoices, rowSuccess } from "../rules/automation.mjs";
import { woundsLabel } from "./defense-text.mjs";
import { messageTask } from "./task-message.mjs";

/** The choices of a pending defense's buttons. */
export const DEFENSE_CHOICES = ["wound", "shield", "pool"];

/**
 * The apply buttons a pending defense shows now (see `openDefenseChoices`).
 * @param {object|null} pending   `{defense, wound, poolDamage, shieldId, done: {wound, pool}}`.
 * @param {boolean|null} success  The defense roll's current success; null while awaiting a verdict.
 * @param {Actor|null} actor      The defender.
 * @returns {{choice: string, icon: string, label: string}[]}
 */
export function defenseButtons(pending, success, actor) {
  if (!pending || success === null || success === undefined || !actor) return [];
  const result = defenseApplication({
    ...pending,
    success,
    shieldUsable: actor.shieldUsable?.(pending.shieldId)
  });
  const labels = {
    wound: () => game.i18n.format("CYPHER.Card.Apply.TakeWound", { wound: woundsLabel(result.wounds) }),
    shield: () =>
      game.i18n.format("CYPHER.Card.Apply.ShieldTakes", {
        shield: actor.items.get(pending.shieldId)?.name ?? ""
      }),
    pool: () =>
      game.i18n.format("CYPHER.Card.Apply.TakePool", {
        amount: result.poolDamage.amount,
        pool: game.i18n.localize(CONFIG.CYPHER.stats[result.poolDamage.stat] ?? "")
      })
  };
  return openDefenseChoices(result, pending.done).map(choice => ({
    choice,
    icon: DEFENSE_CHOICE_ICONS[choice],
    label: labels[choice]()
  }));
}

/** Icons of a pending defense's apply buttons. */
const DEFENSE_CHOICE_ICONS = {
  wound: "fa-solid fa-heart-crack",
  shield: "fa-solid fa-shield-halved",
  pool: "fa-solid fa-droplet"
};

/**
 * The current success of a defense left pending on a result card: the defense roll's card decides, so
 * a reroll there counts. Not defending (no card) is a failure; null while the card awaits a verdict.
 * @param {{messageId?: string|null, success?: boolean}} apply
 * @returns {boolean|null}
 */
export function applySuccess(apply) {
  const message = apply.messageId ? game.messages.get(apply.messageId) : null;
  const found = message ? messageTask(message) : null;
  return rowSuccess({ found: !!found, success: found?.outcome?.success, stored: apply.success });
}

/**
 * A result row as it stands now: a defense left pending shows the wound its roll lets through now.
 * @param {import("../rules/defense-card.mjs").DefenseResult|null} result
 * @returns {object|null}
 */
export function currentResult(result) {
  if (!result?.apply || result.shield) return result;
  const success = applySuccess(result.apply);
  // Awaiting the GM's verdict: nothing to show (or take) yet.
  if (success === null) return { ...result, outcome: null, awaiting: true };
  const now = defenseApplication({ ...result.apply, success });
  return { ...result, outcome: now.outcome, wound: now.wound, wounds: now.wounds };
}

/**
 * The apply buttons of a result row (Apply defense results off), until someone takes the attack.
 * @param {object|null} result
 * @returns {{choice: string, icon: string, label: string}[]}
 */
export function resultApplyButtons(result) {
  if (!result?.apply || result.pending || result.takenBy) return [];
  return defenseButtons(result.apply, applySuccess(result.apply), fromUuidSync(result.actor));
}

/**
 * A row's text, marked while part of it is still to apply.
 * @param {string} text
 * @param {object[]} buttons  From `resultApplyButtons`.
 * @param {object|null} [apply]  The row's pending defense, to say what was taken by hand.
 * @returns {string}
 */
export function pendingResultText(text, buttons, apply = null) {
  if (buttons.length) return game.i18n.format("CYPHER.Card.Apply.NotApplied", { text });
  const taken = poolTakenText(apply);
  return taken ? `${text} · ${taken}` : text;
}

/**
 * What a defense left pending says once its Pool damage was taken by hand ("" otherwise).
 * @param {{done?: {poolTaken?: boolean}, poolDamage?: {amount: number, stat: string}}|null} apply
 * @returns {string}
 */
export function poolTakenText(apply) {
  const damage = apply?.poolDamage;
  if (!apply?.done?.poolTaken || !(damage?.amount > 0)) return "";
  return game.i18n.format("CYPHER.Card.Apply.PoolTaken", {
    amount: damage.amount,
    pool: game.i18n.localize(CONFIG.CYPHER.stats[damage.stat] ?? "")
  });
}

/**
 * The fields of a pending defense on a result card, built on the GM's side from the card's attack: only
 * the shield, the defense roll's card and its success come from the defender.
 * @param {string} defense
 * @param {object} attack
 * @param {{shieldId?: string|null, messageId?: string|null, success?: boolean}} [from]
 * @returns {object}
 */
export function pendingApply(defense, attack, { shieldId = null, messageId = null, success = false } = {}) {
  return {
    defense,
    wound: attack.wound || null,
    count: attack.count ?? 1,
    onDodge: attack.onDodge || null,
    ignoreArmor: !!attack.ignoreArmor,
    poolDamage: attackPoolDamage(attack) ?? null,
    shieldId: typeof shieldId === "string" ? shieldId : null,
    messageId: typeof messageId === "string" ? messageId : null,
    success: !!success,
    done: { wound: false, pool: false }
  };
}

/**
 * The Pool damage an attack deals, if any.
 * @param {object} attack
 * @returns {{stat: string, amount: number}|undefined}
 */
export function attackPoolDamage(attack) {
  return attack.poolDamage?.stat && attack.poolDamage.amount > 0
    ? { stat: attack.poolDamage.stat, amount: attack.poolDamage.amount }
    : undefined;
}
