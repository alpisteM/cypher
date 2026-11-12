import { changePicks } from "../rules/sentence-change.mjs";
import { resolveItems } from "../documents/sentence.mjs";
import { SYSTEM_ID } from "../settings.mjs";

const { DialogV2 } = foundry.applications.api;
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
  const { stats } = CONFIG.CYPHER;
  const statOptions = Object.entries(stats)
    .map(([key, label]) => `<option value="${key}">${game.i18n.localize(label)}</option>`)
    .join("");
  const groups = [];
  // A superhero type asks the Superheroics Pool once (p. 130); its Pool points go there.
  const superhero = item.type === "type" && system.rank > 0;
  if (superhero) {
    groups.push(
      field(
        game.i18n.localize("CYPHER.Choice.SuperheroicsPool"),
        `<select name="superheroics">${statOptions}</select>`
      )
    );
  }

  (system.poolChoices ?? []).forEach(({ points, stats: offered, superheroics }, index) => {
    if (superhero && superheroics) return;
    const options = [...offered]
      .map(key => `<option value="${key}">${game.i18n.localize(stats[key])}</option>`)
      .join("");
    groups.push(
      field(
        game.i18n.format("CYPHER.Choice.Pool", { points }),
        `<select name="pools.${index}">${options}</select>`
      )
    );
  });
  for (let i = 0; i < system.edge; i++) {
    groups.push(
      field(game.i18n.localize("CYPHER.Choice.Edge"), `<select name="edge.${i}">${statOptions}</select>`)
    );
  }
  system.skills.forEach(({ choices }, index) => {
    if (choices.length < 2) return;
    const options = choices.map(name => `<option>${foundry.utils.escapeHTML(name)}</option>`).join("");
    groups.push(
      field(game.i18n.localize("CYPHER.Choice.Skill"), `<select name="skills.${index}">${options}</select>`)
    );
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

  const result = await DialogV2.input({
    window: {
      title: game.i18n.format("CYPHER.Choice.Title", { name: item.name }),
      icon: "fa-solid fa-list-check"
    },
    classes: ["cypher", "themed", "theme-dark", "sentence-choices"],
    position: { width: 520 },
    content: groups.join(""),
    render: (_event, dialog) => limitPicks(dialog.element, needed),
    ok: { label: "CYPHER.Choice.Apply", icon: "fa-solid fa-check" }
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

/**
 * @param {string} label
 * @param {string} input
 * @returns {string}
 */
function field(label, input) {
  return `<div class="form-group"><label>${label}</label><div class="form-fields">${input}</div></div>`;
}
