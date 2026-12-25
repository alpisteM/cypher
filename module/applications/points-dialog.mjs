import { askForm } from "./dialogs.mjs";
import TaskDialog from "./task-dialog.mjs";

const { loadTemplates, renderTemplate } = foundry.applications.handlebars;

const TEMPLATE = "systems/cypher/templates/dialog/points.hbs";

/**
 * Split points among the Pools: each shows what it would come to, and the button waits for every point.
 * @param {object} options
 * @param {string} options.title
 * @param {string} options.ok                 What the button says.
 * @param {number} options.points             How many there are to place.
 * @param {Record<string, {value: number, max?: number}>} options.pools  What each Pool has now; with a
 *   `max`, it takes no more than that.
 * @param {number} [options.cost]             XP it costs.
 * @returns {Promise<Record<string, number>|null>}  Points per Pool; null when closed.
 */
export async function splitPoints({ title, ok, points, pools, cost }) {
  const rows = Object.entries(CONFIG.CYPHER.stats).map(([key, label]) => {
    const { value, max } = pools[key];
    return { key, label, max, value, room: max === undefined ? points : Math.clamp(max - value, 0, points) };
  });
  await loadTemplates([TEMPLATE]);
  const result = await askForm({
    title,
    ok,
    cost,
    classes: ["points-dialog"],
    content: await renderTemplate(TEMPLATE, { rows }),
    render: (dialog, form) => {
      const update = () => {
        const put = rows.map(({ key }) => Math.max(Math.trunc(Number(form.elements[key].value) || 0), 0));
        const left = points - put.reduce((sum, amount) => sum + amount, 0);
        const line = form.querySelector(".points-left");
        line.textContent = game.i18n.format("CYPHER.RecoveryCard.Left", { points: left });
        line.classList.toggle("done", left === 0);
        line.classList.toggle("invalid", left < 0);
        rows.forEach(({ key, value }, index) => {
          form.querySelector(`[data-total="${key}"]`).textContent = value + put[index];
        });
        TaskDialog.syncSteppers(form);
        if (left <= 0) for (const more of form.querySelectorAll("[data-step='1']")) more.disabled = true;
        const over = rows.some(({ room }, index) => put[index] > room);
        dialog.element.querySelector("[data-action='ok']").disabled = left !== 0 || over;
      };
      form.addEventListener("input", update);
      form.addEventListener("click", TaskDialog.onStep);
      update();
    }
  });
  return result && Object.fromEntries(rows.map(({ key }) => [key, Number(result[key]) || 0]));
}
