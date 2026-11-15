/**
 * Split the old free-text currency into its leading amount and the rest of the text.
 * "120 shins" → { amount: 120, rest: "shins" }; "1,200" → { amount: 1200, rest: "" };
 * "a bag of gems" → { amount: 0, rest: "a bag of gems" }.
 * @param {string} text
 * @returns {{amount: number, rest: string}}
 */
export function splitCurrencyText(text) {
  const trimmed = String(text ?? "").trim();
  const match = trimmed.match(/^(\d{1,3}(?:[.,\s]\d{3})+|\d+)(?!\d)\s*(.*)$/s);
  if (!match) return { amount: 0, rest: trimmed };
  return { amount: Number(match[1].replace(/[.,\s]/g, "")), rest: match[2].trim() };
}

/**
 * Notes with the old currency text kept at the end, so nothing typed is lost.
 * @param {string} notes   The notes HTML.
 * @param {string} rest    Text left over from the old currency.
 * @param {string} label   Localized "Currency" label put before it.
 * @returns {string}
 */
export function notesWithCurrencyText(notes, rest, label) {
  if (!rest) return notes ?? "";
  const escaped = rest.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  return `${notes ?? ""}<p><strong>${label}:</strong> ${escaped}</p>`;
}
