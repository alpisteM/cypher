/**
 * Replaces the art of the welcome Scene that core creates in a new world (the New User
 * Experience tour) with the system's own background, dropping core's logo tile and light.
 */

/** The id core gives its welcome Scene. */
const WELCOME_SCENE_ID = "NUEDEFAULTSCENE0";

const BACKGROUND = "systems/cypher/assets/scenes/default-scene.webp";
const THUMBNAIL = "systems/cypher/assets/scenes/default-scene-thumb.webp";

export function registerDefaultScene() {
  Hooks.on("preCreateScene", (scene, data, options) => {
    if (scene.id !== WELCOME_SCENE_ID || !options.keepId) return;
    const source = scene.toObject();
    const levels = source.levels.map(level => ({
      ...level,
      background: { ...level.background, src: BACKGROUND, color: "#1a2a38" }
    }));
    scene.updateSource({
      name: game.i18n.localize("CYPHER.DefaultScene.name"),
      thumb: THUMBNAIL,
      width: 3840,
      height: 2160,
      levels,
      // "==" forces the replacement; a plain [] merges and keeps core's tile and lights.
      "==tiles": [],
      "==lights": []
    });
  });
}
