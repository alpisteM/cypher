import { cypherSlots } from "../../helpers/display.mjs";
import { ModeSwitchMixin } from "../../helpers/mode-toggle.mjs";
import { awardRows } from "../../party-awards.mjs";
import BasePartySheet from "./base/party-sheet.mjs";
import { CLASSES, LOOK, TEMPLATES } from "./classic.mjs";

const FOLDER = `${TEMPLATES}/apps/party`;

/** Most cards side by side; a larger party goes on in a second row. */
const MAX_COLUMNS = 6;

/** From this many columns on, the cards are narrow. */
const NARROW_COLUMNS = 5;

/**
 * Where each Pool's arc runs around a portrait, on a 160 px square: Might at the left, Speed on top,
 * Intellect at the right.
 */
const ARCS = {
  might: "M34.06 136.73A73 73 0 0 1 21.70 36.07",
  speed: "M29.29 27.49A73 73 0 0 1 130.71 27.49",
  intellect: "M138.30 36.07A73 73 0 0 1 125.94 136.73"
};

/**
 * Classic Party sheet: the group's medallion, name and tabs, then one whole card per character. A click
 * on a portrait marks its character; the GM's buttons act on the marked ones, or on everyone.
 */
export default class PartySheet extends ModeSwitchMixin(BasePartySheet) {
  /** @override */
  static DEFAULT_OPTIONS = {
    classes: [...CLASSES, LOOK, "party-sheet"],
    position: { width: 800, height: "auto" },
    window: { resizable: true }
  };

  /** @override */
  static PARTS = {
    header: { template: `${FOLDER}/header.hbs` },
    party: { template: `${FOLDER}/party.hbs`, scrollable: [""] },
    advancement: { template: `${FOLDER}/advancement.hbs`, scrollable: [""] },
    awards: {
      template: `${FOLDER}/awards.hbs`,
      templates: [`${FOLDER}/award-item.hbs`, `${FOLDER}/award-menu.hbs`],
      scrollable: [""]
    }
  };

  /** @override */
  static TABS = {
    primary: {
      tabs: [{ id: "party" }, { id: "advancement" }, { id: "awards" }],
      initial: "party",
      labelPrefix: "CYPHER.PartySheet.Tab"
    }
  };

  /** Whether the cards list their cyphers, kept across renders. */
  #cyphersOpen = false;

  /**
   * The GM's count includes what is still hidden.
   * @override
   */
  _prepareTabs(group) {
    const tabs = super._prepareTabs(group);
    if (game.user.isGM && tabs.awards) tabs.awards.count = awardRows(this.document).length;
    return tabs;
  }

  /** @override */
  async _prepareContext(options) {
    const context = await super._prepareContext(options);
    context.awards = [1, 2, 3, 4];
    return context;
  }

  /** @override */
  async _prepareSection(section, context) {
    await super._prepareSection(section, context);
    if (section === "awards") {
      const waiting = (context.strip ?? []).filter(member => !member.done).map(member => member.name);
      context.choosing = waiting.length ? game.i18n.getListFormatter().format(waiting) : "";
      context.anyWon = context.rows.some(row => row.won);
      return;
    }
    if (!["party", "advancement"].includes(section)) return;
    context.columns = Math.clamp(context.rows.length, 1, MAX_COLUMNS);
    context.narrow = context.columns >= NARROW_COLUMNS;
    if (section !== "party") return;
    context.cyphersOpen = this.#cyphersOpen;
    context.anyFull = context.rows.some(row => !row.reduced);
    for (const row of context.rows) {
      if (row.reduced) continue;
      for (const pool of row.pools) pool.arc = ARCS[pool.key];
      const { count, limit } = row.cyphers;
      const slots = cypherSlots(count, limit);
      Object.assign(row.cyphers, {
        within: slots.filter(slot => !slot.over).map(slot => slot.lit),
        past: slots.filter(slot => slot.over),
        label: game.i18n.format("CYPHER.PartySheet.CyphersLine", { count, limit })
      });
    }
  }

  /** @override */
  async _onRender(context, options) {
    await super._onRender(context, options);
    if (!options.isFirstRender) return;
    this.element.addEventListener("click", event => {
      if (event.target.closest(".cyphers-handle")) this.#toggleCyphers();
    });
  }

  /** Open or close the list of cyphers on every card at once. */
  #toggleCyphers() {
    this.#cyphersOpen = !this.#cyphersOpen;
    this.element.querySelector(".cyphers-handle").setAttribute("aria-expanded", String(this.#cyphersOpen));
    for (const list of this.element.querySelectorAll(".cypher-names")) list.hidden = !this.#cyphersOpen;
  }
}
