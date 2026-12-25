import { changePicks } from "../rules/sentence-change.mjs";
import { resolveItems } from "../documents/sentence.mjs";
import { SYSTEM_ID } from "../settings.mjs";
import { askForm, field, poolChoices, select } from "./dialogs.mjs";

const { renderTemplate } = foundry.applications.handlebars;

/** One focus ability to choose: a checkbox and a row that opens its description. */
export const ABILITY_PICK_TEMPLATE = "systems/cypher/templates/apps/ability-pick.hbs";

/**
 * What a focus ability shows when it is offered as a choice.
 * @param {Item} ability
 * @param {object} [options]
 * @param {boolean} [options.picked=false]
 * @param {boolean} [options.locked=false]     The limit is reached, so it can't be picked.
 * @param {boolean} [options.open=false]       Show the description.
 * @param {boolean} [options.showTier=false]
 * @param {string} [options.inputName]         Form field of the checkbox, in a dialog.
 * @returns {Promise<object>}
 */
export async function abilityPickContext(ability, options = {}) {
  const { abilityActivations } = CONFIG.CYPHER;
  const { activation, description, tier } = ability.system;
  const { showTier, ...state } = options;
  return {
    ...state,
    uuid: ability.uuid,
    name: ability.name,
    tier: showTier ? game.i18n.format("CYPHER.Choice.Tier", { tier }) : "",
    cost: ability.abilityCost()?.text ?? "",
    activation: game.i18n.localize(abilityActivations[activation]),
    description: await foundry.applications.ux.TextEditor.implementation.enrichHTML(description, {
      relativeTo: ability
    })
  };
}

/**
 * The focus abilities a character may pick from: those of tier ≤ `maxTier`, or only of `onlyTier`.
 * @param {Item} focus
 * @param {{maxTier: number, onlyTier?: number|null}} limits
 * @returns {Promise<Item[]>}
 */
export async function focusOptions(focus, { maxTier, onlyTier = null }) {
  const entries = focus.system.abilities.filter(entry =>
    onlyTier === null ? entry.tier <= maxTier : entry.tier === onlyTier
  );
  const items = await resolveItems(entries.map(entry => entry.uuid));
  return items.sort((a, b) => a.system.tier - b.system.tier || a.name.localeCompare(b.name));
}

/**
 * Ask the player the choices a sentence item needs: the stat of each "Edge of your choice", the skill
 * of each training with alternatives and, for a focus, its abilities. How many abilities, and of which
 * tiers, depends on how the focus joins the sentence (GM's Guide p. 42–43).
 * @param {Actor} actor
 * @param {Item} item   The sentence item about to be added.
 * @param {import("../documents/sentence.mjs").ChangeMode} [mode]  Read from an embedded item's flag
 *   when not given.
 * @returns {Promise<import("../documents/sentence.mjs").SentenceChoices|null>}  null if cancelled.
 */
export async function sentenceChoices(actor, item, mode = item.getFlag(SYSTEM_ID, "changeMode") ?? "new") {
  const { system } = item;
  const t = (key, data) => (data ? game.i18n.format(key, data) : game.i18n.localize(key));
  const groups = [];
  const pool = (label, name, options) =>
    groups.push(`<div class="pool-choice"><p>${t(...label)}</p>${poolChoices(name, options)}</div>`);
  // A superhero type asks the Superheroics Pool once (p. 130); its Pool points go there.
  const superhero = item.type === "type" && system.rank > 0;
  if (superhero) pool(["CYPHER.Choice.SuperheroicsPool"], "superheroics");
  (system.poolChoices ?? []).forEach(({ points, stats, superheroics }, index) => {
    if (superhero && superheroics) return;
    pool(["CYPHER.Choice.Pool", { points }], `pools.${index}`, { stats });
  });
  for (let i = 0; i < system.edge; i++) pool(["CYPHER.Choice.Edge"], `edge.${i}`);
  system.skills.forEach(({ choices }, index) => {
    if (choices.length < 2) return;
    const options = choices.map(name => [name, name]);
    groups.push(field(t("CYPHER.Choice.Skill"), select(`skills.${index}`, options)));
  });

  let picks = [];
  const limits = changePicks(mode, actor.system.tier);
  const needed = limits.count;
  if (item.type === "focus") {
    picks = needed > 0 ? await focusOptions(item, limits) : [];
    const rows = await Promise.all(
      picks.map(async (ability, index) =>
        renderTemplate(
          ABILITY_PICK_TEMPLATE,
          await abilityPickContext(ability, { inputName: `pick.${index}`, showTier: true })
        )
      )
    );
    groups.push(
      `<fieldset class="focus-picks"><legend>${game.i18n.format("CYPHER.Choice.FocusPicks", { count: needed })}</legend>${
        rows.length
          ? `<p class="hint focus-count">${game.i18n.format("CYPHER.Choice.Picked", { count: 0, needed })}</p>${rows.join("")}`
          : `<p class="hint">${game.i18n.localize("CYPHER.Choice.NoAbilities")}</p>`
      }</fieldset>`
    );
  }
  if (!groups.length) return {};

  const result = await askForm({
    title: item.name,
    img: item.img,
    classes: ["sentence-choices"],
    width: 480,
    content: groups.join(""),
    render: dialog => limitPicks(dialog.element, needed),
    ok: "CYPHER.Choice.Apply"
  });
  if (!result) return null;
  const data = foundry.utils.expandObject(result);
  return {
    edge: Object.values(data.edge ?? {}),
    pools: Object.values(data.pools ?? {}),
    skills: Object.entries(data.skills ?? {}).reduce((list, [index, name]) => {
      list[index] = name;
      return list;
    }, []),
    focusPicks: picks.filter((_, index) => data.pick?.[index]).map(ability => ability.uuid),
    ...(superhero ? { superheroics: data.superheroics } : {})
  };
}

/**
 * Keep the dialog's count current and lock the other abilities once enough are picked.
 * @param {HTMLElement} element
 * @param {number} needed
 */
function limitPicks(element, needed) {
  const boxes = [...element.querySelectorAll(".ability-pick input[type=checkbox]")];
  const count = element.querySelector(".focus-count");
  element.querySelector(".focus-picks")?.addEventListener("change", () => {
    const picked = boxes.filter(box => box.checked).length;
    count.textContent = game.i18n.format("CYPHER.Choice.Picked", { count: picked, needed });
    for (const box of boxes) {
      box.disabled = !box.checked && picked >= needed;
      box.closest(".ability-pick").classList.toggle("locked", box.disabled);
    }
  });
}
