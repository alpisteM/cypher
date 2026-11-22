import { sentenceParts } from "../../helpers/display.mjs";
import {
  keepListed,
  nonMembers,
  partyCondition,
  partyMembers,
  partyRow,
  woundColumnBoxes
} from "../../helpers/party.mjs";
import AdvancementTab from "../party/advancement-tab.mjs";
import AwardsTab from "../party/awards-tab.mjs";
import ClaimsTab from "../party/claims-tab.mjs";
import { characterPlayers, playerColor } from "../party/players.mjs";
import { addMember, awardRows, removeMember } from "../../party-awards.mjs";
import { placeParty, viewCenter } from "../../documents/party.mjs";
import RollRequest from "../roll-request.mjs";

const { HandlebarsApplicationMixin } = foundry.applications.api;
const { ActorSheetV2 } = foundry.applications.sheets;

/**
 * The group's sheet: how each character is doing, their advancement and what the group has waiting to
 * be given. Controls keep their state on the sheet, so a refresh from another client doesn't lose it.
 */
export default class PartySheet extends HandlebarsApplicationMixin(ActorSheetV2) {
  /** @override */
  static DEFAULT_OPTIONS = {
    classes: ["cypher", "themed", "theme-dark", "frameless", "party-sheet"],
    position: { width: 760, height: "auto" },
    window: { icon: "fa-solid fa-users", resizable: true },
    // Nothing here submits: the sheet's inputs keep their state on the sheet, not on the actor.
    form: { handler: () => {}, submitOnChange: false, closeOnSubmit: false },
    actions: {
      openSheet: PartySheet.#onOpenSheet,
      selectAll: PartySheet.#onSelectAll,
      award: PartySheet.#onAward,
      arcEvent: PartySheet.#onArcEvent,
      addMember: PartySheet.#onAddMember,
      removeMember: PartySheet.#onRemoveMember,
      toggleManage: PartySheet.#onToggleManage,
      gmIntrusion: PartySheet.#onGMIntrusion,
      groupIntrusion: PartySheet.#onGroupIntrusion,
      draw: PartySheet.#onAwardsAction,
      choose: PartySheet.#onAwardsAction,
      addItem: PartySheet.#onAwardsAction,
      reroll: PartySheet.#onAwardsAction,
      discard: PartySheet.#onAwardsAction,
      discardAll: PartySheet.#onAwardsAction,
      give: PartySheet.#onAwardsAction,
      reveal: PartySheet.#onAwardsAction,
      selectAllAwards: PartySheet.#onSelectAllAwards,
      claim: PartySheet.#onClaimsAction,
      done: PartySheet.#onClaimsAction,
      pick: PartySheet.#onClaimsAction,
      roll: PartySheet.#onClaimsAction,
      rollAll: PartySheet.#onClaimsAction,
      withdraw: PartySheet.#onClaimsAction,
      awardAll: PartySheet.#onClaimsAction,
      endAll: PartySheet.#onClaimsAction,
      rollRequest: PartySheet.#onRollRequest,
      placeTokens: PartySheet.#onPlaceTokens,
      editPortrait: PartySheet.#onEditPortrait,
      newDay: PartySheet.#onNewDay
    }
  };

  /** @override */
  static PARTS = {
    header: { template: "systems/cypher/templates/apps/party/header.hbs" },
    party: { template: "systems/cypher/templates/apps/party/party.hbs", scrollable: [".party-scroll"] },
    advancement: {
      template: "systems/cypher/templates/apps/party/advancement.hbs",
      scrollable: [""]
    },
    awards: { template: "systems/cypher/templates/apps/party/awards.hbs", scrollable: [""] }
  };

  /** @override */
  static TABS = {
    primary: {
      tabs: [
        { id: "party", icon: "fa-solid fa-users" },
        { id: "advancement", icon: "fa-solid fa-trophy" },
        { id: "awards", icon: "fa-solid fa-box-open" }
      ],
      initial: "party",
      labelPrefix: "CYPHER.PartySheet.Tab"
    }
  };

  /** The tabs only a GM has. Their parts never render on a player's client. */
  static GM_TABS = ["advancement"];

  /** Ids of the marked characters, shared by the tabs and the roll request. */
  #marked = new Set();

  /** Hooks registered while the sheet is open. */
  #hooks = [];

  /** Whether the Party tab shows the buttons that take a member out. */
  #managing = false;

  /** The Advancement tab. */
  #advancement = new AdvancementTab();

  /** Award rows with the description showing. */
  #openRows = new Set();

  /** The Item Awards tab's hidden rows, GM only. */
  #awards = new AwardsTab(this.#openRows);

  /** The Item Awards tab's revealed rows, for everyone. */
  #claims = new ClaimsTab(this.#openRows);

  /** Claims actions still running. They outlive a refresh, so a double click can't run one twice. */
  #running = new Set();

  /** @override */
  get title() {
    return this.document.name;
  }

  /**
   * The characters listed.
   * @returns {Actor[]}
   */
  get members() {
    const characters = game.actors.filter(actor => actor.type === "character");
    return partyMembers(characters, this.document.system.members);
  }

  /**
   * The characters marked and still listed.
   * @returns {Actor[]}
   */
  get marked() {
    return this.members.filter(actor => this.#marked.has(actor.id));
  }

  /** Unmark whoever is no longer listed. */
  #dropUnlisted() {
    this.#marked = keepListed(
      this.#marked,
      this.members.map(actor => actor.id)
    );
  }

  /** @override */
  _getHeaderControls() {
    const controls = super._getHeaderControls();
    if (game.user.isGM) {
      controls.unshift({
        action: "toggleManage",
        icon: "fa-solid fa-user-pen",
        label: "CYPHER.PartySheet.ManageMembers"
      });
    }
    return controls;
  }

  /**
   * Players only observe the Party, but they claim from it: each control checks what they can do.
   * @override
   */
  _toggleDisabled() {}

  /** @override */
  _configureRenderParts(options) {
    const parts = super._configureRenderParts(options);
    if (!game.user.isGM) for (const id of this.constructor.GM_TABS) delete parts[id];
    return parts;
  }

  /** @override */
  _prepareTabs(group) {
    const tabs = super._prepareTabs(group);
    if (!game.user.isGM) for (const id of this.constructor.GM_TABS) delete tabs[id];
    tabs.awards.count = awardRows(this.document, "claims").length;
    return tabs;
  }

  /** @override */
  async _prepareContext(options) {
    const context = await super._prepareContext(options);
    this.#dropUnlisted();
    context.isGM = game.user.isGM;
    context.markedCount = this.#marked.size;
    context.selectedLabel = this.#selectedLabel();
    return context;
  }

  /**
   * How many characters the toolbar's actions apply to.
   * @returns {string}
   */
  #selectedLabel() {
    const count = this.#marked.size;
    if (!count) return game.i18n.localize("CYPHER.PartySheet.SelectedNone");
    return game.i18n.format("CYPHER.PartySheet.Selected", { count });
  }

  /** @override */
  async _preparePartContext(partId, context, options) {
    context = await super._preparePartContext(partId, context, options);
    if (partId in context.tabs) context.tab = context.tabs[partId];
    if (partId === "party") {
      context.rows = this.members.map(actor =>
        game.user.isGM || actor.isOwner ? this.#row(actor) : this.#reducedRow(actor)
      );
      context.woundBoxes = woundColumnBoxes(context.rows);
      context.managing = this.#managing;
      context.poolHeads = Object.entries(CONFIG.CYPHER.stats).map(([key, label]) => ({
        key,
        label,
        abbr: `CYPHER.PartySheet.PoolAbbr.${key}`
      }));
      context.awards = [1, 2, 3];
      if (game.user.isGM) {
        const characters = game.actors.filter(actor => actor.type === "character");
        context.notMembers = nonMembers(characters, this.document.system.members);
      }
    }
    if (partId === "advancement") Object.assign(context, this.#advancement.prepareContext(this.members));
    if (partId === "awards") {
      Object.assign(context, await this.#claims.prepareContext(this.document, this.members));
      if (game.user.isGM) Object.assign(context, await this.#awards.prepareContext(this.document));
    }
    return context;
  }

  /**
   * A character's row in the Party tab, with the words for what the boxes and pips show.
   * @param {Actor} actor
   * @returns {object}
   */
  #row(actor) {
    const { CYPHER } = CONFIG;
    const t = (key, data) => game.i18n.format(key, data);
    const row = partyRow(
      { system: actor.system, cypherCount: actor.itemTypes.cypher.length },
      {
        stats: Object.keys(CYPHER.stats),
        wounds: Object.keys(CYPHER.wounds),
        recoveries: Object.keys(CYPHER.recoveries)
      }
    );
    const recoveries = row.recoveries.map(recovery => ({
      ...recovery,
      short: `CYPHER.PartySheet.RecoveryShort.${recovery.key}`,
      label: t(`CYPHER.PartySheet.Recovery${recovery.used ? "Used" : "Available"}`, {
        recovery: game.i18n.localize(CYPHER.recoveries[recovery.key])
      })
    }));
    let tag = null;
    if (row.tag?.key === "dead") tag = game.i18n.localize("CYPHER.Sheet.Dead");
    else if (row.tag?.steps > 1) tag = t("CYPHER.PartySheet.HinderedSteps", { steps: row.tag.steps });
    else if (row.tag) tag = game.i18n.localize("CYPHER.PartySheet.Hindered");
    return {
      ...row,
      id: actor.id,
      name: actor.name,
      img: actor.img,
      tier: actor.system.tier,
      players: this.#playerNames(actor),
      playerColor: playerColor(actor),
      selected: this.#marked.has(actor.id),
      tag,
      pools: row.pools.map(pool => ({
        ...pool,
        label: t("CYPHER.PartySheet.PoolLine", {
          pool: game.i18n.localize(CYPHER.stats[pool.key]),
          value: pool.value,
          max: pool.max
        })
      })),
      wounds: row.wounds.map(wound => ({
        ...wound,
        label: t("CYPHER.PartySheet.WoundLine", {
          severity: game.i18n.localize(CYPHER.wounds[wound.key].label),
          value: wound.value,
          max: wound.max
        })
      })),
      recoveries,
      recoveriesLabel: recoveries.map(recovery => recovery.label).join(", ")
    };
  }

  /**
   * What a player sees of someone else's character. This is all that reaches the template: the numbers
   * aren't in the context to begin with, so they can't end up in the DOM.
   * @param {Actor} actor
   * @returns {object}
   */
  #reducedRow(actor) {
    const { system } = actor;
    return {
      id: actor.id,
      name: actor.name,
      img: actor.img,
      tier: system.tier,
      players: this.#playerNames(actor),
      playerColor: playerColor(actor),
      sentence: system.needsCreation ? "" : this.#sentenceText(system.sentence),
      condition: `CYPHER.PartySheet.Condition.${partyCondition(system)}`,
      reduced: true
    };
  }

  /**
   * A character's sentence as plain text.
   * @param {object} sentence
   * @returns {string}
   */
  #sentenceText(sentence) {
    const t = key => game.i18n.localize(key);
    const { intro, words, foci } = sentenceParts(sentence, type => t(`TYPES.Item.${type}`));
    const label = word => (word.and ? `${t("CYPHER.Sheet.And")} ${word.label}` : word.label);
    const middle = words.map(label);
    const end = foci.length ? [t("CYPHER.Sheet.Who"), ...foci.map(label)] : [];
    return [t(intro), ...middle, ...end].join(" ");
  }

  /**
   * @param {Actor} actor
   * @returns {string}  The names of the players who own a character.
   */
  #playerNames(actor) {
    return characterPlayers(actor)
      .map(user => user.name)
      .join(", ");
  }

  /** @override */
  async _onFirstRender(context, options) {
    await super._onFirstRender(context, options);
    const refresh = foundry.utils.debounce(() => this.render(), 50);
    const onActor = actor => {
      if (actor.type === "character") refresh();
    };
    // Any item: besides the cypher count, an item's effects can change a Pool or the cypher limit.
    const onItem = item => {
      if (item.parent?.type === "character") refresh();
    };
    const onEffect = effect => {
      const owner = effect.parent?.parent ?? effect.parent;
      if (owner?.type === "character") refresh();
    };
    const listen = (hooks, handler) => {
      for (const hook of hooks) this.#hooks.push([hook, Hooks.on(hook, handler)]);
    };
    listen(["createActor", "updateActor", "deleteActor"], onActor);
    listen(["createItem", "updateItem", "deleteItem"], onItem);
    listen(["createActiveEffect", "updateActiveEffect", "deleteActiveEffect"], onEffect);
    // A player's colour frames their character's portrait.
    listen(["updateUser"], (_user, changes) => {
      if ("color" in changes || "character" in changes) refresh();
    });
  }

  /** @override */
  async _onRender(context, options) {
    await super._onRender(context, options);
    if (!options.isFirstRender) return;
    this.element.addEventListener("change", event => this.#onChange(event));
    // The toggle event doesn't bubble, so it is caught on the way down.
    this.element.addEventListener(
      "toggle",
      event => {
        if (event.target.matches("details.party-menu")) {
          if (event.target.open) this.#placeMenu(event.target);
          return;
        }
        if (!event.target.matches("details[data-description]")) return;
        const { rowId } = event.target.closest("[data-row-id]").dataset;
        if (event.target.open) this.#openRows.add(rowId);
        else this.#openRows.delete(rowId);
      },
      true
    );
    // A member's portrait and name drag the character, so a drop on the canvas makes its token as core does.
    this.element.addEventListener("dragstart", event => {
      const handle = event.target.closest?.("[data-drag-actor]");
      if (!handle) return;
      const actor = game.actors.get(handle.dataset.dragActor);
      if (!actor) return;
      event.stopPropagation();
      event.dataTransfer.setData("text/plain", JSON.stringify(actor.toDragData()));
    });
    // An open menu closes with a click anywhere else, or with Escape, which would close the sheet.
    this.element.addEventListener("pointerdown", event => this.#closeMenus(event.target));
    this.element.addEventListener("keydown", event => {
      if (event.key !== "Escape" || !this.element.querySelector("details.party-menu[open]")) return;
      event.stopPropagation();
      this.#closeMenus();
    });
    // A menu floats where it opened, so it closes when the list under it scrolls.
    this.element.addEventListener(
      "scroll",
      event => {
        if (!event.target.closest?.(".party-menu-items")) this.#closeMenus();
      },
      true
    );
  }

  /**
   * Float an open menu over the window, so the scrolling list doesn't cut it: below its button, or above
   * it when there is no room below, lined up with the button's right edge for a row's menu.
   * @param {HTMLDetailsElement} menu
   */
  #placeMenu(menu) {
    const items = menu.querySelector(".party-menu-items");
    const button = menu.querySelector("summary").getBoundingClientRect();
    const { width, height } = items.getBoundingClientRect();
    const gap = 2;
    const below = button.bottom + gap + height <= window.innerHeight;
    const left = menu.classList.contains("end") ? button.right - width : button.left;
    items.style.left = `${Math.max(left, 0)}px`;
    items.style.top = `${below ? button.bottom + gap : Math.max(button.top - gap - height, 0)}px`;
  }

  /**
   * A GM adds a character by dropping them on the sheet.
   * @override
   */
  async _onDropActor(event, actor) {
    if (!game.user.isGM) return null;
    if (actor.type !== "character") {
      ui.notifications.warn("CYPHER.PartySheet.NotCharacter", { localize: true });
      return null;
    }
    await this.#attempt(() => addMember(this.document, actor.id));
    return actor;
  }

  /**
   * An Item dropped on the Item Awards tab adds a copy there. Core's copy-on-drop must not run.
   * @override
   */
  async _onDropItem(event, item) {
    if (game.user.isGM && event.target.closest(".awards-panel")) {
      await this.#attempt(() => this.#awards.drop(item, this.document));
    }
    return null;
  }

  /**
   * Close the open menus.
   * @param {HTMLElement} [keep]    An element whose own menu stays open.
   */
  #closeMenus(keep) {
    const own = keep?.closest?.("details.party-menu");
    for (const menu of this.element.querySelectorAll("details.party-menu[open]")) {
      if (menu !== own) menu.open = false;
    }
  }

  /**
   * Run an award write, showing the GM query's refusal as a warning.
   * @param {() => Promise<*>} write
   * @returns {Promise<void>}
   */
  async #attempt(write) {
    try {
      await write();
    } catch (error) {
      console.error(error);
      ui.notifications.warn(error.message, { localize: true });
    }
  }

  /**
   * The controls that hold their state outside the form.
   * @param {Event} event
   */
  #onChange(event) {
    const { target } = event;
    if (target.matches("input[data-select]")) {
      if (target.checked) this.#marked.add(target.dataset.select);
      else this.#marked.delete(target.dataset.select);
      this.#syncSelection();
    } else if (target.matches("input[data-award-select]")) {
      this.#syncAwardSelection(this.#awards.select(target.dataset.awardSelect, target.checked));
    }
  }

  /**
   * Show the hidden rows' marks, the select-all box and the reveal button without a render.
   * @param {number} count  How many are marked.
   */
  #syncAwardSelection(count) {
    const panel = this.element.querySelector(".awards-panel");
    for (const box of panel.querySelectorAll("input[data-award-select]")) {
      box.checked = this.#awards.isSelected(box.dataset.awardSelect);
    }
    panel.querySelector("[data-award-all]").checked = this.#awards.allSelected;
    const reveal = panel.querySelector("[data-reveal]");
    reveal.disabled = !count;
    reveal.querySelector("span").textContent = game.i18n.format("CYPHER.Awards.RevealSelected", { count });
  }

  /**
   * A refresh replaces the menus: keep where the GM is.
   * @override
   */
  _preSyncPartState(partId, newElement, priorElement, state) {
    super._preSyncPartState(partId, newElement, priorElement, state);
    const input = document.activeElement;
    // A player's claim mustn't close the menu the GM is using, or take the keyboard out of it.
    state.menus = [...priorElement.querySelectorAll("details.party-menu[open]")].map(
      menu => menu.dataset.menu
    );
    state.menuFocus = input?.closest?.("details.party-menu")?.dataset.menu;
  }

  /** @override */
  _syncPartState(partId, newElement, priorElement, state) {
    super._syncPartState(partId, newElement, priorElement, state);
    for (const key of state.menus) {
      const menu = newElement.querySelector(`details.party-menu[data-menu="${key}"]`);
      if (!menu) continue;
      menu.open = true;
      if (key === state.menuFocus) menu.querySelector("summary").focus();
    }
  }

  /** @override */
  _onClose(options) {
    super._onClose(options);
    for (const [hook, id] of this.#hooks) Hooks.off(hook, id);
    this.#hooks = [];
    this.#managing = false;
  }

  /** @override */
  changeTab(tab, group, options) {
    super.changeTab(tab, group, options);
    for (const button of this.element.querySelectorAll(".party-bar [data-tab]")) {
      button.setAttribute("aria-selected", String(button.dataset.tab === tab));
    }
  }

  /** Show the selection everywhere without a render, so the focus stays on the box. */
  #syncSelection() {
    for (const box of this.element.querySelectorAll("input[data-select]")) {
      box.checked = this.#marked.has(box.dataset.select);
    }
    const label = this.element.querySelector("[data-marked-count]");
    if (!label) return;
    label.textContent = this.#selectedLabel();
    label.classList.toggle("some", this.#marked.size > 0);
  }

  /**
   * @this {PartySheet}
   * @param {PointerEvent} _event
   * @param {HTMLElement} target
   */
  static #onOpenSheet(_event, target) {
    game.actors.get(target.closest("[data-actor-id]").dataset.actorId)?.sheet.render({ force: true });
  }

  /**
   * Mark every listed character, or none if all are marked.
   * @this {PartySheet}
   */
  static #onSelectAll() {
    const ids = this.members.map(actor => actor.id);
    const all = ids.every(id => this.#marked.has(id));
    this.#marked = all ? new Set() : new Set(ids);
    this.#syncSelection();
  }

  /**
   * Story award to the marked characters.
   * @this {PartySheet}
   * @param {PointerEvent} _event
   * @param {HTMLElement} target
   */
  static async #onAward(_event, target) {
    const actors = this.marked;
    if (!actors.length) return ui.notifications.warn(game.i18n.localize("CYPHER.XPManager.NoneSelected"));
    await CONFIG.Actor.documentClass.awardStoryXP(actors, Number(target.dataset.amount));
  }

  /**
   * @this {PartySheet}
   * @param {PointerEvent} _event
   * @param {HTMLElement} target
   */
  static async #onArcEvent(_event, target) {
    const { actorId } = target.closest("[data-actor-id]").dataset;
    await this.#advancement.arcEvent(
      actorId,
      target.closest("[data-arc-id]").dataset.arcId,
      target.dataset.event
    );
  }

  /**
   * @this {PartySheet}
   * @param {PointerEvent} _event
   * @param {HTMLElement} target
   */
  static async #onAddMember(_event, target) {
    await this.#attempt(() => addMember(this.document, target.dataset.actorId));
  }

  /**
   * @this {PartySheet}
   * @param {PointerEvent} _event
   * @param {HTMLElement} target
   */
  static async #onRemoveMember(_event, target) {
    const { actorId } = target.closest("[data-actor-id]").dataset;
    await this.#attempt(() => removeMember(this.document, actorId));
  }

  /**
   * Show or hide the buttons that take a member out.
   * @this {PartySheet}
   */
  static #onToggleManage() {
    this.#managing = !this.#managing;
    this.render({ parts: ["party"] });
  }

  /**
   * @this {PartySheet}
   * @param {PointerEvent} _event
   * @param {HTMLElement} target
   */
  static async #onGMIntrusion(_event, target) {
    const { actorId } = target.closest("[data-actor-id]").dataset;
    await game.actors.get(actorId)?.gmIntrusion();
  }

  /**
   * A GM intrusion on the whole group (GM p. 15): pick who it affects; each gets 1 XP and shares none.
   * Each picked character gets the usual intrusion card.
   * @this {PartySheet}
   */
  static async #onGroupIntrusion() {
    const members = this.members;
    if (!members.length) return;
    const marked = new Set(this.marked.map(actor => actor.id));
    const content = members
      .map(actor => {
        const checked = !marked.size || marked.has(actor.id) ? "checked" : "";
        const name = foundry.utils.escapeHTML(actor.name);
        return `<label class="checkbox"><input type="checkbox" name="${actor.id}" ${checked} /> ${name}</label>`;
      })
      .join("");
    const picked = await foundry.applications.api.DialogV2.input({
      window: { title: "CYPHER.PartySheet.GroupIntrusion", icon: "fa-solid fa-bolt-lightning" },
      content: `<p class="hint">${game.i18n.localize("CYPHER.PartySheet.GroupIntrusionHint")}</p>${content}`
    });
    if (!picked) return;
    for (const actor of members) {
      if (picked[actor.id]) await actor.gmIntrusion({ group: true });
    }
  }

  /**
   * Run an Item Awards tab action, named by the button. The Party's change refreshes the sheet.
   * @this {PartySheet}
   * @param {PointerEvent} _event
   * @param {HTMLElement} target
   */
  static async #onAwardsAction(_event, target) {
    this.#closeMenus();
    const rowId = target.closest("[data-row-id]")?.dataset.rowId;
    await this.#attempt(() => this.#awards[target.dataset.action](this.document, rowId, this.members));
  }

  /**
   * Mark every hidden award, or none if all are marked.
   * @this {PartySheet}
   */
  static #onSelectAllAwards() {
    this.#syncAwardSelection(this.#awards.selectAll());
  }

  /**
   * Run a claims action, named by the button, once at a time.
   * @this {PartySheet}
   * @param {PointerEvent} _event
   * @param {HTMLElement} target
   */
  static async #onClaimsAction(_event, target) {
    this.#closeMenus();
    const { action, ...data } = target.dataset;
    const rowId = target.closest("[data-row-id]")?.dataset.rowId;
    const key = `${action}.${rowId}`;
    if (this.#running.has(key)) return;
    this.#running.add(key);
    target.disabled = true;
    await this.#attempt(() => this.#claims[action](this.document, rowId, data));
    this.#running.delete(key);
    target.disabled = false;
  }

  /**
   * @this {PartySheet}
   */
  static #onRollRequest() {
    RollRequest.open({ actorUuids: this.marked.map(actor => actor.uuid) });
  }

  /**
   * Place the marked characters' tokens, or every member's when none is marked, in the middle of the viewed
   * scene. Shift skips snapping and Alt hides the tokens.
   * @this {PartySheet}
   * @param {PointerEvent} event
   */
  static async #onPlaceTokens(event) {
    const point = viewCenter();
    if (!point) return ui.notifications.warn("CYPHER.PartySheet.PlaceNoScene", { localize: true });
    const marked = this.marked;
    await this.#attempt(() => placeParty(this.document, point, event, marked.length ? marked : this.members));
  }

  /**
   * Choose the Party's image. The sheet submits nothing, so the choice is saved here.
   * @this {PartySheet}
   */
  static #onEditPortrait() {
    if (!this.document.isOwner) return;
    const { img } = CONFIG.Actor.documentClass.getDefaultArtwork({ type: "party" });
    new foundry.applications.apps.FilePicker.implementation({
      current: this.document._source.img,
      type: "image",
      redirectToRoot: [img],
      document: this.document,
      callback: path => this.document.update({ img: path })
    }).render({ force: true });
  }

  /**
   * Start a new day for every member, each with its own card. Players roll their remaining recoveries first.
   * @this {PartySheet}
   */
  static async #onNewDay() {
    const members = this.members;
    if (!members.length) return;
    const names = game.i18n
      .getListFormatter()
      .format(members.map(actor => foundry.utils.escapeHTML(actor.name)));
    const confirmed = await foundry.applications.api.DialogV2.confirm({
      window: { title: "CYPHER.PartySheet.NewDay", icon: "fa-solid fa-sun" },
      content: `<p>${game.i18n.format("CYPHER.PartySheet.NewDayConfirm", { names })}</p>`
    });
    if (!confirmed) return;
    for (const actor of members) await actor.resetRecoveries();
  }
}
