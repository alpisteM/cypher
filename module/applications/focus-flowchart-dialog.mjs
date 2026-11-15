import { flowchartStates, heldEntries } from "../rules/focus-flowchart.mjs";
import { FLOWCHART_TEMPLATE, flowchartContext, watchFlowcharts } from "./flowchart.mjs";

const { DialogV2 } = foundry.applications.api;
const { loadTemplates, renderTemplate } = foundry.applications.handlebars;

const TEMPLATE = "systems/cypher/templates/dialog/focus-flowchart.hbs";

/**
 * Choose a focus ability on the flowcharts of the foci it may come from (p. 315): one chart per
 * source focus, the linked abilities selectable, the unlinked ones too once "Allow unlinked" is ticked,
 * the ones above the tier limit never (dragging from the compendium stays the way past it).
 * @param {Actor} actor
 * @param {{id: string, maxTier: number}[]} sources  From focusPickSources.
 * @returns {Promise<{uuid: string, focusId: string, unlinked: boolean}|null>}
 */
export async function chooseFocusFlowchart(actor, sources) {
  const owned = actor.itemTypes.ability.map(item => ({
    name: item.name,
    source: item._stats?.compendiumSource ?? null
  }));
  const charts = [];
  for (const { id, maxTier } of sources) {
    const focus = actor.items.get(id);
    if (!focus) continue;
    const entries = focus.system.abilities;
    const names = new Map(
      await Promise.all(
        entries.map(async ({ uuid }) => [uuid, (await fromUuid(uuid).catch(() => null))?.name])
      )
    );
    const held = heldEntries(entries, owned, uuid => names.get(uuid));
    const states = flowchartStates(entries, held, maxTier);
    charts.push(await flowchartContext(focus, { states, pickable: true }));
  }
  if (!charts.length) return null;
  await loadTemplates([FLOWCHART_TEMPLATE]);
  let observer = null;
  const result = await DialogV2.input({
    window: { title: "CYPHER.Dialog.Choose.focus", icon: "fa-solid fa-diagram-project", resizable: true },
    classes: ["cypher", "themed", "theme-dark", "flowchart-dialog"],
    position: { width: 600 },
    content: await renderTemplate(TEMPLATE, { charts }),
    ok: { label: "CYPHER.Flowchart.Confirm", icon: "fa-solid fa-check" },
    render: (_event, dialog) => {
      const form = dialog.element.querySelector("form");
      const confirm = dialog.element.querySelector("[data-action='ok']");
      const update = () => {
        const allow = form.elements.allowUnlinked.checked;
        for (const input of form.querySelectorAll("[data-state='unlinked'] input")) {
          input.disabled = !allow;
          if (!allow) input.checked = false;
        }
        confirm.disabled = !form.querySelector("input[name='pick']:checked");
      };
      form.addEventListener("change", update);
      update();
      observer = watchFlowcharts(form);
    }
  });
  observer?.disconnect();
  if (!result?.pick) return null;
  const [focusId, uuid] = result.pick.split("|");
  const chart = charts.find(c => c.focusId === focusId);
  const box = chart?.boxes.find(b => b.uuid === uuid);
  return { uuid, focusId, unlinked: box?.state === "unlinked" };
}
