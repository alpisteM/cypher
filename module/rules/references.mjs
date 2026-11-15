/**
 * The `&Reference[key]{label}` text enricher: pure parsing and lookup. Content modules map reference
 * slugs to journal pages in their manifests (flags.cypher.references); the system holds no rule text.
 */

/** `&Reference[key]` or `&Reference[key]{label}`, any case. */
export const REFERENCE_PATTERN = /&Reference\[([^\]]+)\](?:\{([^}]+)\})?/gi;

/**
 * The slug a key or a page name stands for: lowercase, runs of other characters become one dash.
 * @param {string} text
 * @returns {string}
 */
export function referenceSlug(text) {
  return String(text ?? "")
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/['’]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

/**
 * Whether a key is itself a journal page UUID (world or compendium).
 * @param {string} key
 * @returns {boolean}
 */
export function isPageUuid(key) {
  return /(^|\.)JournalEntry\.[^.\s]+\.JournalEntryPage\.[^.\s]+$/.test(String(key ?? "").trim());
}

/**
 * The parts of one enricher match.
 * @param {string} key      The bracketed text.
 * @param {string} [label]  The braced text.
 * @returns {{key: string, label: string|null}}
 */
export function parseReference(key, label) {
  const text = label?.trim();
  return { key: String(key ?? "").trim(), label: text || null };
}

/**
 * The reference maps active content modules declare, merged; the first module wins a duplicate slug.
 * @param {Iterable<{active: boolean, flags?: object}>} modules   game.modules.
 * @returns {Record<string, string>}  Slug → page UUID.
 */
export function moduleReferences(modules) {
  const map = {};
  for (const module of modules) {
    const references = module.active && module.flags?.cypher?.references;
    if (!references || typeof references !== "object") continue;
    for (const [key, uuid] of Object.entries(references)) {
      const slug = referenceSlug(key);
      if (slug && typeof uuid === "string" && uuid && !(slug in map)) map[slug] = uuid;
    }
  }
  return map;
}

/**
 * The page UUID a key points at: itself when it is a page UUID, else its slug in the registry.
 * @param {string} key
 * @param {Record<string, string>} registry   CONFIG.CYPHER.references.
 * @returns {string|null}
 */
export function resolveReference(key, registry = {}) {
  const text = String(key ?? "").trim();
  if (isPageUuid(text)) return text;
  const slug = referenceSlug(text);
  if (!slug) return null;
  if (registry[slug]) return registry[slug];
  // A world or macro may add an entry under a key that is not yet a slug.
  for (const [entry, uuid] of Object.entries(registry)) if (referenceSlug(entry) === slug) return uuid;
  return null;
}
