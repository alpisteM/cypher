import { flowchartLayout } from "../rules/focus-flowchart.mjs";

/** The flowchart partial: a grid of tier rows with the lines drawn over it after render. */
export const FLOWCHART_TEMPLATE = "systems/cypher/templates/item/flowchart.hbs";

const SVG_NS = "http://www.w3.org/2000/svg";

/**
 * Context for the flowchart partial of a focus.
 * @param {Item} focus
 * @param {object} [options]
 * @param {Map<string, string>} [options.states]  Box state by entry UUID (see flowchartStates);
 *   without it every box is plain.
 * @param {boolean} [options.pickable]  Boxes are radio inputs named "pick" (the pick dialog).
 * @returns {Promise<object>}
 */
export async function flowchartContext(focus, { states = null, pickable = false } = {}) {
  const entries = focus.system.abilities;
  const docs = new Map(
    await Promise.all(entries.map(async entry => [entry.uuid, await fromUuid(entry.uuid).catch(() => null)]))
  );
  const nameOf = uuid => docs.get(uuid)?.name ?? fromUuidSync(uuid, { strict: false })?.name ?? uuid;
  const layout = flowchartLayout(entries);
  const boxes = entries.map((entry, index) => {
    const doc = docs.get(entry.uuid);
    const state = states?.get(entry.uuid) ?? "plain";
    return {
      uuid: entry.uuid,
      name: nameOf(entry.uuid),
      tier: entry.tier,
      // Grid line: the first track holds the tier labels.
      column: layout[index].column + 2,
      cost: doc?.abilityCost?.()?.text ?? "",
      tooltip: doc?.system.description ?? "",
      links: (entry.links ?? []).join(" "),
      requires: entry.requires?.length
        ? game.i18n.format("CYPHER.Flowchart.Requires", { names: entry.requires.map(nameOf).join(", ") })
        : "",
      genreRestricted: !!entry.genreRestricted,
      state,
      stateLabel: state === "plain" ? "" : `CYPHER.Flowchart.State.${state}`,
      value: `${focus.id}|${entry.uuid}`,
      // Unlinked boxes start disabled; "Allow unlinked" enables them.
      disabled: state !== "available"
    };
  });
  const rows = Math.max(...entries.map(entry => entry.tier), 1);
  return {
    focusId: focus.id,
    name: focus.name,
    rows,
    tierRows: Array.from({ length: rows }, (_, index) => index + 1),
    pickable,
    boxes
  };
}

/**
 * Draw every flowchart's lines in its SVG overlay, from the boxes' places on screen. Lines go from the
 * bottom of the lower-tier box to the top of the higher one, or side to side within a tier; a line
 * between two held abilities is marked `held`.
 * @param {HTMLElement} root
 */
export function drawFlowchartLines(root) {
  for (const chart of root.querySelectorAll(".cy-flowchart")) {
    // Made here: dialog content is sanitized and loses inline SVG.
    let svg = chart.querySelector(":scope > svg.flowchart-lines");
    if (!svg) {
      svg = document.createElementNS(SVG_NS, "svg");
      svg.classList.add("flowchart-lines");
      svg.setAttribute("aria-hidden", "true");
      chart.prepend(svg);
    }
    const origin = chart.getBoundingClientRect();
    svg.setAttribute("viewBox", `0 0 ${origin.width} ${origin.height}`);
    svg.replaceChildren();
    const boxes = new Map([...chart.querySelectorAll("[data-uuid]")].map(box => [box.dataset.uuid, box]));
    const drawn = new Set();
    for (const [uuid, box] of boxes) {
      for (const from of (box.dataset.links ?? "").split(" ").filter(Boolean)) {
        const other = boxes.get(from);
        const pair = [uuid, from].sort().join(" ");
        if (!other || drawn.has(pair)) continue;
        drawn.add(pair);
        const line = document.createElementNS(SVG_NS, "line");
        const [x1, y1, x2, y2] = linePoints(
          other.getBoundingClientRect(),
          box.getBoundingClientRect(),
          origin
        );
        Object.entries({ x1, y1, x2, y2 }).forEach(([key, value]) => line.setAttribute(key, String(value)));
        if (box.dataset.state === "held" && other.dataset.state === "held") line.classList.add("held");
        svg.append(line);
      }
    }
  }
}

/**
 * End points of a line between two boxes, relative to the chart.
 * @param {DOMRect} a  The lower-tier box (or either, in one tier).
 * @param {DOMRect} b
 * @param {DOMRect} origin
 * @returns {number[]}  x1, y1, x2, y2.
 */
function linePoints(a, b, origin) {
  const centre = rect => [rect.left + rect.width / 2 - origin.left, rect.top + rect.height / 2 - origin.top];
  const [ax, ay] = centre(a);
  const [bx, by] = centre(b);
  if (Math.abs(ay - by) < 2) {
    const [left, right] = ax < bx ? [a, b] : [b, a];
    return [left.right - origin.left, ay, right.left - origin.left, by];
  }
  const [top, bottom] = ay < by ? [a, b] : [b, a];
  return [
    top.left + top.width / 2 - origin.left,
    top.bottom - origin.top,
    bottom.left + bottom.width / 2 - origin.left,
    bottom.top - origin.top
  ];
}

/**
 * Draw the lines now and again whenever a chart changes size (a resized sheet, wrapping names).
 * @param {HTMLElement} root
 * @returns {ResizeObserver|null}  Disconnect it when the element goes away; null without charts.
 */
export function watchFlowcharts(root) {
  const charts = root.querySelectorAll(".cy-flowchart");
  if (!charts.length) return null;
  drawFlowchartLines(root);
  const observer = new ResizeObserver(() => drawFlowchartLines(root));
  for (const chart of charts) observer.observe(chart);
  return observer;
}
