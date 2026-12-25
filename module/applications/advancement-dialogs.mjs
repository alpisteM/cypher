import { canBuyAdvancement } from "../rules/advancement.mjs";
import { hasFlowchart } from "../rules/focus-flowchart.mjs";
import { focusPickSources } from "../rules/sentence-change.mjs";
import { SYSTEM_ID } from "../settings.mjs";
import CompendiumBrowser from "./compendium-browser.mjs";
import { askConfirm, askForm, field, pickList, poolChoices, select } from "./dialogs.mjs";
import { chooseFocusFlowchart } from "./focus-flowchart-dialog.mjs";
import { splitPoints } from "./points-dialog.mjs";

const t = (key, data) => (data ? game.i18n.format(key, data) : game.i18n.localize(key));

/**
 * Ask for what an advancement needs, warn about tier restrictions, and buy it.
 * @param {Actor} actor
 * @param {string} key  A key of CONFIG.CYPHER.advancements.
 * @returns {Promise<ChatMessage|null>}
 */
export async function buyAdvancementFlow(actor, key) {
  const check = canBuyAdvancement(actor.system, key);
  if (!check.ok) {
    ui.notifications.warn(t(`CYPHER.Warning.${check.reason}`));
    return null;
  }
  const choice = await advancementChoice(actor, key);
  if (!choice) return null;
  const { warnings } = canBuyAdvancement(actor.system, key, choice);
  if (warnings.length) {
    const confirmed = await askConfirm({
      title: t(CONFIG.CYPHER.advancements[key]),
      cost: CONFIG.CYPHER.advancementCost,
      content: warnings.map(w => `<p>${t(`CYPHER.Progress.Warning.${w}`)}</p>`).join(""),
      yes: "CYPHER.Dialog.BuyAnyway"
    });
    if (!confirmed) return null;
  }
  return actor.buyAdvancement(key, choice);
}

/**
 * The choice an advancement needs.
 * @param {Actor} actor
 * @param {string} key
 * @returns {Promise<import("../documents/progress.mjs").AdvancementChoice|null>}
 */
async function advancementChoice(actor, key) {
  const { CYPHER } = CONFIG;
  const shell = { title: t(CYPHER.advancements[key]), cost: CYPHER.advancementCost };
  const ok = "CYPHER.Sheet.Buy";
  const input = options => askForm({ ...shell, ok, ...options });

  switch (key) {
    case "capabilities": {
      const { pools } = actor.system.toObject();
      const now = Object.fromEntries(
        Object.keys(CYPHER.stats).map(stat => [stat, { value: pools[stat].max }])
      );
      const split = await splitPoints({ ...shell, ok, points: CYPHER.capabilityPoints, pools: now });
      return split && { pools: split };
    }
    case "perfection": {
      const result = await input({
        content: `<p>${t("CYPHER.Dialog.EdgeStat")}</p>${poolChoices("stat")}`
      });
      return result ? { stat: result.stat } : null;
    }
    case "effort": {
      const content = `<p>${t("CYPHER.Dialog.EffortHint", { effort: `<strong>${actor.system.effort + 1}</strong>` })}</p>`;
      return (await askConfirm({ ...shell, content, yes: ok })) ? {} : null;
    }
    case "skill":
      return skillChoice(actor, input);
    case "other":
      return otherChoice(actor, input);
  }
  return null;
}

/**
 * @param {Actor} actor
 * @param {(options: object) => Promise<object|null>} input
 */
async function skillChoice(actor, input) {
  const named = items => items.map(item => [item.id, item.name]);
  const skills = actor.itemTypes.skill.filter(skill => skill.system.level !== "expert");
  const kinds = Object.entries(CONFIG.CYPHER.skillAdvancements);
  const only = (variants, content) => `<div data-for="${variants}">${content}</div>`;
  const content = [
    pickList(
      "variant",
      kinds.map(([value, label]) => ({ value, label: t(label) }))
    ),
    only("train", field(t("CYPHER.Dialog.SkillName"), `<input type="text" name="name" />`)),
    only(
      "specialize cancelInability",
      field(t("CYPHER.Dialog.SkillExisting"), select("skillId", named(skills)))
    ),
    only(
      "ability",
      field(t("CYPHER.Dialog.SkillAbility"), select("abilityId", named(actor.itemTypes.ability)))
    ),
    `<label class="checkbox"><input type="checkbox" name="combat" /> ${t("CYPHER.Dialog.Combat")}</label>`
  ].join("");
  // Only the field of the picked kind shows.
  const render = (_dialog, form) => {
    const show = () => {
      for (const part of form.querySelectorAll("[data-for]")) {
        part.hidden = !part.dataset.for.split(" ").includes(form.elements.variant.value);
      }
    };
    form.addEventListener("change", show);
    show();
  };
  const result = await input({ content, render });
  if (!result) return null;
  const { variant } = result;
  const combat = !!result.combat;
  if (variant === "ability") return { variant, itemId: result.abilityId, attack: combat };
  if (variant === "train") return { variant, name: result.name, combat };
  return { variant, itemId: result.skillId, combat };
}

/**
 * @param {Actor} actor
 * @param {(options: object) => Promise<object|null>} input
 */
async function otherChoice(actor, input) {
  const rows = Object.entries(CONFIG.CYPHER.advancementOthers).map(([value, label]) => ({
    value,
    label: t(label),
    hint: t(`${label}Hint`)
  }));
  const result = await input({ content: pickList("option", rows) });
  if (!result?.option) return null;
  const { option } = result;
  if (option !== "focus" && option !== "genre") return { option };
  if (option === "genre" && actor.system.sentence.realWorld) {
    const name = await chooseGenreSkill();
    return name ? { option, name } : null;
  }
  const picked = await chooseAbility(actor, option);
  return picked ? { option, ...picked } : null;
}

/**
 * Choose a focus ability (not yet held, from any active focus within its tier limit) or a genre
 * ability. A former focus never offers; a switched-to focus offers tiers below the character's
 * (INT-25); any other active focus up to the character's tier (p. 315). When a source focus has a
 * flowchart, the pick happens on the flowcharts (linked abilities only, unless "Allow unlinked").
 * @param {Actor} actor
 * @param {"focus"|"genre"} kind
 * @returns {Promise<{uuid: string, focusId: string|null, unlinked?: boolean}|null>}  The ability, the
 *   focus it is from and whether it was taken without a line on the flowchart.
 */
export async function chooseAbility(actor, kind) {
  const owned = new Set(actor.itemTypes.ability.map(item => item.name));
  let narrow;
  /** Focus by ability UUID: the first source listing it owns it. */
  const owners = new Map();
  if (kind === "focus") {
    const foci = actor.itemTypes.focus;
    const sources = actor.system.sentence.realWorld
      ? []
      : focusPickSources(
          foci.map(focus => ({ id: focus.id, role: focus.getFlag(SYSTEM_ID, "focusRole") ?? null })),
          actor.system.tier
        );
    if (!sources.length) {
      ui.notifications.warn(t("CYPHER.Warning.noFocus"));
      return null;
    }
    if (sources.some(({ id }) => hasFlowchart(actor.items.get(id)?.system.abilities ?? []))) {
      return chooseFocusFlowchart(actor, sources);
    }
    const tiers = new Map();
    for (const { id, maxTier } of sources) {
      const focus = actor.items.get(id);
      for (const entry of focus.system.abilities) {
        if (entry.tier > maxTier || owners.has(entry.uuid)) continue;
        owners.set(entry.uuid, focus);
        tiers.set(entry.uuid, entry.tier);
      }
    }
    const several = sources.length > 1;
    narrow = {
      allow: new Set(tiers.keys()),
      deny: owned,
      hint: raw => {
        const tier = t("CYPHER.Choice.Tier", { tier: tiers.get(raw.uuid) });
        return several ? `${tier} · ${owners.get(raw.uuid)?.name ?? ""}` : tier;
      }
    };
  } else {
    narrow = { filter: raw => foundry.utils.getProperty(raw, "system.origin") === "genre", deny: owned };
  }
  const uuid = await CompendiumBrowser.choose({
    title: t(`CYPHER.Dialog.Choose.${kind}`),
    category: "ability",
    narrow
  });
  return uuid ? { uuid, focusId: owners.get(uuid)?.id ?? null } : null;
}

/**
 * Ask for the skill a Real World character gains in place of a genre ability.
 * @returns {Promise<string|null>}
 */
export async function chooseGenreSkill() {
  const result = await askForm({
    title: t("CYPHER.Sheet.PendingSkillTitle"),
    content: field(
      t("Name"),
      `<input type="text" name="name" required autofocus />`,
      t("CYPHER.Sheet.PendingSkillHint")
    ),
    ok: "CYPHER.Dialog.Add"
  });
  return result?.name?.trim() || null;
}

/**
 * Ask for a new arc's name and description.
 * @returns {Promise<{name: string, description: string}|null>}
 */
export async function newArcDialog() {
  const label = name => t(`CYPHER.Actor.Character.FIELDS.arcs.element.${name}.label`);
  const result = await askForm({
    title: t("CYPHER.Sheet.NewArc"),
    content: [
      field(label("name"), `<input type="text" name="name" required autofocus />`),
      field(
        label("description"),
        `<textarea name="description" rows="3"></textarea>`,
        t("CYPHER.Sheet.NewArcHint")
      )
    ].join(""),
    ok: "CYPHER.Dialog.Create"
  });
  return result ? { name: result.name, description: result.description } : null;
}
