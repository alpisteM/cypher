import { allocationLeft, recoveryRoom, soleAllocation } from "../rules/recovery.mjs";
import TaskDialog from "./task-dialog.mjs";

const { DialogV2 } = foundry.applications.api;
const { loadTemplates, renderTemplate } = foundry.applications.handlebars;

/**
 * Dialog to split recovery points among the Pools, as the player likes (p. 302).
 */
export default class RecoveryDialog {
  /** @type {string} */
  static TEMPLATE = "systems/cypher/templates/dialog/recovery.hbs";

  /**
   * Ask how to place a recovery's points.
   * @param {Actor} actor
   * @param {string} title     The window title.
   * @param {number} pending   Points waiting to be placed.
   * @returns {Promise<Record<string, number>|null|undefined>}  The allocation; null when there is no
   *   choice to make; undefined if the player closed the window.
   */
  static async prompt(actor, title, pending) {
    const { pools } = actor.system;
    if (!recoveryRoom(pools) || soleAllocation(pools, pending)) return null;
    await loadTemplates([TaskDialog.STEPPER_TEMPLATE]);
    const content = await renderTemplate(this.TEMPLATE, {
      pools: Object.entries(CONFIG.CYPHER.stats).map(([key, label]) => ({
        key,
        room: Math.max(pools[key].max - pools[key].value, 0),
        label: `${game.i18n.localize(label)} ${pools[key].value}/${pools[key].max}`
      }))
    });
    const result = await DialogV2.input({
      window: { title, icon: "fa-solid fa-heart-pulse" },
      classes: ["cypher", "themed", "theme-dark"],
      content,
      ok: { label: "CYPHER.RecoveryCard.Apply", icon: "fa-solid fa-check" },
      render: (_event, dialog) => {
        const form = dialog.element.querySelector("form");
        const update = () => this.#update(dialog, form, pools, pending);
        form.addEventListener("input", update);
        form.addEventListener("click", TaskDialog.onStep);
        update();
      }
    });
    return result ?? undefined;
  }

  /**
   * Show the points left and allow Apply only when they are all placed.
   * @param {DialogV2} dialog
   * @param {HTMLFormElement} form
   * @param {object} pools
   * @param {number} pending
   */
  static #update(dialog, form, pools, pending) {
    const allocation = Object.fromEntries(
      Object.keys(pools).map(stat => [stat, Math.max(Math.trunc(Number(form.elements[stat].value) || 0), 0)])
    );
    const left = allocationLeft(pools, pending, allocation);
    form.querySelector("[data-left]").textContent = game.i18n.format("CYPHER.RecoveryCard.Left", {
      points: left
    });
    form.querySelector("[data-left]").classList.toggle("invalid", left < 0);
    TaskDialog.syncSteppers(form);
    if (left <= 0) {
      for (const button of form.querySelectorAll("[data-step='1']")) button.disabled = true;
    }
    dialog.element.querySelector("[data-action='ok']").disabled = left !== 0;
  }
}
