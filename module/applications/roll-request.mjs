import { createRequest } from "../chat/roll-request-card.mjs";
import { requestDifficulty, rollRequestWho, validateRequest } from "../rules/roll-request.mjs";
import { currentLimits } from "../settings.mjs";

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;

/**
 * The GM's roll request window: asks one or more characters for a task or a hazard roll. Selected
 * tokens fill in who rolls and the targeted token sets the difficulty. Nothing re-renders while the
 * GM fills it in, so the form itself keeps the choices.
 */
export default class RollRequest extends HandlebarsApplicationMixin(ApplicationV2) {
  /** @override */
  static DEFAULT_OPTIONS = {
    id: "cypher-roll-request",
    tag: "form",
    classes: ["cypher", "themed", "theme-dark", "roll-request"],
    position: { width: 520, height: "auto" },
    window: { title: "CYPHER.RollRequest.Title", icon: "fa-solid fa-dice-d20", resizable: true },
    form: { handler: RollRequest.#onSubmit, closeOnSubmit: true },
    actions: { hintPick: RollRequest.#onHintPick, step: RollRequest.#onStep }
  };

  /** @override */
  static PARTS = {
    form: {
      template: "systems/cypher/templates/apps/roll-request.hbs",
      templates: ["systems/cypher/templates/dialog/choice.hbs"]
    }
  };

  /** The NPC or object targeted when the window opened. */
  #target = null;

  /** UUIDs of the characters marked on the Party Sheet for this opening. */
  #marked = [];

  /** Values to start the form with for this opening only (e.g. a vehicle's Might roll). */
  #preset = null;

  /**
   * Open the window (GM only).
   * @param {object} [options]
   * @param {string[]} [options.actorUuids]     Characters to start checked instead of the selected tokens.
   * @param {object} [options.preset]           Starting values: `{label, difficulty, hazard: {stat, wound}}`.
   * @returns {RollRequest|null}
   */
  static open({ actorUuids = [], preset = null } = {}) {
    if (!game.user.isGM) return null;
    const app = foundry.applications.instances.get("cypher-roll-request") ?? new this();
    app.#marked = actorUuids;
    app.#preset = preset;
    app.render({ force: true });
    return app;
  }

  /**
   * Who can be asked: player characters, the characters of the selected tokens and the marked ones.
   * @returns {{uuid: string, name: string, checked: boolean}[]}
   */
  get #who() {
    const controlled = (canvas?.tokens?.controlled ?? [])
      .map(token => token.actor)
      .filter(actor => actor?.type === "character");
    const owned = game.actors.filter(actor => actor.type === "character" && actor.hasPlayerOwner);
    const marked = this.#marked.map(uuid => fromUuidSync(uuid)).filter(Boolean);
    return rollRequestWho({ owned, controlled, marked });
  }

  /** @override */
  async _prepareContext(options) {
    const context = await super._prepareContext(options);
    const { CYPHER } = CONFIG;
    const target = game.user.targets.first()?.actor;
    this.#target = target?.type === "npc" ? { uuid: target.uuid, name: target.name } : null;
    context.who = this.#who;
    context.target = this.#target;
    // A preset is used for one render: a later re-open starts clean.
    const preset = this.#preset;
    this.#preset = null;
    context.preset = preset;
    // Up to 15 with really impossible tasks (p. 137).
    const { maxDifficulty } = currentLimits();
    const difficulty =
      preset?.difficulty ??
      requestDifficulty(this.#target ? target.system.level : undefined, { maxDifficulty });
    const t = key => game.i18n.localize(key);
    context.difficulties = Object.entries(CYPHER.difficulties)
      .filter(([level]) => Number(level) <= maxDifficulty)
      .map(([level, label]) => ({
        level,
        label: t(label),
        checked: Number(level) === difficulty
      }));
    const stats = Object.entries(CYPHER.stats).map(([key, label]) => ({ key, label: t(label) }));
    context.stats = stats.map(stat => ({ ...stat, checked: stat.key === "might" }));
    context.poolStats = context.stats;
    const defense = preset?.hazard?.stat ?? "";
    context.defenses = [{ key: "", label: t("CYPHER.RollRequest.BlockOrDodge"), class: "" }, ...stats].map(
      entry => ({ ...entry, checked: entry.key === defense })
    );
    const wound = preset?.hazard?.wound ?? "";
    context.wounds = [
      { key: "", label: t("CYPHER.RollRequest.NoWound") },
      ...Object.entries(CYPHER.wounds).map(([key, entry]) => ({ key, label: t(entry.label) }))
    ].map(entry => ({ ...entry, checked: entry.key === wound }));
    context.visibilities = [
      { key: "visible", icon: "fa-solid fa-eye", label: t("CYPHER.RollRequest.Visible"), checked: true },
      { key: "hint", icon: "fa-solid fa-comment-dots", label: t("CYPHER.RollRequest.Hint") },
      { key: "hidden", icon: "fa-solid fa-eye-slash", label: t("CYPHER.RollRequest.Hidden") }
    ];
    context.poolDamageLabel = t("CYPHER.RollRequest.PoolDamage");
    context.areaLabel = t("CYPHER.RollRequest.Area");
    context.hints = ["HintEasy", "HintAverage", "HintDifficult", "HintImpossible"].map(key =>
      game.i18n.localize(`CYPHER.RollRequest.${key}`)
    );
    return context;
  }

  /** @override */
  async _onRender(context, options) {
    await super._onRender(context, options);
    if (options.isFirstRender) {
      const sync = () => this.#sync();
      this.element.addEventListener("input", sync);
      this.element.addEventListener("change", sync);
    }
    this.#sync();
  }

  /**
   * Read the request from the form.
   * @returns {object}
   */
  #readRequest() {
    const form = this.element;
    const data = new foundry.applications.ux.FormDataExtended(form).object;
    const amount = Math.max(Math.trunc(Number(data.poolAmount)) || 0, 0);
    const hazard = data.hazard
      ? {
          wound: data.wound || null,
          poolDamage: amount > 0 ? { stat: data.poolStat, amount } : null,
          // Only block and dodge read the area (p. 307): a stat defense has no use for it.
          area: !!data.area && !data.defense,
          stat: data.defense || null
        }
      : null;
    return {
      label: data.label?.trim() ?? "",
      stat: data.stat,
      difficulty: Number(data.difficulty),
      visibility: data.visibility,
      hint: data.visibility === "hint" ? (data.hint?.trim() ?? "") : "",
      target: this.#target,
      actors: [...form.querySelectorAll("input[data-who]:checked")].map(box => box.value),
      hazard
    };
  }

  /**
   * What a failed roll of this hazard costs, or what is still missing.
   * @param {object} hazard
   * @returns {string}
   */
  #summary({ wound, poolDamage }) {
    const { CYPHER } = CONFIG;
    const t = (key, data) => game.i18n.format(key, data);
    const parts = [];
    if (wound) {
      parts.push(t("CYPHER.NPCAttack.Wound", { wound: game.i18n.localize(CYPHER.wounds[wound].label) }));
    }
    if (poolDamage) {
      const stat = game.i18n.localize(CYPHER.stats[poolDamage.stat]);
      parts.push(t("CYPHER.NPCAttack.PoolDamage", { amount: poolDamage.amount, stat }));
    }
    if (!parts.length) return game.i18n.localize("CYPHER.RollRequest.NoConsequence");
    return t("CYPHER.RollRequest.OnFailure", { consequence: parts.join(" + ") });
  }

  /** Show the fields that apply and enable the button only for a valid request. */
  #sync() {
    const form = this.element;
    // Pool damage has a stat only once it has an amount; set this first, so the read sees that stat.
    const amount = Number(form.querySelector("input[name=poolAmount]").value) > 0;
    form.querySelector(".rr-pool .cy-choices").classList.toggle("off", !amount);
    for (const input of form.querySelectorAll("input[name=poolStat]")) input.disabled = !amount;
    const defense = form.querySelector("input[name=defense]:checked")?.value;
    form.querySelector("input[name=area]").disabled = !!defense;
    form.querySelector(".rr-area").classList.toggle("off", !!defense);
    const request = this.#readRequest();
    form.querySelector(".hint-row").hidden = request.visibility !== "hint";
    form.querySelector(".rr-anyone").hidden = request.actors.length > 0;
    // A hazard's defense decides the Pool, so it takes the Stat's place.
    form.querySelector(".pool-row").hidden = !!request.hazard;
    form.querySelector(".defense-row").hidden = !request.hazard;
    form.querySelector(".rr-fold").hidden = !request.hazard;
    if (request.hazard) {
      const summary = form.querySelector(".rr-summary");
      summary.textContent = this.#summary(request.hazard);
      summary.classList.toggle("missing", !validateRequest(request).valid);
    }
    // Tooltips need a hover: the picked difficulty and visibility also show by name.
    for (const element of form.querySelectorAll("[data-current]")) {
      const picked = form.querySelector(`input[name=${element.dataset.current}]:checked`);
      element.textContent = picked?.closest("label").dataset.tooltip ?? "";
    }
    form.querySelector("[data-step='-1']").disabled = !request.hazard?.poolDamage;
    form.querySelector("button[type=submit]").disabled = !validateRequest(request).valid;
  }

  /**
   * A quick pick fills the hint's text, and nothing else.
   * @this {RollRequest}
   * @param {PointerEvent} _event
   * @param {HTMLElement} target
   */
  static #onHintPick(_event, target) {
    this.element.querySelector("input[name=hint]").value = target.dataset.hint;
  }

  /**
   * The Pool damage stepper.
   * @this {RollRequest}
   * @param {PointerEvent} _event
   * @param {HTMLElement} target
   */
  static #onStep(_event, target) {
    const input = target.parentElement.querySelector("input");
    if (Number(target.dataset.step) > 0) input.stepUp();
    else input.stepDown();
    input.dispatchEvent(new Event("input", { bubbles: true }));
  }

  /**
   * @this {RollRequest}
   */
  static async #onSubmit() {
    const request = this.#readRequest();
    if (validateRequest(request).valid) await createRequest(request);
  }
}
