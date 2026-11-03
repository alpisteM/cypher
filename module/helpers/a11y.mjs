/**
 * Make the elements of a rendered window that act like buttons (role="button") react to Enter and
 * Space by clicking, so their `data-action` handler runs for keyboard users too.
 * @param {HTMLElement} root
 */
export function bindKeyboardClicks(root) {
  for (const element of root.querySelectorAll('[role="button"]:not(button)')) {
    if (element.dataset.keyboardClick) continue;
    element.dataset.keyboardClick = "true";
    element.addEventListener("keydown", event => {
      if (event.key !== "Enter" && event.key !== " ") return;
      event.preventDefault();
      element.click();
    });
  }
}
