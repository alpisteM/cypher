/**
 * Open a row's context menu from a button on it, for the keyboard and touch screens.
 * @param {PointerEvent} event
 * @param {HTMLElement} target  The button.
 * @param {string} selector     The rows.
 */
export function openRowMenu(event, target, selector) {
  event.stopPropagation();
  const { right, bottom } = target.getBoundingClientRect();
  target
    .closest(selector)
    ?.dispatchEvent(
      new PointerEvent("contextmenu", { bubbles: true, cancelable: true, clientX: right, clientY: bottom })
    );
}

/**
 * Give the rows of a window Foundry's context menu. Opened from the keyboard, it takes the focus: the arrows
 * move along it, Enter picks, Escape gives the focus back to the button that opened it. Foundry's own only
 * answers to the pointer.
 * @param {HTMLElement} element  The window's element: it outlives every render, so once is enough.
 * @param {string} selector      The rows.
 * @param {ContextMenuEntry[]} entries
 */
export function createRowMenu(element, selector, entries) {
  const { ContextMenu } = foundry.applications.ux;

  class RowMenu extends ContextMenu.implementation {
    /** The control that opened the menu with the keyboard. */
    #opener = null;

    /** @override */
    async _preRender(target, options) {
      await super._preRender(target, options);
      this.#opener = target.querySelector(":focus-visible");
    }

    /** @override */
    async _onRenderEntries(menu, options) {
      await super._onRenderEntries(menu, options);
      menu.setAttribute("role", "menu");
      for (const entry of menu.querySelectorAll(".context-item")) {
        entry.setAttribute("role", "menuitem");
        entry.tabIndex = -1;
        // Foundry's own keys wait while an entry has the focus.
        entry.dataset.keyboardFocus = "true";
      }
      menu.addEventListener("keydown", event => this.#onKey(event, menu));
    }

    /** @override */
    async _onRender(options) {
      await super._onRender(options);
      if (this.#opener) this.element.querySelector(".context-item")?.focus({ focusVisible: true });
    }

    /** @override */
    _close(options) {
      const hadFocus = this.element.contains(this.element.ownerDocument.activeElement);
      super._close(options);
      if (hadFocus && this.#opener?.isConnected) this.#opener.focus({ focusVisible: true });
      this.#opener = null;
    }

    /**
     * @param {KeyboardEvent} event
     * @param {HTMLElement} menu
     */
    #onKey(event, menu) {
      const items = [...menu.querySelectorAll(".context-item")];
      const at = items.indexOf(event.target);
      switch (event.key) {
        case "ArrowDown":
          items[(at + 1) % items.length].focus();
          break;
        case "ArrowUp":
          items.at(at - 1).focus();
          break;
        case "Home":
          items[0].focus();
          break;
        case "End":
          items.at(-1).focus();
          break;
        case "Enter":
        case " ":
          event.target.click();
          break;
        case "Escape":
        case "Tab":
          this.close({ animate: false });
          break;
        default:
          return;
      }
      event.preventDefault();
      event.stopPropagation();
    }
  }

  return new RowMenu(element, selector, entries, { jQuery: false, fixed: true });
}
