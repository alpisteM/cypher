/**
 * A token that shows a character's three Pools as a ring, its worst wound as an icon and a dead overlay.
 * Display only. Everything else (NPCs, the user's setting off) is drawn by core.
 */
import { CYPHER } from "../config.mjs";
import { poolRingSegments, worstWound } from "../rules/canvas.mjs";
import { showPoolRing } from "../settings.mjs";

/** Core icon for the worst-wound marker, tinted by severity. */
const WOUND_ICON = "icons/svg/blood.svg";

/**
 * @param {number} degrees  Clockwise from 12 o'clock.
 * @returns {number}        Radians as PIXI measures them (0 at 3 o'clock).
 */
const toRadians = degrees => ((degrees - 90) * Math.PI) / 180;

export default class CypherToken extends foundry.canvas.placeables.Token {
  /**
   * Whether this token draws the Pool ring instead of the core bars.
   * @type {boolean}
   */
  get showsPoolRing() {
    return this.actor?.type === "character" && showPoolRing();
  }

  /** @override */
  drawBars() {
    const ring = this.showsPoolRing;
    for (const name of ["cypherPoolRing", "cypherWound"]) {
      const child = this.bars.getChildByName(name);
      if (child) child.visible = ring;
    }
    if (!ring) return super.drawBars();
    if (this.document.displayBars === CONST.TOKEN_DISPLAY_MODES.NONE) return;
    this.bars.bar1.visible = this.bars.bar2.visible = false;
    this.#drawPoolRing();
    this.#drawWoundIcon();
  }

  /** Draw the three Pool segments around the token. */
  #drawPoolRing() {
    let graphics = this.bars.getChildByName("cypherPoolRing");
    if (!graphics) {
      graphics = this.bars.addChild(new PIXI.Graphics());
      graphics.name = "cypherPoolRing";
    }
    graphics.clear();

    const { width, height } = this.document.getSize();
    const s = canvas.dimensions.uiScale;
    const thickness = 6 * s * (this.document.height >= 2 ? 1.5 : 1);
    const radius = Math.min(width, height) / 2 - thickness / 2;
    const cx = width / 2;
    const cy = height / 2;
    const arc = (from, to, style) => {
      if (to <= from) return;
      graphics.lineStyle({ cap: PIXI.LINE_CAP.BUTT, ...style });
      graphics.moveTo(cx + radius * Math.cos(toRadians(from)), cy + radius * Math.sin(toRadians(from)));
      graphics.arc(cx, cy, radius, toRadians(from), toRadians(to));
    };

    for (const { stat, start, end, fillEnd } of poolRingSegments(this.actor.system.pools)) {
      const color = foundry.utils.Color.from(CYPHER.poolColors[stat]);
      arc(start, end, { width: thickness + 2 * s, color: 0x000000, alpha: 0.6 });
      arc(start, end, { width: thickness, color, alpha: 0.25 });
      arc(start, fillEnd, { width: thickness, color, alpha: 1 });
    }
  }

  /** Draw the worst-wound icon in the token's top-right corner. */
  #drawWoundIcon() {
    let icon = this.bars.getChildByName("cypherWound");
    const severity = worstWound(this.actor.system.wounds);
    if (!severity) {
      if (icon) icon.visible = false;
      return;
    }
    const texture = foundry.canvas.getTexture(WOUND_ICON);
    if (!texture) {
      // Load once, then draw again.
      foundry.canvas.loadTexture(WOUND_ICON).then(() => this.renderFlags.set({ refreshBars: true }));
      return;
    }
    if (!icon) {
      icon = this.bars.addChild(new PIXI.Sprite(texture));
      icon.name = "cypherWound";
    }
    const { width } = this.document.getSize();
    const size = 20 * canvas.dimensions.uiScale;
    icon.texture = texture;
    icon.width = icon.height = size;
    icon.position.set(width - size, 0);
    icon.tint = foundry.utils.Color.from(CYPHER.woundColors[severity]);
    icon.visible = true;
  }

  /** @override */
  async _drawEffects() {
    await super._drawEffects();
    // A dead character shows the core defeated icon, unless an overlay effect (core's defeated) already does.
    if (!this.showsPoolRing || !this.actor.system.dead || this.effects.overlay) return;
    await this._drawOverlay(CONFIG.controlIcons.defeated, null);
    this.renderFlags.set({ refreshEffects: true });
  }
}
