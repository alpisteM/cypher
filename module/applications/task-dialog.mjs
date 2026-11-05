import { stepSources } from "../helpers/display.mjs";
import { activeRules, applyRules, ruleEffect } from "../rules/attack.mjs";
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

  /**
   * Prompt the user for a task configuration.
   * @param {Actor} actor           The character attempting the task.
   * @param {object} defaults       Initial values (see CypherActor#rollTask).
   * @returns {Promise<object|null>} The chosen configuration, or null if cancelled.
   */
  static async prompt(actor, defaults) {
    const { CYPHER } = CONFIG;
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
    const difficulties = Object.entries(CYPHER.difficulties).map(([level, label]) => ({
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
    await loadTemplates([this.STEPPER_TEMPLATE, this.CHOICE_TEMPLATE]);
    const content = await renderTemplate(this.TEMPLATE, {
      attack: false,
      initiative: false,
      ...defaults,
      assets: swapSkillAssets(defaults.assets ?? 0, 0, currentAssets),
      stats,
      difficulties,
      openDifficulty,
      // Set by the GM's request: the player reads it, with no row of choices.
      setDifficulty:
        defaults.dialogLock?.difficulty === "locked"
          ? game.i18n.format("CYPHER.Task.DifficultyTarget", {
              difficulty: defaults.difficulty,
              label: game.i18n.localize(CYPHER.difficulties[defaults.difficulty]),
              target: targetNumber(defaults.difficulty)
            })
          : null,
      skills,
      limits: CYPHER.limits,
      rules: (defaults.rules ?? []).map(rule => ({
        key: rule.key,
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
          this.#preview(actor, defaults, form);
          this.syncSteppers(form);
        };
        form.addEventListener("input", update);
        form.addEventListener("click", this.onStep);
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
        free: number(data.effortFree)
      },
      ease: number(data.ease),
      hinder: number(data.hinder),
      // Checkboxes are named `rule.<key>`; the form data may arrive expanded or flat.
      rules: (defaults.rules ?? []).map(rule => ({
        ...rule,
        checked: Boolean(data.rule?.[rule.key] ?? data[`rule.${rule.key}`])
      }))
    };
  }

  /**
   * Update the preview line from the current form values.
   * @param {Actor} actor
   * @param {object} defaults
   * @param {HTMLFormElement} form
   */
  static #preview(actor, defaults, form) {
    const data = new foundry.applications.ux.FormDataExtended(form).object;
    const config = this.#parse(actor, defaults, data);
    const skill = actor.items.get(config.skill)?.system.steps ?? 0;
    const applied = applyRules(config.rules, config.stat);
    const task = resolveTask({
      ...config,
      skill,
      assets: config.assets + applied.assets,
      ease: config.ease + applied.ease,
      hinder: config.hinder + applied.hinder
    });
    // Rows tied to another stat drop out of the list (and the sum) when the stat changes.
    for (const row of form.querySelectorAll(".cypher-task-rules [data-stats]")) {
      const stats = row.dataset.stats.split(" ").filter(Boolean);
      row.hidden = stats.length > 0 && !stats.includes(config.stat);
    }
    const rules = form.querySelector(".cypher-task-rules");
    if (rules) rules.hidden = !rules.querySelector("[data-stats]:not([hidden])");
    // Tooltips need a hover: the picked difficulty also shows by name.
    for (const element of form.querySelectorAll("[data-current]")) {
      const picked = form.querySelector(`input[name=${element.dataset.current}]:checked`);
      element.textContent = picked?.closest("label").dataset.tooltip ?? "";
    }
    const effort = validateEffort(config.effort, actor.system.effort);
    const pool = actor.system.pools[config.stat];
    const cost = taskCost({ abilityCost: config.abilityCost, effortLevels: effort.paid, edge: pool.edge });
    const element = form.querySelector(".cypher-task-preview");
    const parts = [
      this.#previewTask(task, defaults),
      game.i18n.format("CYPHER.Task.CostOf", { cost, pool: pool.value })
    ];
    if (!effort.valid) parts.push(game.i18n.localize(`CYPHER.Warning.${effort.reason}`));
    else if (cost > pool.value) parts.push(game.i18n.localize("CYPHER.Warning.notEnoughPoints"));
    element.textContent = parts.join(" · ");
    element.classList.toggle("invalid", !effort.valid || cost > pool.value);
    form.querySelector(".cypher-task-sources").replaceChildren(...this.#sources(actor, config));
  }

  /**
   * One list item per row of where the steps come from.
   * @param {Actor} actor
   * @param {object} config  The parsed task configuration.
   * @returns {HTMLLIElement[]}
   */
  static #sources(actor, config) {
    const skill = actor.items.get(config.skill);
    const rows = stepSources(
      {
        skillName: skill?.name,
        skillLevel: skill?.system.level,
        assets: config.assets,
        effortEase: config.effort.ease,
        ease: config.ease,
        hinder: config.hinder,
        wounds: activeRules(config.rules, config.stat).find(rule => rule.key === "wounds")?.hinder ?? 0,
        rules: activeRules(config.rules, config.stat).filter(rule => rule.key !== "wounds")
      },
      {
        t: (key, data) => (data ? game.i18n.format(key, data) : game.i18n.localize(key)),
        skillLevels: CONFIG.CYPHER.skillLevels
      }
    );
    return rows.map(({ label, value }) => {
      const item = document.createElement("li");
      item.textContent = `${label}: ${value}`;
      return item;
    });
  }

  /**
   * The preview's first part. A hidden or unannounced difficulty shows only the steps eased: no final
   * difficulty, routine or impossible warning.
   * @param {ReturnType<typeof resolveTask>} task
   * @param {object} defaults
   * @returns {string}
   */
  static #previewTask(task, defaults) {
    if (defaults.initiative) {
      return game.i18n.format("CYPHER.Task.InitiativeFormula", { formula: initiativeFormula(task.steps) });
    }
    if (defaults.dialogLock?.difficulty === "hidden" || task.target === null) {
      return game.i18n.format("CYPHER.RollRequest.Steps", { steps: task.steps });
    }
    return game.i18n.format("CYPHER.Task.DifficultyTarget", {
      difficulty: task.difficulty,
      label: game.i18n.localize(CONFIG.CYPHER.difficulties[task.difficulty]),
      target: task.target
    });
  }
}
