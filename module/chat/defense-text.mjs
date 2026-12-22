/**
 * What the cards say about defenses and wounds, shared by the attack, roll request and task cards.
 */

/** Icons of the defense buttons on an NPC attack card. */
export const DEFENSE_ICONS = {
  block: "fa-solid fa-hand",
  dodge: "fa-solid fa-person-running",
  shield: "fa-solid fa-shield-halved",
  stat: "fa-solid fa-shield",
  none: "fa-solid fa-heart-crack"
};

/**
 * A character's first equipped, unbroken shield.
 * @param {Actor|null} actor
 * @returns {Item|null}
 */
export function usableShield(actor) {
  return (
    actor?.items.find(
      item => item.type === "equipment" && item.system.shield && item.system.equipped && !item.system.broken
    ) ?? null
  );
}

/**
 * Localized label of a wound severity, in lower case for running text.
 * @param {string} severity
 * @returns {string}
 */
export function woundLabel(severity) {
  const label = CONFIG.CYPHER.wounds[severity]?.label;
  return label ? game.i18n.localize(label).toLocaleLowerCase() : "";
}

/**
 * Localized wounds taken, for running text: "a moderate wound", "2 major wounds", or a list.
 * @param {string[]} [wounds]
 * @returns {string}
 */
export function woundsLabel(wounds = []) {
  if (!wounds?.length) return "";
  if (wounds.length === 1)
    return game.i18n.format("CYPHER.NPCAttack.WoundOne", { wound: woundLabel(wounds[0]) });
  if (wounds.every(wound => wound === wounds[0])) {
    return game.i18n.format("CYPHER.NPCAttack.WoundMany", {
      count: wounds.length,
      wound: woundLabel(wounds[0])
    });
  }
  return wounds
    .map(wound => game.i18n.format("CYPHER.NPCAttack.WoundOne", { wound: woundLabel(wound) }))
    .join(", ");
}

/**
 * Localized name of a defense on an attack card.
 * @param {string} defense
 * @param {object} attack
 * @returns {string}
 */
export function defenseLabel(defense, attack) {
  if (defense === "stat") {
    const stat = game.i18n.localize(CONFIG.CYPHER.stats[attack.stat] ?? "");
    return game.i18n.format("CYPHER.NPCAttack.DefendStat", { stat });
  }
  if (defense in CONFIG.CYPHER.defenses) return game.i18n.localize(CONFIG.CYPHER.defenses[defense].label);
  return game.i18n.localize(`CYPHER.NPCAttack.Defense.${defense}`);
}

/**
 * One line of the results list: what happened to a defender.
 * @param {import("../rules/defense-card.mjs").DefenseResult & {name: string}} result
 * @param {object} attack
 * @returns {string}
 */
export function resultText(result, attack) {
  if (result.pending || result.awaiting) {
    return game.i18n.format("CYPHER.NPCAttack.Result.Pending", { name: result.name });
  }
  if (result.takenBy) {
    return game.i18n.format("CYPHER.NPCAttack.Result.TakenBy", { name: result.name, taker: result.takenBy });
  }
  if (result.undone) return game.i18n.format("CYPHER.NPCAttack.Result.Undone", { name: result.name });
  const pool = attack.poolDamage ?? {};
  const data = {
    name: result.name,
    defense: defenseLabel(result.defense, attack),
    // Older results stored a single wound.
    wound: woundsLabel(result.wounds ?? (result.wound ? [result.wound] : [])),
    amount: pool.amount ?? 0,
    stat: game.i18n.localize(CONFIG.CYPHER.stats[pool.stat] ?? "")
  };
  if (result.shield) return game.i18n.format("CYPHER.NPCAttack.Result.Shield", data);
  // A dodge that still let the attack's dodge wound through (INT-24).
  if (result.defense === "dodge" && result.outcome === "avoided" && result.wounds?.length) {
    return game.i18n.format("CYPHER.NPCAttack.Result.DodgedWound", data);
  }
  // An attack with no wound only deals Pool damage: say how much was taken.
  const poolOnly = !attack.wound && result.outcome !== "avoided";
  if (result.defense === "none") {
    return game.i18n.format(`CYPHER.NPCAttack.Result.${poolOnly ? "PoolNone" : "None"}`, data);
  }
  if (poolOnly) return game.i18n.format("CYPHER.NPCAttack.Result.PoolTaken", data);
  // A block that left no wound: the GM may still apply the attack's other effects.
  const blocked =
    result.outcome === "avoided" && ["block", "shield"].includes(result.defense) && attack.wound;
  if (blocked) return game.i18n.format("CYPHER.NPCAttack.Result.Blocked", data);
  const key = { avoided: "Avoided", reduced: "Reduced", taken: "Taken" }[result.outcome] ?? "Taken";
  return game.i18n.format(`CYPHER.NPCAttack.Result.${key}`, data);
}
