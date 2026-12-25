import { askForm } from "./dialogs.mjs";
import { currentLimits } from "../settings.mjs";
import { canPush, pushRollsOver } from "../rules/superhero.mjs";
import { applyRules, effortDamagePerLevel } from "../rules/attack.mjs";
import { spendPlan } from "../rules/automation.mjs";
import {
  initiativeFormula,
  pickedDifficulty,
  resolveTask,
  swapSkillAssets,
  taskCost,
  validateEffort
} from "../rules/task.mjs";

const { loadTemplates, renderTemplate } = foundry.applications.handlebars;

/** Where each dialog's rows live. */
const PARTIALS = ["stepper", "pips", "effort", "task-rule"].map(
  name => `systems/cypher/templates/dialog/${name}.hbs`
);

/**
 * Dialog to configure a task before rolling: Pool, difficulty, skill, assets, Effort and modifiers. What
 * each one does shows at the end of its row; the foot of the window shows the number to roll.
 */
export default class TaskDialog {
  /** @type {string} */
  static TEMPLATE = "systems/cypher/templates/dialog/task.hbs";

  /**
   * Prompt the user for a task configuration.
   * @param {Actor} actor           The character attempting the task.
   * @param {object} defaults       Initial values (see CypherActor#rollTask).
   * @returns {Promise<object|null>} The chosen configuration, or null if cancelled.
   */
  static async prompt(actor, defaults) {
    const { CYPHER } = CONFIG;
    const t = key => game.i18n.localize(key);
    // Limits per Pool (spec §6.7): the stat can change in the dialog, and Superheroics raises one Pool's.
    const limits = Object.fromEntries(
      Object.keys(CYPHER.stats).map(stat => [stat, currentLimits(actor, stat)])
    );
    const maxEffort = Math.max(...Object.values(limits).map(limit => limit.maxEffort));
    const { maxDifficulty } = limits[defaults.stat] ?? currentLimits(actor, defaults.stat);
    const superhero = actor.system.superhero;
    const pushStat = Object.keys(CYPHER.stats).find(stat => canPush(superhero, stat)) ?? null;
    const skillAssets = id => actor.items.get(id)?.system.assets ?? 0;
    let currentAssets = skillAssets(defaults.skill);
    const upTo = max => Array.from({ length: max }, (_, index) => index + 1);
    const { ease = 0, damage = 0, ability = 0, free = 0 } = defaults.effort ?? {};
    // Effort on damage only for an attack that deals some.
    const effortDamage = !!defaults.attack && defaults.damage !== null;
    const rules = (defaults.rules ?? []).map(rule => this.#ruleRow(rule, actor));
    await loadTemplates(PARTIALS);
    const content = await renderTemplate(this.TEMPLATE, {
      initiative: false,
      ...defaults,
      effortDamage,
      sharedEffort: effortDamage || !!defaults.abilityOptions,
      // One card per use of Effort: its short name, and the whole one for a screen reader.
      effortUses: [
        { field: "effortEase", value: ease, name: "EffortEaseShort", label: "LowerDifficulty" },
        effortDamage && {
          field: "effortDamage",
          value: damage,
          name: "EffortDamageShort",
          label: "RaiseDamage"
        },
        defaults.abilityOptions && {
          field: "effortAbility",
          value: ability,
          name: "EffortAbilityShort",
          label: "ImproveAbility"
        }
      ]
        .filter(Boolean)
        .map(use => ({ ...use, name: `CYPHER.Task.${use.name}`, label: `CYPHER.Task.${use.label}` })),
      assets: swapSkillAssets(defaults.assets ?? 0, 0, currentAssets),
      fixedStat: !!defaults.initiative || !!defaults.dialogLock?.stat,
      stats: Object.fromEntries(Object.entries(CYPHER.stats).map(([key, label]) => [key, t(label)])),
      // Only a free roll can leave it unannounced: a task with a set difficulty keeps its number.
      openDifficulty: defaults.difficulty === null,
      difficulties: Object.entries(CYPHER.difficulties)
        .filter(([level]) => Number(level) <= Math.max(maxDifficulty, defaults.difficulty ?? 0))
        .map(([level, label]) => ({ level, label: `${level} ${t(label)}` })),
      timingHint: {
        firstAction: "CYPHER.Combat.Timing.AbilityFirst",
        lastAction: "CYPHER.Combat.Timing.AbilityLast"
      }[defaults.timing],
      skills: Object.fromEntries(
        actor.itemTypes.skill.map(skill => [
          skill.id,
          `${skill.name} (${t(CYPHER.skillLevels[skill.system.level].label)})`
        ])
      ),
      dots: { assets: upTo(CYPHER.limits.maxAssetSteps) },
      free: { value: free, max: maxEffort },
      // Superheroics push (p. 130): only on the Superheroics Pool's stat.
      push: pushStat
        ? {
            stat: pushStat,
            checked: !!defaults.push,
            label: t(pushRollsOver(actor.system.wounds) ? "CYPHER.Task.PushMajor" : "CYPHER.Task.Push")
          }
        : null,
      // What the system detected is in sight; what is the table's call waits under More options.
      rules: rules.filter(rule => rule.found),
      moreRules: rules.filter(rule => !rule.found),
      moreOpen: free > 0 || defaults.ease > 0 || defaults.hinder > 0
    });

    const result = await askForm({
      title: defaults.label || t("CYPHER.Task.Title"),
      classes: ["task-roll"],
      width: 420,
      content,
      ok: "CYPHER.Task.Roll",
      cancel: false,
      render: (dialog, form) => {
        const { element } = dialog;
        element.querySelector(".form-footer").prepend(...form.querySelectorAll(".task-result, .task-note"));
        const update = event => {
          if (event?.target.name === "skill") {
            const assets = form.elements.assets;
            const next = skillAssets(event.target.value);
            assets.value = swapSkillAssets(Number(assets.value) || 0, currentAssets, next);
            currentAssets = next;
          }
          this.#preview(actor, defaults, element, limits);
          this.syncSteppers(form);
        };
        form.addEventListener("input", update);
        form.addEventListener("click", this.onStep);
        form.addEventListener("click", this.#onPip);
        // Typing replaces the current value instead of having to erase it first.
        form.addEventListener("focusin", event => {
          if (event.target.matches("input[type=number]")) event.target.select();
        });
        update();
      }
    });
    return result ? this.#parse(actor, defaults, result) : null;
  }

  /**
   * A rule as a row: its short name with its steps or damage at the end, or what it says when it has
   * neither.
   * @param {import("../rules/attack.mjs").TaskRule} rule
   * @param {Actor} actor
   * @returns {object}
   */
  static #ruleRow(rule, actor) {
    const steps = rule.ease + rule.assets - rule.hinder;
    const text =
      steps || rule.damage
        ? game.i18n.localize(rule.source)
        : game.i18n.format(rule.reason, rule.data ?? {}).replace(/\.$/, "");
    return {
      // Rows that share a key (a target's modifications) are told apart by their id.
      key: rule.id ?? rule.key,
      checked: rule.checked,
      found: rule.checked || !!rule.detected,
      stats: rule.stats?.join(" ") ?? "",
      steps,
      text,
      damage: rule.damage ? game.i18n.format("CYPHER.Task.DamageCount", { damage: rule.damage }) : "",
      // A row that costs XP can't be picked without it.
      disabled: (rule.xp ?? 0) > actor.system.xp
    };
  }

  /**
   * Apply a click on a stepper button to its input, respecting the input's min and max.
   * @param {PointerEvent} event
   */
  static onStep(event) {
    const button = event.target.closest("[data-step]");
    if (!button) return;
    const input = button.parentElement.querySelector("input");
    if (Number(button.dataset.step) > 0) input.stepUp();
    else input.stepDown();
    input.dispatchEvent(new Event("input", { bubbles: true }));
  }

  /**
   * A click on a dot sets its row to that many steps; a click on the last filled dot takes one off.
   * @param {PointerEvent} event
   */
  static #onPip(event) {
    const button = event.target.closest("[data-pip]");
    if (!button) return;
    const input = button.closest(".cypher-pips").querySelector("input");
    const pip = Number(button.dataset.pip);
    input.value = Number(input.value) === pip ? pip - 1 : pip;
    input.dispatchEvent(new Event("input", { bubbles: true }));
  }

  /**
   * Disable the stepper buttons that would go past the limits of their input.
   * @param {HTMLFormElement} form
   */
  static syncSteppers(form) {
    for (const stepper of form.querySelectorAll(".cypher-stepper")) {
      const input = stepper.querySelector("input");
      const value = Number(input.value) || 0;
      stepper.querySelector("[data-step='-1']").disabled = value <= Number(input.min);
      stepper.querySelector("[data-step='1']").disabled = input.max !== "" && value >= Number(input.max);
    }
  }

  /**
   * Turn submitted form data into a task configuration.
   * @param {Actor} actor
   * @param {object} defaults
   * @param {object} data
   * @returns {object}
   */
  static #parse(actor, defaults, data) {
    const number = value => Math.max(Math.trunc(Number(value) || 0), 0);
    return {
      ...defaults,
      stat: data.stat ?? defaults.stat,
      difficulty: pickedDifficulty(data.difficulty ?? defaults.difficulty),
      skill: data.skill || null,
      assets: number(data.assets),
      effort: {
        ease: number(data.effortEase),
        damage: number(data.effortDamage),
        ability: number(data.effortAbility),
        free: number(data.effortFree)
      },
      ease: number(data.ease),
      hinder: number(data.hinder),
      push: !!data.push,
      damage: data.damage === undefined ? defaults.damage : number(data.damage),
      // The Spend from Pool box (absent from a form without a cost card).
      spend: data.spend === undefined ? defaults.spend !== false : !!data.spend,
      // Checkboxes are named `rule.<key>`; the form data may arrive expanded or flat.
      rules: (defaults.rules ?? []).map(rule => ({
        ...rule,
        checked: Boolean(data.rule?.[rule.id ?? rule.key] ?? data[`rule.${rule.id ?? rule.key}`])
      }))
    };
  }

  /**
   * Show what the current values do: at the end of each row, on the Pool and at the foot of the window.
   * @param {Actor} actor
   * @param {object} defaults
   * @param {HTMLElement} element  The window.
   * @param {Record<string, object>} limitsByStat
   */
  static #preview(actor, defaults, element, limitsByStat) {
    const form = element.querySelector("form");
    const data = new foundry.applications.ux.FormDataExtended(form).object;
    const config = this.#parse(actor, defaults, data);
    const limits = limitsByStat[config.stat];
    const skill = actor.items.get(config.skill)?.system.steps ?? 0;
    const applied = applyRules(config.rules, config.stat);
    const task = resolveTask(
      {
        ...config,
        difficulty: applied.difficulty ?? config.difficulty,
        skill,
        assets: config.assets + applied.assets,
        ease: config.ease + applied.ease,
        hinder: config.hinder + applied.hinder
      },
      limits
    );
    element.dataset.stat = config.stat;
    // The push box shows only on its Pool; on another stat it counts for nothing.
    const pushRow = form.querySelector("[data-push]");
    if (pushRow) pushRow.hidden = pushRow.dataset.push !== config.stat;
    config.effort.push = config.push && pushRow && !pushRow.hidden ? CONFIG.CYPHER.superhero.pushLevels : 0;
    // Rows tied to another stat drop out of the list (and the sum) when the stat changes.
    for (const row of form.querySelectorAll("[data-stats]")) {
      const stats = row.dataset.stats.split(" ").filter(Boolean);
      row.hidden = stats.length > 0 && !stats.includes(config.stat);
    }
    const effort = validateEffort(config.effort, limits.effort, limits);
    const pool = actor.system.pools[config.stat];
    const cost = taskCost({ abilityCost: config.abilityCost, effortLevels: effort.paid, edge: pool.edge });
    const base = taskCost({ abilityCost: config.abilityCost, effortLevels: effort.paid });
    const { warn } = spendPlan({ cost, base, value: pool.value, spend: config.spend });

    this.#paintPips(form);
    this.#paintEffort(form, config, limits, effort.free);
    this.#paintSteps(form, config, skill);
    const total = form.querySelector(".task-damage b");
    if (total) {
      total.textContent =
        config.damage + config.effort.damage * effortDamagePerLevel(applied.area) + applied.damage;
    }
    this.#paintPool(form.querySelector("[data-pool]"), { stat: config.stat, pool, cost, warn, config });
    let note = "";
    if (!effort.valid) note = `CYPHER.Warning.${effort.reason}`;
    else if (warn) note = `CYPHER.Warning.${warn}`;
    else if (cost > 0 && !config.spend) note = "CYPHER.Task.NotSpent";
    this.#paintResult(element, { task, defaults, note, invalid: !effort.valid || !!warn });
  }

  /**
   * Fill the marks of each row up to its value.
   * @param {HTMLFormElement} form
   */
  static #paintPips(form) {
    for (const row of form.querySelectorAll(".cypher-pips")) {
      const value = Number(row.querySelector("input").value) || 0;
      for (const dot of row.querySelectorAll("[data-pip]")) {
        const on = Number(dot.dataset.pip) <= value;
        dot.classList.toggle("on", on);
        dot.setAttribute("aria-pressed", String(on));
      }
    }
  }

  /**
   * Light the uses of Effort that have some and count the levels beside the title. The uses share as many
   * as the Effort score and the free levels allow, up to the stat's ceiling (6, more for the Superheroics
   * Pool), so a use can't be raised past the ones the others have taken.
   * @param {HTMLFormElement} form
   * @param {object} config  The parsed task configuration.
   * @param {{effort: number, maxEffort: number}} limits  The stat's Effort score and ceiling.
   * @param {number} freeLevels  Free levels in use, the push's included.
   */
  static #paintEffort(form, config, limits, freeLevels) {
    const { ease, damage, ability, free, push } = config.effort;
    const used = ease + damage + ability;
    const max = Math.min(limits.maxEffort, limits.effort + free + push);
    const inputs = form.querySelectorAll("[data-effort]");
    for (const input of inputs) {
      const value = Math.max(Math.trunc(Number(input.value) || 0), 0);
      // Too many levels (another Pool, a typed number) stay as they are: the note says so.
      input.max = Math.max(max - (used - value), value);
      input.closest(".task-use").classList.toggle("lit", value > 0);
    }
    const count = game.i18n.format(`CYPHER.Task.${inputs.length > 1 ? "EffortUsed" : "EffortUpTo"}`, {
      used,
      max
    });
    const gift = freeLevels ? ` · ${game.i18n.format("CYPHER.Task.EffortFree", { free: freeLevels })}` : "";
    form.querySelector("[data-effort-used]").textContent = count + gift;
  }

  /**
   * The steps of each row at its end: − when it eases, + when it hinders. More options shows the sum of
   * what is inside it.
   * @param {HTMLFormElement} form
   * @param {object} config
   * @param {number} skill  The skill's steps.
   */
  static #paintSteps(form, config, skill) {
    const paint = (mark, steps) => {
      mark.textContent = steps ? `${steps > 0 ? "−" : "+"}${Math.abs(steps)}` : "";
      mark.classList.toggle("eased", steps > 0);
      mark.classList.toggle("hindered", steps < 0);
    };
    const rows = {
      skill,
      assets: config.assets,
      ease: config.ease,
      hinder: -config.hinder
    };
    for (const [name, steps] of Object.entries(rows))
      paint(form.querySelector(`[data-step-of="${name}"]`), steps);
    let more = config.ease - config.hinder;
    for (const mark of form.querySelectorAll("[data-steps]")) {
      const row = mark.closest(".task-rule");
      const steps = !row.hidden && row.querySelector("input").checked ? Number(mark.dataset.steps) : 0;
      paint(mark, steps);
      if (row.closest(".task-more")) more += steps;
    }
    paint(form.querySelector('[data-step-of="more"]'), more);
  }

  /**
   * The Pool's points, and what the cost leaves of them.
   * @param {HTMLElement} tile
   * @param {object} state
   */
  static #paintPool(tile, { stat, pool, cost, warn, config }) {
    tile.classList.remove(...Object.keys(CONFIG.CYPHER.stats));
    tile.classList.add(stat);
    tile.classList.toggle("invalid", !!warn);
    const spent = cost > 0 && config.spend && !warn;
    tile.querySelector(".points").innerHTML = spent
      ? `<span>${pool.value}</span><i class="fa-solid fa-arrow-right" inert></i>${pool.value - cost}`
      : pool.value;
  }

  /**
   * The foot of the window: the number to roll on the die (or what an initiative roll adds), or only the
   * net steps while the difficulty isn't known.
   * @param {HTMLElement} element
   * @param {object} state
   */
  static #paintResult(element, { task, defaults, note, invalid }) {
    const t = (key, data) => (data ? game.i18n.format(key, data) : game.i18n.localize(key));
    const known =
      defaults.initiative || (task.target !== null && defaults.dialogLock?.difficulty !== "hidden");
    const die = element.querySelector(".task-die");
    const goal = element.querySelector(".task-goal");
    const [name, from] = goal.children;
    die.hidden = !known;
    goal.classList.toggle("eased", !known && task.steps > 0);
    goal.classList.toggle("hindered", !known && task.steps < 0);
    from.textContent = "";
    if (!known) {
      const key = task.steps > 0 ? "EasedNet" : "HinderedNet";
      name.textContent = task.steps ? t(`CYPHER.Task.${key}`, { steps: Math.abs(task.steps) }) : "";
    } else if (defaults.initiative) {
      const bonus = initiativeFormula(task.steps).replace("1d20", "").replace(/\s/g, "");
      name.textContent = t("CYPHER.Task.Initiative");
      die.querySelector("b").textContent = bonus.replace("-", "−") || "+0";
    } else {
      name.textContent = t("CYPHER.Task.TargetNumber");
      die.querySelector("b").textContent = task.routine || task.impossible ? task.target : `${task.target}+`;
      if (task.base !== task.difficulty) {
        from.innerHTML = `${t("CYPHER.Task.Difficulty")} ${task.base}<i class="fa-solid fa-arrow-right" inert></i>${task.difficulty}`;
      }
      if (!note && task.impossible) [note, invalid] = ["CYPHER.Task.Impossible", true];
      if (!note && task.routine) note = "CYPHER.Task.Routine";
    }
    die.classList.toggle("invalid", known && !defaults.initiative && task.impossible);
    const line = element.querySelector(".task-note");
    line.textContent = note ? t(note) : "";
    line.classList.toggle("invalid", invalid);
  }
}
