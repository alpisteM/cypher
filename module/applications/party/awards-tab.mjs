import { defaultCypherTable, drawCypherData } from "../../documents/cyphers.mjs";
import { giveChoices } from "../../helpers/party.mjs";
import {
  addAwards,
  assignWinner,
  awardRows,
  discardAward,
  giveAward,
  itemFacts,
  replaceAward,
  revealAwards
} from "../../party-awards.mjs";
import CompendiumBrowser from "../compendium-browser.mjs";

const { DialogV2 } = foundry.applications.api;
const { renderTemplate } = foundry.applications.handlebars;

/** Physical item types the GM can hold for the group. */
const PHYSICAL_TYPES = ["equipment", "weapon", "armor", "artifact"];

/**
 * The GM's side of the Party sheet's Item Awards tab: draw random cyphers, choose cyphers or add physical
 * items, out of the players' sight, then give each one to a character (cyphers: p. 253) or reveal them
 * for claims. The items stay on the Party; the table, the count, the selection and the open descriptions
 * only here.
 */
export default class AwardsTab {
  /** Most cyphers drawn at once. */
  static MAX_DRAW = 20;

  /** UUID of the last table drawn from. */
  #table = "";

  /** How many cyphers were last drawn. */
  #count = 1;

  /** Rows marked to reveal. */
  #selected = new Set();

  /** Rows with the description showing, shared with the revealed side. */
  #open;

  /**
   * @param {Set<string>} open
   */
  constructor(open) {
    this.#open = open;
  }

  /**
   * @param {Actor} party
   * @returns {Promise<object>}
   */
  async prepareContext(party) {
    const { TextEditor } = foundry.applications.ux;
    const hidden = awardRows(party, "hidden");
    this.#hiddenIds = hidden.map(row => row.item.id);
    const ids = new Set(this.#hiddenIds);
    this.#selected = new Set([...this.#selected].filter(id => ids.has(id)));
    const hiddenRows = await Promise.all(
      hidden.map(async ({ item, award }) => ({
        ...itemFacts(item),
        id: item.id,
        name: item.name,
        img: item.img,
        canReroll: !!award.table,
        selected: this.#selected.has(item.id),
        open: this.#open.has(item.id),
        menuLabel: game.i18n.format("CYPHER.Awards.RowMenuFor", { name: item.name }),
        description: await TextEditor.implementation.enrichHTML(item.system.description ?? "", {
          secrets: false
        })
      }))
    );
    return { hiddenRows, selectedCount: this.#selected.size, allSelected: this.allSelected };
  }

  /** Ids of the hidden rows last shown. */
  #hiddenIds = [];

  /** Whether every hidden row is marked (and there is one). */
  get allSelected() {
    return this.#hiddenIds.length > 0 && this.#hiddenIds.every(id => this.#selected.has(id));
  }

  /**
   * Mark or unmark a row. The sheet shows it without a render, so the focus stays on the box.
   * @param {string} itemId
   * @param {boolean} selected
   * @returns {number}  How many are marked.
   */
  select(itemId, selected) {
    if (selected) this.#selected.add(itemId);
    else this.#selected.delete(itemId);
    return this.#selected.size;
  }

  /**
   * @param {string} itemId
   * @returns {boolean}  Whether the row is marked.
   */
  isSelected(itemId) {
    return this.#selected.has(itemId);
  }

  /**
   * Mark every hidden row, or none if all are marked.
   * @returns {number}  How many are marked.
   */
  selectAll() {
    this.#selected = this.allSelected ? new Set() : new Set(this.#hiddenIds);
    return this.#selected.size;
  }

  /**
   * RollTables to draw from, grouped by the world and each compendium.
   * @returns {Promise<{label: string, tables: {uuid: string, name: string}[]}[]>}
   */
  async #tableGroups() {
    const byName = (a, b) => a.name.localeCompare(b.name);
    const groups = [
      {
        label: game.i18n.localize("DOCUMENT.RollTables"),
        tables: game.tables.map(({ uuid, name }) => ({ uuid, name })).sort(byName)
      }
    ];
    for (const pack of game.packs.filter(p => p.documentName === "RollTable" && p.visible)) {
      const index = await pack.getIndex();
      groups.push({
        label: pack.title,
        tables: index.map(({ uuid, name }) => ({ uuid, name })).sort(byName)
      });
    }
    return groups.filter(group => group.tables.length);
  }

  /** Warn that a table gave no cypher. */
  #warnNoResult() {
    ui.notifications.warn(game.i18n.localize("CYPHER.Inventory.NoResult"));
  }

  /**
   * Ask for a table and a count, starting from the last used, and draw.
   * @param {Actor} party
   */
  async draw(party) {
    const groups = await this.#tableGroups();
    const known = groups.flatMap(group => group.tables.map(table => table.uuid));
    if (!known.includes(this.#table)) {
      const preferred = defaultCypherTable();
      this.#table = known.includes(preferred) ? preferred : (known[0] ?? "");
    }
    const result = await DialogV2.input({
      window: { title: "CYPHER.Awards.Draw", icon: "fa-solid fa-dice" },
      classes: ["cypher", "themed", "theme-dark"],
      content: await renderTemplate("systems/cypher/templates/apps/party/draw-dialog.hbs", {
        groups,
        table: this.#table,
        count: this.#count,
        maxDraw: this.constructor.MAX_DRAW
      }),
      ok: { label: "CYPHER.Inventory.Draw", icon: "fa-solid fa-dice" },
      rejectClose: false
    });
    if (!result) return;
    this.#table = result.table;
    this.#count = Math.clamp(Math.trunc(Number(result.count)) || 1, 1, this.constructor.MAX_DRAW);
    const drawn = await drawCypherData({ table: this.#table, count: this.#count });
    if (!drawn) return;
    if (!drawn.length) return this.#warnNoResult();
    await addAwards(party, drawn, this.#table);
  }

  /**
   * Add the item the GM picked.
   * @param {Actor} party
   * @param {string|null} uuid
   */
  async #addPicked(party, uuid) {
    const item = uuid ? await fromUuid(uuid) : null;
    if (item) await addAwards(party, [item.toObject()]);
  }

  /**
   * Add a cypher the GM picks from the world and the enabled compendia, or drops on the picker.
   * @param {Actor} party
   */
  async choose(party) {
    const uuid = await CompendiumBrowser.choose({
      title: game.i18n.localize("CYPHER.Inventory.Choose"),
      category: "cypher"
    });
    await this.#addPicked(party, uuid);
  }

  /**
   * Add a physical item the GM picks or drops on the picker.
   * @param {Actor} party
   */
  async addItem(party) {
    const uuid = await CompendiumBrowser.choose({
      title: game.i18n.localize("CYPHER.Inventory.AddItem"),
      category: ["equipment", "artifact"]
    });
    await this.#addPicked(party, uuid);
  }

  /**
   * Add an Item dropped on the tab: a copy, whatever it came from.
   * @param {Item} item
   * @param {Actor} party
   */
  async drop(item, party) {
    if (item.parent === party) return;
    if (![...PHYSICAL_TYPES, "cypher"].includes(item.type)) {
      return ui.notifications.warn(game.i18n.localize("CYPHER.Picker.WrongType"));
    }
    await addAwards(party, [item.toObject()]);
  }

  /**
   * Replace a cypher with another from the same table. The new row keeps the old one's marks.
   * @param {Actor} party
   * @param {string} itemId
   */
  async reroll(party, itemId) {
    const row = awardRows(party, "hidden").find(entry => entry.item.id === itemId);
    if (!row?.award.table) return;
    const drawn = await drawCypherData({ table: row.award.table });
    if (!drawn) return;
    const [data] = drawn;
    if (!data) return this.#warnNoResult();
    const newId = await replaceAward(party, itemId, data);
    if (this.#selected.delete(itemId) && newId) this.#selected.add(newId);
    if (this.#open.delete(itemId) && newId) this.#open.add(newId);
  }

  /**
   * @param {Actor} party
   * @param {string} itemId
   */
  async discard(party, itemId) {
    this.#open.delete(itemId);
    this.#selected.delete(itemId);
    await discardAward(party, itemId);
  }

  /**
   * Discard every hidden row, once the GM confirms.
   * @param {Actor} party
   */
  async discardAll(party) {
    const itemIds = awardRows(party, "hidden").map(row => row.item.id);
    if (!itemIds.length) return;
    const confirmed = await foundry.applications.api.DialogV2.confirm({
      window: { title: "CYPHER.Awards.DiscardAll", icon: "fa-solid fa-trash" },
      content: `<p>${game.i18n.format("CYPHER.Awards.DiscardAllConfirm", { count: itemIds.length })}</p>`
    });
    if (!confirmed) return;
    for (const itemId of itemIds) await this.discard(party, itemId);
  }

  /**
   * Ask who gets the item. A hidden item goes to them at once, in private; a revealed one marks them as
   * the winner, so it goes out with the others on Award's public card.
   * @param {Actor} party
   * @param {string} itemId
   * @param {Actor[]} members
   */
  async give(party, itemId, members) {
    const item = party.items.get(itemId);
    if (!item) return;
    if (!members.length) return ui.notifications.warn(game.i18n.localize("CYPHER.PartySheet.NoPlayers"));
    const isCypher = item.type === "cypher";
    const choices = giveChoices(
      members.map(actor => ({
        id: actor.id,
        name: actor.name,
        count: actor.itemTypes.cypher.length,
        limit: actor.system.cypherLimit
      })),
      { isCypher }
    );
    const result = await DialogV2.input({
      window: {
        title: game.i18n.format("CYPHER.Inventory.GiveTitle", { name: item.name }),
        icon: "fa-solid fa-gift"
      },
      classes: ["cypher", "themed", "theme-dark", "party-give-dialog"],
      content: await renderTemplate("systems/cypher/templates/apps/party/give-dialog.hbs", {
        choices,
        isCypher
      }),
      ok: { label: "CYPHER.Inventory.Give", icon: "fa-solid fa-gift" },
      rejectClose: false
    });
    if (!result?.actor) return;
    const revealed = awardRows(party, "claims").some(row => row.item.id === itemId);
    await (revealed ? assignWinner : giveAward)(party, itemId, result.actor);
  }

  /**
   * Reveal a row for claims, or the marked ones from a button outside the rows.
   * @param {Actor} party
   * @param {string} [itemId]
   */
  async reveal(party, itemId) {
    const itemIds = itemId ? [itemId] : [...this.#selected];
    if (!itemIds.length) return;
    for (const id of itemIds) this.#selected.delete(id);
    await revealAwards(party, itemIds);
  }

  /**
   * Reveal every hidden row for claims.
   * @param {Actor} party
   */
  async revealAll(party) {
    this.#selected.clear();
    await revealAwards(
      party,
      awardRows(party, "hidden").map(row => row.item.id)
    );
  }
}
