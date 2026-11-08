/**
 * A token that shows a character's three Pools as a ring, its worst wound as an icon and a dead overlay.
 * Display only. Everything else (NPCs, the user's setting off) is drawn by core.
 */
import { CYPHER } from "../config.mjs";
import { poolRingSegments, worstWound } from "../rules/canvas.mjs";
import { showPoolRing } from "../settings.mjs";
import PoolRingMesh from "./pool-ring-mesh.mjs";

/** Core icon for the worst-wound marker, tinted by severity. */
const WOUND_ICON = "icons/svg/blood.svg";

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

  /** Draw the three Pool gauges around the token. */
  #drawPoolRing() {
    let mesh = this.bars.getChildByName("cypherPoolRing");
    if (!(mesh instanceof PoolRingMesh)) {
      mesh?.destroy();
      mesh = this.bars.addChildAt(new PoolRingMesh(), 0);
    }
    const { width, height } = this.document.getSize();
    const segments = poolRingSegments(this.actor.system.pools);
    const colors = segments.map(({ stat }) =>
      CYPHER.poolGradients[stat].map(hex => foundry.utils.Color.from(hex).rgb)
    );
    mesh.configure({ width, height, segments, colors });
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
