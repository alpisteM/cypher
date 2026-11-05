import { canBuyAdvancement } from "../rules/advancement.mjs";
import ItemPicker, { genreAbilityCandidates } from "./item-picker.mjs";
import { focusOptions } from "./sentence-choices.mjs";

const { DialogV2 } = foundry.applications.api;
const t = (key, data) => (data ? game.i18n.format(key, data) : game.i18n.localize(key));
const escape = text => foundry.utils.escapeHTML(String(text ?? ""));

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
    const confirmed = await DialogV2.confirm({
      window: { title: t(CONFIG.CYPHER.advancements[key]), icon: "fa-solid fa-triangle-exclamation" },
      classes: ["cypher", "themed", "theme-dark"],
      content:
        warnings.map(w => `<p>${t(`CYPHER.Progress.Warning.${w}`)}</p>`).join("") +
        `<p>${t("CYPHER.Dialog.BuyAnyway")}</p>`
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
  const title = `${t(CYPHER.advancements[key])} · ${t("CYPHER.Sheet.BuyCost", { xp: CYPHER.advancementCost })}`;
  const input = content =>
    DialogV2.input({
      window: { title, icon: "fa-solid fa-arrow-trend-up" },
      classes: ["cypher", "themed", "theme-dark", "advancement-dialog"],
      content,
      ok: { label: "CYPHER.Sheet.Buy", icon: "fa-solid fa-check" }
    });
  const statOptions = Object.entries(CYPHER.stats)
    .map(([value, label]) => `<option value="${value}">${t(label)}</option>`)
    .join("");

  switch (key) {
    case "capabilities": {
      const fields = Object.entries(CYPHER.stats)
        .map(
          ([stat, label]) =>
            `<div class="form-group"><label>${t(label)}</label><div class="form-fields">
            <input type="number" name="${stat}" value="0" min="0" max="${CYPHER.capabilityPoints}" step="1" /></div></div>`
        )
        .join("");
      const result = await input(
        `<p>${t("CYPHER.Dialog.CapabilitiesHint", { points: CYPHER.capabilityPoints })}</p>${fields}`
      );
      if (!result) return null;
      return {
        pools: Object.fromEntries(Object.keys(CYPHER.stats).map(stat => [stat, Number(result[stat]) || 0]))
      };
    }
    case "perfection": {
      const result = await input(
        field(t("CYPHER.Dialog.EdgeStat"), `<select name="stat">${statOptions}</select>`)
      );
      return result ? { stat: result.stat } : null;
    }
    case "effort": {
      const confirmed = await DialogV2.confirm({
        window: { title, icon: "fa-solid fa-arrow-trend-up" },
        classes: ["cypher", "themed", "theme-dark"],
        content: `<p>${t("CYPHER.Dialog.EffortHint", { effort: actor.system.effort + 1 })}</p>`
      });
      return confirmed ? {} : null;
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
 * @param {(content: string) => Promise<object|null>} input
 */
async function skillChoice(actor, input) {
  const { CYPHER } = CONFIG;
  const options = (items, filter) =>
    items
      .filter(filter)
      .map(item => `<option value="${item.id}">${escape(item.name)}</option>`)
      .join("");
  const skills = actor.itemTypes.skill;
  const variants = Object.entries(CYPHER.skillAdvancements)
    .map(([value, label]) => `<option value="${value}">${t(label)}</option>`)
    .join("");
  const content = [
    field(t("CYPHER.Dialog.SkillVariant"), `<select name="variant">${variants}</select>`),
    field(
      t("CYPHER.Dialog.SkillName"),
      `<input type="text" name="name" />`,
      t("CYPHER.Dialog.SkillNameHint")
    ),
    field(
      t("CYPHER.Dialog.SkillExisting"),
      `<select name="skillId"><option value=""></option>${options(skills, s => s.system.level !== "expert")}</select>`,
      t("CYPHER.Dialog.SkillExistingHint")
    ),
    field(
      t("CYPHER.Dialog.SkillAbility"),
      `<select name="abilityId"><option value=""></option>${options(actor.itemTypes.ability, () => true)}</select>`
    ),
    field(t("CYPHER.Dialog.Combat"), `<input type="checkbox" name="combat" />`, t("CYPHER.Dialog.CombatHint"))
  ].join("");
  const result = await input(content);
  if (!result) return null;
  const { variant } = result;
  const combat = !!result.combat;
  if (variant === "ability") return { variant, itemId: result.abilityId, attack: combat };
  if (variant === "train") return { variant, name: result.name, combat };
  return { variant, itemId: result.skillId, combat };
}

/**
 * @param {Actor} actor
 * @param {(content: string) => Promise<object|null>} input
 */
async function otherChoice(actor, input) {
  const { CYPHER } = CONFIG;
  const radios = Object.entries(CYPHER.advancementOthers)
    .map(
      ([value, label], index) =>
        `<label class="radio"><input type="radio" name="option" value="${value}" ${index ? "" : "checked"} />
        <strong>${t(label)}</strong> <span class="hint">${t(`${label}Hint`)}</span></label>`
    )
    .join("");
  const result = await input(radios);
  if (!result?.option) return null;
  const { option } = result;
  if (option !== "focus" && option !== "genre") return { option };
  if (option === "genre" && actor.system.sentence.realWorld) {
    const name = await chooseGenreSkill();
    return name ? { option, name } : null;
  }
  const uuid = await chooseAbility(actor, option);
  return uuid ? { option, uuid } : null;
}

/**
 * Choose a focus ability (of the character's tier or lower, not yet held) or a genre ability.
 * @param {Actor} actor
 * @param {"focus"|"genre"} kind
 * @returns {Promise<string|null>}  The ability's UUID.
 */
export async function chooseAbility(actor, kind) {
  const owned = new Set(actor.itemTypes.ability.map(item => item.name));
  let entries;
  if (kind === "focus") {
    const focus = actor.system.sentence.focus;
    if (!focus) {
      ui.notifications.warn(t("CYPHER.Warning.noFocus"));
      return null;
    }
    const abilities = await focusOptions(focus, actor.system.tier);
    entries = abilities
      .filter(ability => !owned.has(ability.name))
      .map(ability => ({
        uuid: ability.uuid,
        name: ability.name,
        img: ability.img,
        hint: t("CYPHER.Choice.Tier", { tier: ability.system.tier })
      }));
  } else {
    entries = (await genreAbilityCandidates()).filter(entry => !owned.has(entry.name));
  }
  return ItemPicker.pick({ title: t(`CYPHER.Dialog.Choose.${kind}`), entries, type: "ability" });
}

/**
 * Ask for the skill a Real World character gains in place of a genre ability.
 * @returns {Promise<string|null>}
 */
export async function chooseGenreSkill() {
  const result = await DialogV2.input({
    window: { title: "CYPHER.Sheet.PendingSkillTitle", icon: "fa-solid fa-graduation-cap" },
    classes: ["cypher", "themed", "theme-dark"],
    content: field(
      t("Name"),
      `<input type="text" name="name" required autofocus />`,
      t("CYPHER.Sheet.PendingSkillHint")
    ),
    ok: { label: "CYPHER.Sheet.PendingSkillTitle", icon: "fa-solid fa-graduation-cap" }
  });
  return result?.name?.trim() || null;
}

/**
 * Ask for a new arc's name and description.
 * @returns {Promise<{name: string, description: string}|null>}
 */
export async function newArcDialog() {
  const result = await DialogV2.input({
    window: { title: "CYPHER.Sheet.NewArc", icon: "fa-solid fa-route" },
    classes: ["cypher", "themed", "theme-dark"],
    content: [
      field(
        t("CYPHER.Actor.Character.FIELDS.arcs.element.name.label"),
        `<input type="text" name="name" required />`
      ),
      `<div class="form-group stacked"><label>${t("CYPHER.Actor.Character.FIELDS.arcs.element.description.label")}</label>
        <textarea name="description" rows="3"></textarea></div>`,
      `<p class="hint">${t("CYPHER.Sheet.NewArcHint")}</p>`
    ].join(""),
    ok: { label: "CYPHER.Sheet.NewArc", icon: "fa-solid fa-route" }
  });
  return result ? { name: result.name, description: result.description } : null;
}

/**
 * @param {string} label
 * @param {string} input
 * @param {string} [hint]
 * @returns {string}
 */
function field(label, input, hint) {
  return `<div class="form-group"><label>${label}</label><div class="form-fields">${input}</div>${
    hint ? `<p class="hint">${hint}</p>` : ""
  }</div>`;
}
