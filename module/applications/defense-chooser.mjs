const { DialogV2 } = foundry.applications.api;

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
  const choice = await DialogV2.wait({
    window: { title, icon: "fa-solid fa-shield-halved" },
    classes: ["cypher", "themed", "theme-dark"],
    content: `<p>${foundry.utils.escapeHTML(content)}</p>`,
    buttons: choices.map((button, index) => ({
      action: button.key,
      label: button.label,
      icon: button.icon,
      default: index === 0
    })),
    rejectClose: false
  });
  return choices.some(button => button.key === choice) ? choice : null;
}
