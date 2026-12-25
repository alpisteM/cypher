import { askChoice } from "./dialogs.mjs";

/**
 * Ask which defense to roll, with one button per choice (Prompt for defense, Automated). Closing it
 * chooses nothing: the card's buttons stay.
 * @param {{key: string, label: string, icon: string}[]} choices  The card's defense buttons.
 * @param {string} title     The attack, as the card names it.
 * @param {string} content   One line: who is attacked.
 * @returns {Promise<string|null>}  The chosen defense's key, or null.
 */
export async function chooseDefense(choices, title, content) {
  if (!choices.length) return null;
  return askChoice(
    { title, harm: true, content: `<p>${foundry.utils.escapeHTML(content)}</p>` },
    choices.map(({ key, label, icon }) => ({ action: key, label, icon }))
  );
}
