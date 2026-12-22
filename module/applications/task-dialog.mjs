import { stepParts } from "../helpers/display.mjs";
import { currentLimits } from "../settings.mjs";
import { canPush, pushRollsOver } from "../rules/superhero.mjs";
import { activeRules, applyRules, ruleEffect } from "../rules/attack.mjs";
import { spendPlan } from "../rules/automation.mjs";
import {
  initiativeFormula,
  pickedDifficulty,
  resolveTask,
  swapSkillAssets,
  targetNumber,
  taskCost,
  validateEffort
} from "../rules/task.mjs";

const { DialogV2 } = foundry.applications.api;
const { loadTemplates, renderTemplate } = foundry.applications.handlebars;

/**
 * Dialog to configure a task before rolling: stat, difficulty, skill, assets, Effort and modifiers.
 * Shows a live preview of the final difficulty and Pool cost.
 */
export default class TaskDialog {
  /** @type {string} */
  static TEMPLATE = "systems/cypher/templates/dialog/task.hbs";

  /** @type {string} */
  static STEPPER_TEMPLATE = "systems/cypher/templates/dialog/stepper.hbs";

  /** @type {string} */
  static CHOICE_TEMPLATE = "systems/cypher/templates/dialog/choice.hbs";

  /** @type {string} */
  static PIPS_TEMPLATE = "systems/cypher/templates/dialog/pips.hbs";

  /**
   * Prompt the user for a task configuration.
   * @param {Actor} actor           The character attempting the task.
   * @param {object} defaults       Initial values (see CypherActor#rollTask).
   * @returns {Promise<object|null>} The chosen configuration, or null if cancelled.
   */
  static async prompt(actor, defaults) {
    const { CYPHER } = CONFIG;
    // Limits per Pool (spec §6.7): the stat can change in the dialog, and Superheroics raises one Pool's.
    const limits = Object.fromEntries(
      Object.keys(CYPHER.stats).map(stat => [stat, currentLimits(actor, stat)])
    );
    const maxEffort = Math.max(...Object.values(limits).map(limit => limit.maxEffort));
    const { maxDifficulty } = limits[defaults.stat] ?? currentLimits(actor, defaults.stat);
    const superhero = actor.system.superhero;
    const pushStat = Object.keys(CYPHER.stats).find(stat => canPush(superhero, stat)) ?? null;
    const skills = Object.fromEntries(
      actor.itemTypes.skill.map(skill => [
        skill.id,
        `${skill.name} (${game.i18n.localize(CYPHER.skillLevels[skill.system.level].label)})`
      ])
    );
    const stats = Object.entries(CYPHER.stats).map(([key, label]) => ({
      key,
      label: game.i18n.localize(label),
      checked: key === defaults.stat
    }));
    // Only a free roll can leave it unannounced: a task with a set difficulty keeps its number.
    const openDifficulty = defaults.difficulty === null;
    const difficulties = Object.entries(CYPHER.difficulties)
      .filter(([level]) => Number(level) <= maxDifficulty)
      .map(([level, label]) => ({
        level,
        text: level,
        label: game.i18n.localize(label),
        checked: !openDifficulty && Number(level) === Number(defaults.difficulty)
      }));
    if (openDifficulty) {
      difficulties.unshift({
        level: "",
        text: "?",
        label: game.i18n.localize("CYPHER.Task.NotAnnounced"),
        checked: true
      });
    }
    const skillAssets = id => actor.items.get(id)?.system.assets ?? 0;
    let currentAssets = skillAssets(defaults.skill);
    await loadTemplates([this.STEPPER_TEMPLATE, this.CHOICE_TEMPLATE, this.PIPS_TEMPLATE]);
    const content = await renderTemplate(this.TEMPLATE, {
      attack: false,
      initiative: false,
      ...defaults,
      // Effort on damage only for an attack that deals some.
      effortDamage: !!defaults.attack && defaults.damage !== null,
      assets: swapSkillAssets(defaults.assets ?? 0, 0, currentAssets),
      stats,
      difficulties,
      openDifficulty,
      timingHint: {
        firstAction: "CYPHER.Combat.Timing.AbilityFirst",
        lastAction: "CYPHER.Combat.Timing.AbilityLast"
      }[defaults.timing],
      // Set by the GM's request: the player reads it, with no row of choices.
      setDifficulty:
        defaults.dialogLock?.difficulty === "locked"
          ? game.i18n.format("CYPHER.Task.DifficultyTarget", {
              difficulty: defaults.difficulty,
              label: game.i18n.localize(CYPHER.difficulties[defaults.difficulty]),
              target: targetNumber(defaults.difficulty, { maxDifficulty })
            })
          : null,
      skills,
      limits: CYPHER.limits,
      dots: {
        assets: Array.from({ length: CYPHER.limits.maxAssetSteps }, (_, index) => index + 1),
        effort: Array.from({ length: maxEffort }, (_, index) => index + 1)
      },
      free: { value: defaults.effort?.free ?? 0, max: maxEffort },
      // Superheroics push (p. 130): only on the Superheroics Pool's stat.
      push: pushStat
        ? {
            stat: pushStat,
            checked: !!defaults.push,
            hint: game.i18n.localize(
              pushRollsOver(actor.system.wounds) ? "CYPHER.Task.PushMajor" : "CYPHER.Task.PushHint"
            )
          }
        : null,
      rules: (defaults.rules ?? []).map(rule => ({
        // Rows that share a key (a target's modifications) are told apart by their id.
        key: rule.id ?? rule.key,
        checked: rule.checked,
        stats: rule.stats?.join(" ") ?? "",
        effect: ruleEffect(rule),
        // A row that costs XP can't be picked without it.
        disabled: (rule.xp ?? 0) > actor.system.xp,
        reason: game.i18n.format(rule.reason, rule.data ?? {})
      }))
    });

    const result = await DialogV2.input({
      window: {
        title: defaults.label || game.i18n.localize("CYPHER.Task.Title"),
        icon: "fa-solid fa-dice-d20"
      },
      classes: ["cypher", "themed", "theme-dark"],
      position: { width: 480 },
      content,
      ok: { label: "CYPHER.Task.Roll", icon: "fa-solid fa-dice-d20" },
      render: (_event, dialog) => {
        const form = dialog.element.querySelector("form");
        const update = event => {
          if (event?.target.name === "skill") {
            const assets = form.elements.assets;
            const next = skillAssets(event.target.value);
            assets.value = swapSkillAssets(Number(assets.value) || 0, currentAssets, next);
            currentAssets = next;
          }
          this.#preview(actor, defaults, form, limits);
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
   * Update the preview line from the current form values.
   * @param {Actor} actor
   * @param {object} defaults
   * @param {HTMLFormElement} form
   */
  static #preview(actor, defaults, form, limitsByStat) {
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
    // The push box shows only on its Pool; on another stat it counts for nothing.
    const pushRow = form.querySelector(".cypher-task-push");
    if (pushRow) pushRow.hidden = pushRow.dataset.stat !== config.stat;
    const push =
      config.push && pushRow?.dataset.stat === config.stat ? CONFIG.CYPHER.superhero.pushLevels : 0;
    config.effort.push = push;
    // Rows tied to another stat drop out of the list (and the sum) when the stat changes.
    for (const row of form.querySelectorAll(".cypher-task-rules [data-stats]")) {
      const stats = row.dataset.stats.split(" ").filter(Boolean);
      row.hidden = stats.length > 0 && !stats.includes(config.stat);
    }
    const rules = form.querySelector(".cypher-task-rules");
    if (rules) rules.hidden = !rules.querySelector("[data-stats]:not([hidden])");
    const effort = validateEffort(config.effort, limits.effort, limits);
    const pool = actor.system.pools[config.stat];
    const cost = taskCost({ abilityCost: config.abilityCost, effortLevels: effort.paid, edge: pool.edge });
    this.#paintPips(form, config, limits, effort.free);
    this.#paintTrack(form, task, defaults);
    const base = taskCost({ abilityCost: config.abilityCost, effortLevels: effort.paid });
    const { warn } = spendPlan({ cost, base, value: pool.value, spend: config.spend });
    this.#paintCards(form, { task, defaults, config, effort, pool, cost, warn });
    form.querySelector(".cypher-task-chips").replaceChildren(...this.#chips(actor, config));
  }

  /**
   * Fill the dots of each row up to its value. Effort shows as many dots as the Effort score and the
   * free levels allow, up to the stat's ceiling (6, more for the Superheroics Pool), and its first free
   * levels (ease, then damage, then the ability's options) look different.
   * @param {HTMLFormElement} form
   * @param {object} config  The parsed task configuration.
   * @param {{effort: number, maxEffort: number}} limits  The stat's Effort score and ceiling.
   * @param {number} freeLevels  Free levels in use, the push's included.
   */
  static #paintPips(form, config, limits, freeLevels) {
    const score = limits.effort;
    let free = freeLevels;
    for (const row of form.querySelectorAll(".cypher-pips")) {
      const input = row.querySelector("input");
      const value = Number(input.value) || 0;
      const effort = input.name.startsWith("effort");
      const shown = effort
        ? Math.min(limits.maxEffort, score + config.effort.free + (config.effort.push ?? 0))
        : Infinity;
      const freeHere = effort ? Math.min(free, value) : 0;
      free -= freeHere;
      for (const dot of row.querySelectorAll("[data-pip]")) {
        const pip = Number(dot.dataset.pip);
        dot.hidden = pip > Math.max(shown, value);
        dot.classList.toggle("on", pip <= value);
        dot.classList.toggle("free", pip <= freeHere);
        dot.setAttribute("aria-pressed", String(pip <= value));
      }
    }
  }

  /**
   * Show on the row of difficulties where the steps take it: the cells passed and the final one. With
   * no announced difficulty only the pick shows, and the name under the label follows it.
   * @param {HTMLFormElement} form
   * @param {ReturnType<typeof resolveTask>} task
   * @param {object} defaults
   */
  static #paintTrack(form, task, defaults) {
    const track = form.querySelector(".cypher-task-track");
    if (!track) return;
    const known = task.base !== null && !defaults.initiative;
    const low = Math.min(task.base, task.difficulty);
    const high = Math.max(task.base, task.difficulty);
    track.classList.toggle("moved", known && task.difficulty !== task.base);
    track.classList.toggle("eased", task.steps > 0);
    track.classList.toggle("hindered", task.steps < 0);
    for (const choice of track.querySelectorAll(".cy-choice")) {
      const value = choice.querySelector("input").value;
      const level = value === "" ? null : Number(value);
      const final = known && level === task.difficulty;
      choice.classList.toggle("final", final);
      choice.classList.toggle("path", known && !final && level > low && level < high);
    }
    const name = level => game.i18n.localize(CONFIG.CYPHER.difficulties[level]);
    const current = form.querySelector("[data-current=difficulty]");
    if (!known) current.textContent = game.i18n.localize("CYPHER.Task.NotAnnounced");
    else if (task.difficulty === task.base) current.textContent = name(task.base);
    else current.textContent = `${name(task.base)} → ${name(task.difficulty)}`;
  }

  /**
   * Fill the summary cards: net steps, target number (initiative formula on an initiative roll; none
   * when the difficulty isn't known) and the Pool cost with what the Pool keeps.
   * @param {HTMLFormElement} form
   * @param {object} state
   */
  static #paintCards(form, { task, defaults, config, effort, pool, cost, warn }) {
    const t = key => game.i18n.localize(key);
    const card = name => form.querySelector(`.cypher-task-card.${name}`);
    const fill = (element, { key, value, note = "" }) => {
      element.querySelector(".key").textContent = key;
      element.querySelector(".value").textContent = value;
      const small = element.querySelector("small");
      if (small) small.textContent = note;
    };

    const steps = card("steps");
    const stepsKey = task.steps > 0 ? "StepsEased" : task.steps < 0 ? "StepsHindered" : "Steps";
    fill(steps, { key: t(`CYPHER.Task.${stepsKey}`), value: Math.abs(task.steps) });
    steps.classList.toggle("eased", task.steps > 0);
    steps.classList.toggle("hindered", task.steps < 0);

    const target = card("target");
    const hidden = defaults.dialogLock?.difficulty === "hidden" || task.target === null;
    target.hidden = hidden && !defaults.initiative;
    if (defaults.initiative) {
      fill(target, { key: t("CYPHER.Task.Initiative"), value: initiativeFormula(task.steps) });
    } else if (!hidden) {
      const label = t(CONFIG.CYPHER.difficulties[task.difficulty]);
      fill(target, {
        key: t("CYPHER.Task.TargetNumber"),
        value: task.target,
        note: `${task.difficulty} · ${label}`
      });
    }
    target.classList.toggle("invalid", !hidden && task.impossible);

    const costCard = card("cost");
    const left = Math.max(pool.value - cost, 0);
    const scale = Math.max(pool.max, pool.value, 1);
    let note = game.i18n.format("CYPHER.Task.PoolLeft", { left });
    if (!effort.valid) note = t(`CYPHER.Warning.${effort.reason}`);
    else if (warn) note = t(`CYPHER.Warning.${warn}`);
    else if (cost > 0 && !config.spend) note = t("CYPHER.Task.NotSpent");
    fill(costCard, {
      key: game.i18n.format("CYPHER.Task.StatCost", { stat: t(CONFIG.CYPHER.stats[config.stat]) }),
      value: cost,
      note
    });
    costCard.querySelector(".left").style.width = `${(left / scale) * 100}%`;
    costCard.querySelector(".spent").style.width = `${(Math.min(cost, pool.value) / scale) * 100}%`;
    costCard.classList.toggle("invalid", !effort.valid || !!warn);
    costCard.dataset.stat = config.stat;
    // Nothing to spend: no Spend from Pool box, unless unticking it is what lets an empty Pool roll.
    const spendBox = costCard.querySelector(".cypher-task-spend");
    if (spendBox) spendBox.style.display = cost > 0 || warn ? "" : "none";
  }

  /**
   * One chip per source of steps: green for what eases the task, red for what hinders it.
   * @param {Actor} actor
   * @param {object} config  The parsed task configuration.
   * @returns {HTMLLIElement[]}
   */
  static #chips(actor, config) {
    const skill = actor.items.get(config.skill);
    const rules = activeRules(config.rules, config.stat);
    const { eased, hindered } = stepParts(
      {
        skillName: skill?.name,
        skillLevel: skill?.system.level,
        assets: config.assets,
        effortEase: config.effort.ease,
        ease: config.ease,
        hinder: config.hinder,
        wounds: rules.find(rule => rule.key === "wounds")?.hinder ?? 0,
        rules: rules.filter(rule => rule.key !== "wounds")
      },
      {
        t: (key, data) => (data ? game.i18n.format(key, data) : game.i18n.localize(key)),
        skillLevels: CONFIG.CYPHER.skillLevels
      }
    );
    const chip = (part, kind, sign) => {
      const item = document.createElement("li");
      item.className = kind;
      item.textContent = `${part.label} ${sign}${part.steps}`;
      return item;
    };
    return [
      ...eased.map(part => chip(part, "eased", "−")),
      ...hindered.map(part => chip(part, "hindered", "+"))
    ];
  }
}
