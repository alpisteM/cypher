/**
 * Make the controls of a rendered window work with the keyboard. Those that act like buttons
 * (role="button") click on Enter and Space, so their `data-action` handler runs. Foundry only counts fields
 * and a form's buttons as focused; the rest are marked, or Space would also pause the game, Tab pick a token
 * and the arrows move it.
 * @param {HTMLElement} root
 */
function bindKeyboardClicks(root) {
  for (const element of root.querySelectorAll("button, summary, a, [tabindex]")) {
    if (!element.form) element.dataset.keyboardFocus = "true";
  }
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

/** Data that changes with what an element shows, so it doesn't tell which element it is. */
const SHOWN = new Set(["value", "tooltip", "tooltipHtml", "keyboardClick", "keyboardFocus"]);

/**
 * Which control an element is, in words that hold after its part is rendered again: its tag and every
 * `data-*` from it up to the part (action, path, item id...).
 * @param {HTMLElement} element
 * @param {HTMLElement} part  An ancestor of the element.
 * @returns {string}
 */
export function controlAddress(element, part) {
  const steps = [element.tagName];
  for (let node = element; node && node !== part; node = node.parentElement) {
    const data = Object.entries(node.dataset).filter(([key]) => !SHOWN.has(key));
    if (data.length) steps.push(data);
  }
  return JSON.stringify(steps);
}

/**
 * The control of a newly rendered part with that address.
 * @param {HTMLElement} part
 * @param {string} address
 * @returns {HTMLElement|undefined}
 */
export function findControl(part, address) {
  return Array.from(part.querySelectorAll("button, summary, a, [tabindex]")).find(
    element => controlAddress(element, part) === address
  );
}

/**
 * A window made of template parts that can be used with the keyboard alone. Foundry gives the focus back to a
 * field when its part is rendered again, found by its name; this does the same for every other control. Only
 * for the keyboard: a click needs no focus back.
 * @param {typeof HandlebarsApplication} Application
 */
export default function KeyboardMixin(Application) {
  return class extends Application {
    /** @inheritDoc */
    async _onRender(context, options) {
      await super._onRender(context, options);
      bindKeyboardClicks(this.element);
    }

    /** @inheritDoc */
    _preSyncPartState(partId, newElement, priorElement, state) {
      super._preSyncPartState(partId, newElement, priorElement, state);
      const focused = priorElement.querySelector(":focus-visible");
      if (focused && !state.focus) state.control = controlAddress(focused, priorElement);
    }

    /** @inheritDoc */
    _syncPartState(partId, newElement, priorElement, state) {
      super._syncPartState(partId, newElement, priorElement, state);
      if (state.control) findControl(newElement, state.control)?.focus({ focusVisible: true });
    }
  };
}
