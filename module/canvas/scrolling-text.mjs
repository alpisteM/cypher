/**
 * Floating text over tokens when a character's Pools or wounds, or an NPC's health, change. Display only.
 */
import { CYPHER } from "../config.mjs";
import { scrollingDelays, scrollingVisible } from "../rules/canvas.mjs";
import { showScrollingText } from "../settings.mjs";

/** Delay between the lines of one update (ms). */
const LINE_DELAY = 300;

/** When each token's line queue is free (ms), so the lines of consecutive updates don't overlap. */
const queues = new WeakMap();

/** Colour of NPC health lines. */
const HEALTH_COLOR = "#ffffff";

/**
 * The text and colour of one change.
 * @param {{key: string, kind: string, delta: number}} change
 * @returns {{text: string, fill: foundry.utils.Color}}
 */
function lineFor({ key, kind, delta }) {
  const sign = delta < 0 ? "−" : "+";
  const amount = Math.abs(delta);
  if (kind === "pool") {
    const pool = game.i18n.localize(CYPHER.stats[key]);
    return {
      text: game.i18n.format("CYPHER.ScrollingText.Pool", { sign, amount, pool }),
      fill: foundry.utils.Color.from(CYPHER.poolColors[key])
    };
  }
  if (kind === "wound") {
    const severity = game.i18n.localize(CYPHER.wounds[key].label);
    const id = amount > 1 ? "CYPHER.ScrollingText.WoundMany" : "CYPHER.ScrollingText.Wound";
    return {
      text: game.i18n.format(id, { sign, severity, count: amount }),
      fill: foundry.utils.Color.from(CYPHER.woundColors[key])
    };
  }
  return {
    text: game.i18n.format("CYPHER.ScrollingText.Health", { sign, amount }),
    fill: foundry.utils.Color.from(HEALTH_COLOR)
  };
}

/**
 * Float one line per change over each of the actor's tokens this client may see, one after the other.
 * @param {Actor} actor
 * @param {{key: string, kind: string, delta: number}[]} changes  From `scrollingChanges`.
 */
export function showScrollingChanges(actor, changes) {
  if (!changes.length || !canvas?.ready || !showScrollingText()) return;
  const lines = changes.map(change => ({ ...lineFor(change), delta: change.delta }));
  const { BOTTOM, CENTER, TOP } = CONST.TEXT_ANCHOR_POINTS;
  for (const token of actor.getActiveTokens(true)) {
    const shown = scrollingVisible({
      mode: token.document.displayBars,
      owner: token.document.isOwner,
      visible: token.visible,
      secret: token.document.isSecret
    });
    if (!shown) continue;
    const { delays, nextFree } = scrollingDelays(
      Date.now(),
      queues.get(token) ?? 0,
      lines.length,
      LINE_DELAY
    );
    queues.set(token, nextFree);
    lines.forEach(({ text, fill, delta }, index) => {
      setTimeout(() => {
        if (token.destroyed) return;
        canvas.interface.createScrollingText(token.center, text, {
          anchor: CENTER,
          direction: delta < 0 ? BOTTOM : TOP,
          distance: 2 * token.h,
          fontSize: 28,
          fill,
          stroke: 0x000000,
          strokeThickness: 4,
          jitter: 0.25
        });
      }, delays[index]);
    });
  }
}
