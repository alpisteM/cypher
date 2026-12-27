/**
 * The card actions every chat card shares: the registry, who runs an action, and the write queue.
 *
 * Every button runs a card action. One that writes is `activeGMOnly`: the active GM's client runs it,
 * through a query, after checking the user who clicked is allowed to. That client is the one writer, so
 * its queue is what stops two clicks at once from doing something twice. The rules themselves live in
 * module/rules/ and the actor methods.
 */
import { runsOnThisClient } from "../rules/roll-request.mjs";
import { SYSTEM_ID } from "../settings.mjs";

/** Name of the query the GM answers for card actions. */
const QUERY = `${SYSTEM_ID}.cardAction`;

/**
 * @typedef {object} CardAction
 * @property {(button: HTMLElement, message: ChatMessage) => object|null|Promise<object|null>} [collect]  Data from the clicking client.
 * @property {(message: ChatMessage, user: User, data: object) => boolean} allowed   Whether the user may do it.
 * @property {(message: ChatMessage, user: User, data: object) => boolean} [local]   Whether they can do it alone.
 * @property {(message: ChatMessage, data: object, user: User) => Promise<*>} run
 * @property {(result: *) => void} [notify]
 * @property {boolean} [once]   The button stays disabled after a successful run.
 * @property {boolean} [activeGMOnly]  Runs on the active GM's client, even for another GM. With no GM
 *   connected it runs here if `local` allows it.
 */

/** @type {Record<string, CardAction>} */
const ACTIONS = {};

/**
 * Add actions from another card module.
 * @param {Record<string, CardAction>} actions
 */
export function registerCardActions(actions) {
  Object.assign(ACTIONS, actions);
}

/** Register the query the GM answers. Called during init. */
export function registerCardQuery() {
  CONFIG.queries[QUERY] = onQuery;
}

/**
 * @param {PointerEvent} event
 * @param {ChatMessage} message
 */
export async function onClickButton(event, message) {
  event.preventDefault();
  // A double click is one click: the first may redraw the card with its button enabled again.
  if (event.detail > 1) return;
  const button = event.currentTarget;
  const name = button.dataset.cardAction;
  const action = ACTIONS[name];
  button.disabled = true;
  let done = false;
  try {
    const data = action.collect ? await action.collect(button, message) : { ...button.dataset };
    if (!data) return;
    const result = await runAction(name, message, data);
    action.notify?.(result);
    done = !!action.once;
  } catch (error) {
    ui.notifications.error(error.message, { localize: true });
  } finally {
    // A one-shot action stays disabled after it succeeded; a re-render of the card restores it.
    button.disabled = done;
  }
}

/**
 * Run a card action here if this user can, otherwise ask the active GM.
 * @param {string} name
 * @param {ChatMessage} message
 * @param {object} data
 * @returns {Promise<*>}
 */
export async function runAction(name, message, data) {
  const action = ACTIONS[name];
  const user = game.user;
  const gm = game.users.activeGM;
  const here = runsOnThisClient({
    activeGMOnly: action.activeGMOnly,
    hasActiveGM: !!gm,
    isActiveGM: gm?.id === user.id,
    local: user.isGM || !!action.local?.(message, user, data)
  });
  if (here) return perform(name, message, data, user);
  if (!gm) throw new Error("CYPHER.Warning.needsGM");
  return gm.query(QUERY, { action: name, messageId: message.id, data });
}

/**
 * Check and perform a card action.
 * @param {string} name
 * @param {ChatMessage} message
 * @param {object} data
 * @param {User} user        The user who clicked.
 * @returns {Promise<*>}
 */
function perform(name, message, data, user) {
  const action = ACTIONS[name];
  if (!action.allowed(message, user, data)) throw new Error("CYPHER.Warning.notAllowed");
  return action.run(message, data, user);
}

/**
 * The GM's side of a card action requested by another user.
 * @param {{action: string, messageId: string, data: object}} query
 * @param {{user: User}} options
 * @returns {Promise<*>}
 */
async function onQuery({ action, messageId, data = {} }, { user }) {
  const message = game.messages.get(messageId);
  if (!message || !Object.hasOwn(ACTIONS, action)) throw new Error("CYPHER.Warning.notAllowed");
  return perform(action, message, data, user);
}

/**
 * @param {Document} document
 * @param {User} user
 * @returns {boolean}
 */
export function owns(document, user) {
  return !!document?.testUserPermission(user, "OWNER");
}

/** The last write under each key on this client. */
const writes = new Map();

/**
 * Run a write after the ones before it under the same key. Never wait for a key from inside a write
 * queued under it.
 * @param {string} key
 * @param {() => Promise<*>} write
 * @returns {Promise<*>}
 */
export function queueWrite(key, write) {
  const run = () => write();
  const next = (writes.get(key) ?? Promise.resolve()).then(run, run);
  writes.set(key, next);
  const forget = () => {
    if (writes.get(key) === next) writes.delete(key);
  };
  next.then(forget, forget);
  return next;
}

/**
 * Run a card write after the ones before it. Each write renders the whole card from the flags, so two
 * players answering at once would otherwise overwrite each other's row in the content.
 * @param {ChatMessage} message
 * @param {() => Promise<*>} write
 * @returns {Promise<*>}
 */
export function queueCardWrite(message, write) {
  return queueWrite(message.id, write);
}
