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
 * Draw every flowchart's lines in its SVG overlay, from the boxes' places on screen. Each line is an
 * arrow from the ability that opens it to the one it opens (down a tier, or sideways within a tier,
 * where it points both ways); an arrow between two held abilities is marked `held`.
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
    const arrow = `cy-flowchart-arrow-${chart.dataset.focusId ?? "x"}-${foundry.utils.randomID(6)}`;
    svg.replaceChildren(arrowMarker(arrow));
    const boxes = new Map([...chart.querySelectorAll("[data-uuid]")].map(box => [box.dataset.uuid, box]));
    const linksOf = box => new Set((box.dataset.links ?? "").split(" ").filter(Boolean));
    const drawn = new Set();
    for (const [uuid, box] of boxes) {
      for (const from of linksOf(box)) {
        const source = boxes.get(from);
        const pair = [uuid, from].sort().join(" ");
        if (!source || drawn.has(pair)) continue;
        drawn.add(pair);
        const both = linksOf(source).has(uuid);
        const line = document.createElementNS(SVG_NS, "line");
        const [x1, y1, x2, y2] = linePoints(
          source.getBoundingClientRect(),
          box.getBoundingClientRect(),
          origin
        );
        Object.entries({ x1, y1, x2, y2 }).forEach(([key, value]) => line.setAttribute(key, String(value)));
        line.setAttribute("marker-end", `url(#${arrow})`);
        if (both) line.setAttribute("marker-start", `url(#${arrow})`);
        line.dataset.from = both ? `${from} ${uuid}` : from;
        line.dataset.to = both ? `${from} ${uuid}` : uuid;
        if (box.dataset.state === "held" && source.dataset.state === "held") line.classList.add("held");
        svg.append(line);
      }
    }
  }
}

/**
 * An arrowhead coloured like the line it ends (context-stroke).
 * @param {string} id
 * @returns {SVGDefsElement}
 */
function arrowMarker(id) {
  const defs = document.createElementNS(SVG_NS, "defs");
  const marker = document.createElementNS(SVG_NS, "marker");
  const attrs = {
    id,
    viewBox: "0 0 10 10",
    refX: "10",
    refY: "5",
    markerWidth: "4.5",
    markerHeight: "4.5",
    orient: "auto-start-reverse"
  };
  Object.entries(attrs).forEach(([key, value]) => marker.setAttribute(key, value));
  const head = document.createElementNS(SVG_NS, "path");
  // A slim head with a notched back.
  head.setAttribute("d", "M0,1 L10,5 L0,9 L2.5,5 z");
  head.setAttribute("fill", "context-stroke");
  marker.append(head);
  defs.append(marker);
  return defs;
}

/**
 * End points of an arrow from one box to another, relative to the chart: from the edge facing the
 * target to the target's facing edge (its top when it is lower down).
 * @param {DOMRect} from
 * @param {DOMRect} to
 * @param {DOMRect} origin
 * @returns {number[]}  x1, y1, x2, y2.
 */
function linePoints(from, to, origin) {
  const midX = rect => rect.left + rect.width / 2 - origin.left;
  const midY = rect => rect.top + rect.height / 2 - origin.top;
  if (Math.abs(midY(from) - midY(to)) < 2) {
    const rightward = midX(from) < midX(to);
    return [
      (rightward ? from.right : from.left) - origin.left,
      midY(from),
      (rightward ? to.left : to.right) - origin.left,
      midY(to)
    ];
  }
  const down = midY(from) < midY(to);
  return [
    midX(from),
    (down ? from.bottom : from.top) - origin.top,
    midX(to),
    (down ? to.top : to.bottom) - origin.top
  ];
}

/**
 * While the pointer (or focus) is on a box, light the arrows into it (what opens it) and out of it.
 * @param {HTMLElement} chart
 */
function bindTracing(chart) {
  if (chart.dataset.tracing) return;
  chart.dataset.tracing = "on";
  const trace = uuid => {
    chart.classList.toggle("tracing", !!uuid);
    for (const line of chart.querySelectorAll("svg line")) {
      line.classList.toggle("incoming", !!uuid && line.dataset.to.split(" ").includes(uuid));
      line.classList.toggle("outgoing", !!uuid && line.dataset.from.split(" ").includes(uuid));
    }
  };
  const boxOf = event => event.target.closest?.("[data-uuid]")?.dataset.uuid ?? null;
  chart.addEventListener("pointerover", event => trace(boxOf(event)));
  chart.addEventListener("pointerleave", () => trace(null));
  chart.addEventListener("focusin", event => trace(boxOf(event)));
  chart.addEventListener("focusout", () => trace(null));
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
  charts.forEach(bindTracing);
  const observer = new ResizeObserver(() => drawFlowchartLines(root));
  for (const chart of charts) observer.observe(chart);
  return observer;
}
