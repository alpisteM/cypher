const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;

/**
 * GM settings menu: which Item compendia feed character creation and the item pickers. A content
 * module can then replace another's content in a world, while the other's packs stay browsable in the
 * Compendium tab. New compendia are enabled by default.
 */
export default class ContentSourcesConfig extends HandlebarsApplicationMixin(ApplicationV2) {
  /** @override */
  static DEFAULT_OPTIONS = {
    id: "cypher-content-sources",
    tag: "form",
    classes: ["cypher", "themed", "theme-dark", "content-sources"],
    window: { title: "CYPHER.Setting.ContentSources.Name", icon: "fa-solid fa-book" },
    position: { width: 480 },
    form: { handler: ContentSourcesConfig.#onSubmit, closeOnSubmit: true }
  };

  /** @override */
  static PARTS = {
    form: { template: "systems/cypher/templates/apps/content-sources.hbs" },
    footer: { template: "templates/generic/form-footer.hbs" }
  };

  /** @override */
  async _prepareContext(options) {
    const context = await super._prepareContext(options);
    const disabled = new Set(game.settings.get("cypher", "disabledSources"));
    const groups = new Map();
    for (const pack of game.packs.filter(p => p.documentName === "Item")) {
      const { packageType, packageName } = pack.metadata;
      const title =
        packageType === "world"
          ? game.world.title
          : ((packageType === "system" ? game.system : game.modules.get(packageName))?.title ?? packageName);
      if (!groups.has(title)) groups.set(title, []);
      groups
        .get(title)
        .push({ id: pack.collection, label: pack.title, enabled: !disabled.has(pack.collection) });
    }
    return Object.assign(context, {
      groups: [...groups].map(([title, packs]) => ({ title, packs })),
      buttons: [{ type: "submit", icon: "fa-solid fa-floppy-disk", label: "SETTINGS.Save" }]
    });
  }

  /**
   * Store the compendia left unticked.
   * @this {ContentSourcesConfig}
   * @param {SubmitEvent} _event
   * @param {HTMLFormElement} form
   */
  static async #onSubmit(_event, form) {
    const disabled = [...form.querySelectorAll("input[data-pack]")]
      .filter(input => !input.checked)
      .map(input => input.dataset.pack);
    await game.settings.set("cypher", "disabledSources", disabled);
  }
}
