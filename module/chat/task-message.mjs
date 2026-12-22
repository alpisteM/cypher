/**
 * The task on a chat card, rolled or routine: reading it, and writing it back.
 */
import TaskRoll from "../rolls/task-roll.mjs";
import { SYSTEM_ID } from "../settings.mjs";
import { CHAT_TEMPLATES } from "./templates.mjs";

const { renderTemplate } = foundry.applications.handlebars;

/** Outcome of a routine task: an automatic success with no die. */
const ROUTINE_OUTCOME = Object.freeze({
  success: true,
  margin: 0,
  intrusion: false,
  damage: 0,
  effect: null,
  free: false
});

/**
 * The task on a chat card, whether rolled or routine.
 * @param {ChatMessage} message
 * @returns {{task: object, outcome: object, die: number|null, roll: TaskRoll|null}|null}
 */
export function messageTask(message) {
  const roll = message.rolls.find(r => r instanceof TaskRoll);
  if (roll?.task) return { task: roll.task, outcome: roll.outcome, die: roll.die, roll };
  const task = message.getFlag(SYSTEM_ID, "task");
  return task ? { task, outcome: ROUTINE_OUTCOME, die: null, roll: null } : null;
}

/**
 * Content of a routine task card.
 * @param {object} task
 * @returns {Promise<string>}
 */
export function renderRoutineCard(task) {
  return renderTemplate(CHAT_TEMPLATES.routine, {
    flavor: task.label,
    ...TaskRoll.cardContext(task, ROUTINE_OUTCOME, null)
  });
}

/**
 * The actor a card is about.
 * @param {ChatMessage} message
 * @returns {Actor|null}
 */
export function cardActor(message) {
  const uuid =
    messageTask(message)?.task.actor ??
    message.getFlag(SYSTEM_ID, "intrusion")?.actor ??
    message.getFlag(SYSTEM_ID, "cost")?.actor;
  return (uuid && fromUuidSync(uuid)) || message.speakerActor || null;
}

/**
 * Change fields of the task on a card, rolled or routine, and re-render it.
 * @param {ChatMessage} message
 * @param {object} changes
 * @returns {Promise<ChatMessage>}
 */
export async function patchTask(message, changes) {
  const { roll, task } = messageTask(message);
  if (roll) {
    const data = roll.toJSON();
    data.options.task = { ...task, ...changes };
    return message.update({ rolls: [TaskRoll.fromData(data)] });
  }
  const updated = { ...task, ...changes };
  return message.update({
    content: await renderRoutineCard(updated),
    [`flags.${SYSTEM_ID}.task`]: updated
  });
}

/**
 * Store new roll request state on a task card, rolled or routine.
 * @param {ChatMessage} message
 * @param {object} request  The new `task.request`.
 * @returns {Promise<ChatMessage>}
 */
export function updateTaskRequest(message, request) {
  return patchTask(message, { request });
}
