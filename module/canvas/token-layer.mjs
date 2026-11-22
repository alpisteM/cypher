/**
 * The token layer. A Party's token only marks where the group is, so it is never targeted.
 */
export default class CypherTokenLayer extends foundry.canvas.layers.TokenLayer {
  /**
   * Every way of targeting (click, the T key, the target tool) ends here; Party tokens are left out.
   * @override
   */
  setTargets(targetIds, options = {}) {
    if (options.mode !== "release") {
      targetIds = Array.from(targetIds).filter(id => this.get(id)?.actor?.type !== "party");
    }
    return super.setTargets(targetIds, options);
  }
}
