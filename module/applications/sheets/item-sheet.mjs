import { itemFamily, orderParts } from "../../helpers/display.mjs";
import { ModeToggleMixin } from "../../helpers/mode-toggle.mjs";
import { FLOWCHART_TEMPLATE } from "../flowchart.mjs";
import BaseItemSheet from "./base/item-sheet.mjs";
import { CLASSES, TEMPLATES } from "./classic.mjs";

const FOLDER = `${TEMPLATES}/item`;

/**
 * Classic item sheet: a header per family of Item types, then the details, grants and description in
 * the family's order.
 */
export default class CypherItemSheet extends ModeToggleMixin(BaseItemSheet) {
  /** @override */
  static DEFAULT_OPTIONS = {
    classes: [...CLASSES, "item"],
    position: { width: 520, height: 640 },
    window: { resizable: true, contentClasses: ["standard-form"] }
  };

  /** @override */
  static PARTS = {
    header: { template: `${FOLDER}/header/sentence.hbs` },
    details: { template: `${FOLDER}/details.hbs`, templates: [`${FOLDER}/fact.hbs`] },
    grants: {
      template: `${FOLDER}/grants.hbs`,
      templates: [`${FOLDER}/grant-list.hbs`, `${FOLDER}/fact.hbs`, FLOWCHART_TEMPLATE],
      scrollable: [""]
    },
    description: {
      template: `${FOLDER}/description.hbs`,
      templates: [`${FOLDER}/fact.hbs`],
      scrollable: [""]
    },
    effects: { template: `${FOLDER}/effects.hbs` }
  };

  /**
   * An item as its sheet reads in Play mode, to show it outside a sheet. No toggle: it can't be
   * edited from there.
   * @param {CypherItem} item
   * @param {object} [options]
   * @param {"flowchart"|"list"} [options.abilityView]  How a focus with a flowchart shows its abilities.
   * @returns {Promise<{classes: string, html: string}>}
   */
  static async playView(item, { abilityView = "flowchart" } = {}) {
    const { loadTemplates, renderTemplate } = foundry.applications.handlebars;
    const sheet = new this({ document: item });
    sheet._mode = "play";
    sheet._abilityView = abilityView;
    const parts = Object.values(sheet._configureRenderParts({}));
    await loadTemplates(parts.flatMap(part => [part.template, ...part.templates]));
    const context = {
      ...(await sheet._prepareContext({})),
      editable: false,
      canRollLevel: false,
      // The effects list is the sheet's: its switches and menu do nothing outside one.
      effectsHidden: true
    };
    const html = await Promise.all(parts.map(part => renderTemplate(part.template, context)));
    return { classes: `family-${itemFamily(item.type)} type-${item.type}`, html: html.join("") };
  }

  /** @inheritDoc */
  _initializeApplicationOptions(options) {
    options = super._initializeApplicationOptions(options);
    const { type } = options.document;
    options.classes.push(`family-${itemFamily(type)}`, `type-${type}`);
    if (type === "skill") options.position.height = 420;
    return options;
  }

  /** @override */
  _configureRenderParts(options) {
    const parts = super._configureRenderParts(options);
    if (!this.hasDetails) delete parts.details;
    if (!this.hasGrants) delete parts.grants;
    const family = itemFamily(this.item.type);
    parts.header.template = `${FOLDER}/header/${family}.hbs`;
    parts.header.templates.push(`${FOLDER}/portrait.hbs`, `${FOLDER}/name.hbs`, `${FOLDER}/quantity.hbs`);
    if (family === "equipment") parts.details.template = `${FOLDER}/details-equipment.hbs`;
    return orderParts(parts, family);
  }
}
