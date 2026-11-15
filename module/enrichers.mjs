import {
  REFERENCE_PATTERN,
  moduleReferences,
  parseReference,
  resolveReference
} from "./rules/references.mjs";

const REFERENCE_ID = "cypherReference";
const TOOLTIP_CLASS = "cypher-reference-tooltip";

/**
 * Register the system's text enrichers: `&Reference[key]{label}` links a rule page from a content
 * module (flags.cypher.references in its manifest) or any page UUID, with the page as its tooltip.
 */
export function registerEnrichers() {
  CONFIG.CYPHER.references ??= {};
  CONFIG.TextEditor.enrichers.push({
    id: REFERENCE_ID,
    pattern: REFERENCE_PATTERN,
    enricher: enrichReference,
    onRender: renderReference
  });
  // Entries a world or macro added at init win over the modules' maps.
  Hooks.once("setup", () => {
    CONFIG.CYPHER.references = { ...moduleReferences(game.modules), ...CONFIG.CYPHER.references };
  });
}

/**
 * The link for one match, or plain text when the page is missing or hidden from this user.
 * @param {RegExpMatchArray} match
 * @returns {Promise<HTMLElement>}
 */
async function enrichReference(match) {
  const { key, label } = parseReference(match[1], match[2]);
  const uuid = resolveReference(key, CONFIG.CYPHER.references);
  const page = uuid ? await fromUuid(uuid).catch(() => null) : null;
  if (page?.documentName === "JournalEntryPage" && page.testUserPermission(game.user, "OBSERVER")) {
    const anchor = page.toAnchor({
      name: label ?? page.name,
      classes: ["cypher-reference"],
      icon: "fa-solid fa-book"
    });
    // The page text is loaded on the first hover (renderReference); core shows it then.
    anchor.dataset.tooltipHtml = `<strong>${foundry.utils.escapeHTML(page.name)}</strong>`;
    anchor.dataset.tooltipClass = TOOLTIP_CLASS;
    delete anchor.dataset.tooltip;
    return anchor;
  }
  const span = document.createElement("span");
  span.classList.add("cypher-reference", "unresolved");
  span.textContent = label ?? key;
  if (game.user.isGM)
    span.dataset.tooltipText = game.i18n.format("CYPHER.Enricher.Reference.Missing", { key });
  return span;
}

/**
 * Load the page text into the link's tooltip on the first hover.
 * @param {HTMLElement} element   The enriched-content wrapper.
 * @param {{signal: AbortSignal}} options
 */
function renderReference(element, { signal }) {
  const anchor = element.querySelector("a.cypher-reference[data-uuid]");
  if (!anchor) return;
  let loading = null;
  anchor.addEventListener(
    "pointerenter",
    () => {
      loading ??= referenceTooltip(anchor.dataset.uuid).then(html => {
        if (!html) return;
        anchor.dataset.tooltipHtml = html;
        // Core may already show the placeholder: show the page instead.
        if (game.tooltip.element === anchor) game.tooltip.activate(anchor);
      });
    },
    { signal, passive: true }
  );
}

/**
 * The tooltip HTML of a page: its title and enriched text.
 * @param {string} uuid
 * @returns {Promise<string|null>}
 */
async function referenceTooltip(uuid) {
  const page = await fromUuid(uuid).catch(() => null);
  if (!page) return null;
  const TextEditor = foundry.applications.ux.TextEditor.implementation;
  const body = await TextEditor.enrichHTML(page.text?.content ?? "", {
    relativeTo: page,
    secrets: page.isOwner
  });
  return `<h3>${foundry.utils.escapeHTML(page.name)}</h3><div class="cypher-reference-body">${body}</div>`;
}
