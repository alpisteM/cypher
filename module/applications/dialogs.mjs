/**
 * What the system's own windows and small dialogs have in common: their classes, the picture and the cost
 * beside the name, and buttons that say what they do.
 */

/** Classes of a window that is no sheet. `classic` is the look of `styles/windows.css`; another set takes it off. */
export const WINDOW = ["cypher", "themed", "theme-dark", "classic"];

/** The foot of a settings window, for `templates/generic/form-footer.hbs`. */
export const SAVE_BUTTONS = [
  { type: "button", action: "close", label: "COMMON.Cancel" },
  { type: "submit", label: "SETTINGS.Save", cssClass: "gold", default: true }
];

/**
 * @typedef {object} DialogOptions
 * @property {string} title                What the dialog is about.
 * @property {string|HTMLElement} content
 * @property {string} [img]                Picture of the item it is about.
 * @property {number} [cost]               XP it costs.
 * @property {boolean} [harm=false]        About damage or a loss: the title's light is red.
 * @property {string[]} [classes]
 * @property {number} [width]
 * @property {boolean} [resizable=false]
 * @property {(dialog: DialogV2, form: HTMLFormElement) => void} [render]
 */

/**
 * The detached window in use, if any: a dialog asked for there opens there, not behind it in the main window.
 * @returns {string|undefined}
 */
function hostWindow() {
  for (const [id, { window }] of foundry.applications.detached.windows) {
    if (window.document.hasFocus()) return id;
  }
}

/**
 * @param {DialogOptions} options
 * @param {object[]} buttons  DialogV2 buttons.
 * @returns {Promise<*>}  What the button's callback gave, or its action; null when closed.
 */
function open(options, buttons) {
  const { title, content, img, cost, harm = false, classes = [], width = 384, resizable = false } = options;
  const windowId = hostWindow();
  return foundry.applications.api.DialogV2.wait({
    renderOptions: windowId ? { window: { windowId } } : {},
    window: { title, resizable },
    classes: [...WINDOW, ...(harm ? ["harm"] : []), ...classes],
    position: { width },
    content,
    buttons,
    rejectClose: false,
    render: (_event, dialog) => {
      const name = dialog.element.querySelector(".window-header .window-title");
      if (img) {
        const picture = document.createElement("img");
        Object.assign(picture, { className: "window-img", src: img, alt: "" });
        name.before(picture);
      }
      if (cost) {
        const price = document.createElement("span");
        price.className = "window-cost";
        price.textContent = game.i18n.format("CYPHER.Sheet.BuyCost", { xp: cost });
        name.after(price);
      }
      options.render?.(dialog, dialog.element.querySelector("form"));
    }
  });
}

const cancelButton = label => ({
  action: "cancel",
  label: label ?? "COMMON.Cancel",
  type: "button",
  callback: () => false
});

/**
 * Ask for what a form holds.
 * @param {DialogOptions & {ok: string, cancel?: boolean}} options  `ok` names the main button;
 *   `cancel: false` leaves only it.
 * @returns {Promise<object|null>}  The form's data; null when cancelled.
 */
export async function askForm({ ok, cancel = true, ...options }) {
  const { FormDataExtended } = foundry.applications.ux;
  const data = await open(options, [
    ...(cancel ? [cancelButton()] : []),
    {
      action: "ok",
      label: ok,
      class: "gold",
      default: true,
      callback: (_event, button) => new FormDataExtended(button.form).object
    }
  ]);
  return data || null;
}

/**
 * Ask before doing something.
 * @param {DialogOptions & {yes: string, no?: string, danger?: boolean}} options  What the buttons say;
 *   `danger` when it can't be undone, which also makes the other button the default.
 * @returns {Promise<boolean>}
 */
export async function askConfirm({ yes, no, danger = false, ...options }) {
  const done = await open({ harm: danger, ...options }, [
    { ...cancelButton(no), default: danger },
    { action: "yes", label: yes, class: danger ? "danger" : "gold", default: !danger, callback: () => true }
  ]);
  return done === true;
}

/**
 * Offer a few equal ways on, one button each.
 * @param {DialogOptions} options
 * @param {{action: string, label: string, icon?: string}[]} choices  The first is the default.
 * @returns {Promise<string|null>}  The chosen action; null when closed.
 */
export async function askChoice(options, choices) {
  const buttons = choices.map((choice, index) => ({ ...choice, default: index === 0 }));
  return open({ ...options, classes: [...(options.classes ?? []), "equal"] }, buttons);
}

/* -------------------------------------------- */
/*  Content                                     */
/* -------------------------------------------- */

const escape = text => foundry.utils.escapeHTML(String(text ?? ""));

/**
 * A form field with its name.
 * @param {string} label
 * @param {string} input   HTML.
 * @param {string} [hint]
 * @returns {string}
 */
export function field(label, input, hint) {
  return `<div class="form-group"><label>${label}</label><div class="form-fields">${input}</div>${
    hint ? `<p class="hint">${hint}</p>` : ""
  }</div>`;
}

/**
 * A dropdown.
 * @param {string} name
 * @param {[string, string][]} options  Value and text.
 * @returns {string}
 */
export function select(name, options) {
  const rows = options.map(([value, text]) => `<option value="${escape(value)}">${escape(text)}</option>`);
  return `<select name="${name}">${rows.join("")}</select>`;
}

/**
 * The Pools side by side, one to pick.
 * @param {string} name
 * @param {object} [options]
 * @param {string} [options.checked="might"]
 * @param {Iterable<string>} [options.stats]  Which are offered; all by default.
 * @returns {string}
 */
export function poolChoices(name, { checked = "might", stats = Object.keys(CONFIG.CYPHER.stats) } = {}) {
  const offered = [...stats];
  const picked = offered.includes(checked) ? checked : offered[0];
  const choices = offered.map(
    stat => `<label class="cy-choice ${stat}">
      <input type="radio" name="${name}" value="${stat}" ${stat === picked ? "checked" : ""} />
      <span>${game.i18n.localize(CONFIG.CYPHER.stats[stat])}</span></label>`
  );
  return `<div class="cy-choices even" role="radiogroup">${choices.join("")}</div>`;
}

/**
 * A list with one row to pick.
 * @param {string} name
 * @param {{value: string, label: string, hint?: string, extra?: string, checked?: boolean}[]} rows  The
 *   first is picked unless another is; `extra` is HTML at the end of the row.
 * @returns {string}
 */
export function pickList(name, rows) {
  const any = rows.some(row => row.checked);
  return `<div class="cy-picks" role="radiogroup">${rows
    .map(
      ({ value, label, hint, extra = "", checked }, index) => `<label class="cy-pick">
        <input type="radio" name="${name}" value="${escape(value)}" ${(any ? checked : !index) ? "checked" : ""} />
        <span class="name">${escape(label)}${hint ? `<small>${escape(hint)}</small>` : ""}</span>${extra}</label>`
    )
    .join("")}</div>`;
}
