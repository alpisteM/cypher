const { DialogV2 } = foundry.applications.api;

/**
 * Show a dialog's text box as optional. DialogV2 cleans a placeholder out of its content, so it goes in
 * after rendering.
 * @param {Event} _event
 * @param {DialogV2} dialog
 */
export function markTextOptional(_event, dialog) {
  dialog.element.querySelector("textarea").placeholder = game.i18n.localize("CYPHER.Sheet.Optional");
}

/**
 * Ask what a character's player intrusion changes and propose it to the GM, who spends the 1 XP by
 * accepting it.
 * @param {Actor} actor
 * @returns {Promise<void>}
 */
export async function proposePlayerIntrusion(actor) {
  const result = await DialogV2.input({
    window: { title: "CYPHER.Sheet.PlayerIntrusion", icon: "fa-solid fa-hand-sparkles" },
    classes: ["cypher", "themed", "theme-dark"],
    content: `<p>${game.i18n.localize("CYPHER.Sheet.PlayerIntrusionHint")}</p>
      <textarea name="description" rows="3"></textarea>`,
    render: markTextOptional,
    ok: { label: "CYPHER.Sheet.AskGM", icon: "fa-solid fa-hand-sparkles" }
  });
  if (result) await actor.playerIntrusion(result.description);
}
