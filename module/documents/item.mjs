import { CHAT_TEMPLATES } from "../chat/templates.mjs";
import { abilityCostParts } from "../helpers/display.mjs";
import { postItemEffects } from "../chat/effect-cards.mjs";
import { renderArtifactCard } from "../chat/reroll-cards.mjs";
import { parseDepletion, isDepleted } from "../rules/artifact.mjs";
import { isMeleeWeapon, weaponStats } from "../rules/attack.mjs";
import { itemIcon, replacementIcon } from "../rules/item-icons.mjs";
import { SYSTEM_ID, automation } from "../settings.mjs";

/** The item types whose templates a use applies (spec § Using an item). */
const USED_TYPES = new Set(["ability", "cypher", "artifact"]);

const { renderTemplate } = foundry.applications.handlebars;

/**
 * Item document for Cypher. Data lives in the type data models;
 * this class holds behavior shared by every Item type.
 */
export default class CypherItem extends Item {
  /**
   * A specific icon per type, name and data instead of the generic bag.
   * @override
   */
  static getDefaultArtwork(itemData = {}) {
    const img = itemIcon(itemData);
    return img ? { img } : super.getDefaultArtwork(itemData);
  }

  /**
   * Items whose image the system set by itself (Foundry's bag, or one of its icons, current or retired)
   * get the current icon: the one of the compendium entry they came from, else the system's own choice.
   * World items and the items of world actors. Run by the active GM when the world is ready; a chosen
   * image is never replaced, so it does nothing once every icon is current.
   * @returns {Promise<void>}
   */
  static async migrateDefaultIcons() {
    if (!game.user.isActiveGM) return;
    const updatesOf = items =>
      Array.from(items).flatMap(item => {
        const source = item._stats?.compendiumSource ?? item.flags?.core?.sourceId;
        const preferred = source ? fromUuidSync(source)?.img : undefined;
        const img = replacementIcon(item._source, preferred);
        return img ? [{ _id: item.id, img }] : [];
      });
    const world = updatesOf(game.items);
    if (world.length) await Item.implementation.updateDocuments(world);
    for (const actor of game.actors) {
      const embedded = updatesOf(actor.items);
      if (embedded.length) await actor.updateEmbeddedDocuments("Item", embedded);
    }
  }

  /**
   * A creature ability belongs to an NPC (or stands alone in the world or a compendium).
   * @override
   */
  async _preCreate(data, options, user) {
    if ((await super._preCreate(data, options, user)) === false) return false;
    if (this.type === "creatureAbility" && this.parent && this.parent.type !== "npc") {
      ui.notifications.warn("CYPHER.Warning.creatureAbilityNpcOnly", { localize: true });
      return false;
    }
  }

  /**
   * An ability's cost as shown on sheets, e.g. "2+ Speed or Intellect".
   * @returns {{text: string, stat: string}|null} The text, and the Pool key when only one Pool pays it.
   */
  abilityCost() {
    const parts = abilityCostParts(this.system.cost, Object.keys(CONFIG.CYPHER.stats));
    if (!parts) return null;
    const stats = parts.any
      ? game.i18n.localize("CYPHER.Stat.Any")
      : game.i18n
          .getListFormatter({ type: "disjunction" })
          .format(parts.pools.map(stat => game.i18n.localize(CONFIG.CYPHER.stats[stat])));
    // The Pool colour only applies when a single Pool pays the cost.
    return {
      text: `${parts.value}${parts.plus ? "+" : ""} ${stats}`.trim(),
      stat: parts.pools.length === 1 ? parts.pools[0] : ""
    };
  }

  /**
   * Use this item for a task by its owner: roll a skill, use an ability (paying its cost) or attack with a weapon.
   * @param {object} [options]  Task options passed to CypherActor#rollTask.
   * @returns {Promise<Roll|null>}
   */
  async roll(options = {}) {
    const actor = this.actor;
    if (actor?.type !== "character") {
      ui.notifications.warn(game.i18n.localize("CYPHER.Warning.characterOnly"));
      return null;
    }
    const base = { label: this.name, ...this.#taskDefaults() };
    if (!base.stat) {
      ui.notifications.warn(game.i18n.localize("CYPHER.Warning.notRollable"));
      return null;
    }
    const result = await actor.rollTask({ ...base, ...options });
    // The item's templates, once the cost is settled (a cancelled roll applies none). An attack with a
    // weapon artifact is not a use of it: its on-use templates and depletion come with Use artifact, since
    // the book checks depletion on its special uses, never on an ordinary attack (GM's Guide ch. 11).
    if (result && USED_TYPES.has(this.type) && this.type !== "artifact")
      await postItemEffects(this, { messageId: result.messageId ?? null });
    return result;
  }

  /**
   * Use a cypher or an artifact owned by an actor. A cypher is posted to chat and removed from its
   * owner, since cyphers are used up; using one isn't an action, and any roll it affects is made
   * separately. An artifact is posted and rolls its depletion die (see `#useArtifact`). A creature
   * ability is used by its NPC (`CypherActor#useAbility`).
   * @returns {Promise<ChatMessage|ChatMessage[]|null>}
   */
  async use() {
    if (this.type === "artifact" && this.actor) return this.#useArtifact();
    if (this.type === "creatureAbility" && this.actor) return this.actor.useAbility(this);
    if (this.type !== "cypher" || !this.actor) {
      ui.notifications.warn(game.i18n.localize("CYPHER.Warning.notUsable"));
      return null;
    }
    // Use cyphers off: the cypher stays until the card's Remove cypher button.
    const upkeep = automation("useCyphers");
    const message = await ChatMessage.implementation.create({
      speaker: ChatMessage.implementation.getSpeaker({ actor: this.actor }),
      content: await this.cypherCard("CYPHER.Card.UsedCypher", { remove: !upkeep }),
      flags: upkeep ? {} : { [SYSTEM_ID]: { used: { item: this.uuid, removed: false } } }
    });
    // Before the cypher is removed: the card keeps a copy of each template.
    await postItemEffects(this);
    if (upkeep) await this.removeUsed();
    return message;
  }

  /**
   * Show this item in chat: its name, type and description. Nothing is spent or rolled.
   * @param {object} [options]
   * @param {string} [options.action]  Localization key of the card's action line.
   * @returns {Promise<ChatMessage>}
   */
  async toChat({ action = "CYPHER.Card.ItemShown" } = {}) {
    const details = [game.i18n.localize(`TYPES.Item.${this.type}`)];
    if (this.type === "cypher") details.push(game.i18n.localize(this.system.kindLabel));
    if (["cypher", "artifact"].includes(this.type) && this.system.level) {
      details.push(game.i18n.format("CYPHER.Card.Level", { level: this.system.level }));
    }
    const content = await renderTemplate(CHAT_TEMPLATES.item, {
      item: this,
      action,
      details,
      description: await foundry.applications.ux.TextEditor.implementation.enrichHTML(
        this.system.description,
        {
          relativeTo: this,
          secrets: false
        }
      )
    });
    return ChatMessage.implementation.create({
      speaker: ChatMessage.implementation.getSpeaker({ actor: this.actor }),
      content
    });
  }

  /**
   * Ask before using a cypher, then use it. Shared by the sheet's Use cypher button and hotbar macros.
   * @returns {Promise<ChatMessage|null>}
   */
  async confirmUse() {
    const confirmed = await foundry.applications.api.DialogV2.confirm({
      window: { title: "CYPHER.Sheet.UseCypher", icon: "fa-solid fa-wand-sparkles" },
      classes: ["cypher", "themed", "theme-dark"],
      content: `<p>${game.i18n.format(
        automation("useCyphers") ? "CYPHER.Sheet.UseCypherConfirm" : "CYPHER.Sheet.UseCypherConfirmKeep",
        { name: this.name }
      )}</p>`
    });
    return confirmed ? this.use() : null;
  }

  /**
   * Remove a cypher once used: cyphers are used up.
   * @returns {Promise<Item>}
   */
  removeUsed() {
    return this.delete();
  }

  /**
   * The chat card of this cypher.
   * @param {string} action   Localization key of the card's title, with a `name` placeholder.
   * @returns {Promise<string>}
   */
  async cypherCard(action, { remove = false } = {}) {
    const { system } = this;
    const details = [game.i18n.localize(system.kindLabel)];
    details.push(game.i18n.format("CYPHER.Card.Level", { level: system.level }));
    // A manifest cypher is a physical object: using it takes the character's action (p. 267).
    if (system.kind === "manifest") details.push(game.i18n.localize("CYPHER.Card.CostsAction"));
    return renderTemplate(CHAT_TEMPLATES.item, {
      item: this,
      action,
      details,
      remove,
      description: await foundry.applications.ux.TextEditor.implementation.enrichHTML(system.description, {
        relativeTo: this,
        secrets: false
      })
    });
  }

  /**
   * Use an artifact: post the card, then roll its depletion die. A depleted result still works
   * but is the last use, so the artifact is marked `depleted` (never deleted). An "automatic"
   * depletion has no die: this use is the last (GM's Guide p. 130). An empty or unreadable depletion
   * never depletes (INT-19); the item sheet warns about it.
   * @returns {Promise<ChatMessage|null>}
   */
  async #useArtifact() {
    const { system } = this;
    if (system.depleted) {
      ui.notifications.warn(game.i18n.format("CYPHER.Warning.artifactDepleted", { name: this.name }));
      return null;
    }
    const depletion = parseDepletion(system.depletion);
    const pending = depletion.never
      ? null
      : {
          item: this.uuid,
          ...(depletion.automatic
            ? { automatic: true }
            : { die: depletion.die, min: depletion.min, max: depletion.max }),
          dice: [],
          depleted: false,
          rerolls: [],
          pending: true
        };
    // Depletion off: the card offers the depletion roll as a button.
    const rolled = pending && automation("depletion") ? await this.rollDepletion(pending) : null;
    const card = rolled?.card ?? pending;
    const message = await ChatMessage.implementation.create({
      speaker: ChatMessage.implementation.getSpeaker({ actor: this.actor }),
      content: await renderArtifactCard(this, card),
      rolls: rolled?.roll ? [rolled.roll] : [],
      sound: rolled?.roll ? CONFIG.sounds.dice : undefined,
      flags: card ? { [SYSTEM_ID]: { depletion: card } } : {}
    });
    await postItemEffects(this);
    return message;
  }

  /**
   * Roll an artifact's depletion die for a card. A depleted result still works but is the last use,
   * so the artifact is marked `depleted` (never deleted). An automatic depletion rolls nothing.
   * @param {object} card  The `depletion` flag, waiting for its roll.
   * @returns {Promise<{card: object, roll: Roll|null}>}  The card with the roll, and the roll for the message.
   */
  async rollDepletion(card) {
    if (card.automatic) {
      await this.update({ "system.depleted": true });
      return { card: { ...card, depleted: true, pending: false }, roll: null };
    }
    const roll = await new Roll(card.die).evaluate();
    const depleted = isDepleted(roll.total, card);
    if (depleted) await this.update({ "system.depleted": true });
    return { card: { ...card, dice: [roll.total], depleted, pending: false }, roll };
  }

  /**
   * Task options implied by this item's type.
   * @returns {object}
   */
  #taskDefaults() {
    const { system } = this;
    switch (this.type) {
      case "skill": {
        const stat = system.stat || "might";
        return { stat, skill: this.id, context: { kind: "skill", stat, skillName: this.name } };
      }
      case "ability": {
        const stat = system.cost.pools.first() ?? "might";
        const { enabled, damage, area, ignoreArmor } = system.attack;
        const context = { kind: "ability", stat, itemName: this.name, itemId: this.id };
        if (enabled) Object.assign(context, { attack: true, noDamage: damage === null });
        return {
          stat,
          abilityCost: system.cost.value,
          // A "+" after the cost: Effort can go to the ability's own options (p. 46).
          abilityOptions: system.cost.plus,
          // A First or Last action ability says so in the dialog (pp. 298–299); the tracker marks it.
          timing: system.activation,
          context,
          ...(enabled
            ? {
                attack: true,
                damage,
                // The ability's number is a start: another mode, a tier or a foe may change it.
                damageField: damage !== null,
                rules: this.actor.rulesFor({ abilityAttack: { area, ignoreArmor }, context })
              }
            : {})
        };
      }
      case "weapon":
      case "artifact": {
        // A weapon, or an artifact with a weapon block; a plain artifact is used, not rolled. A depleted
        // weapon artifact still attacks as a normal weapon: only its powers and effects are spent.
        const weapon = weaponStats(this);
        if (!weapon) return {};
        // Melee attacks can use Might or Speed (the dialog's stat selector lets the player switch);
        // ranged attacks are almost always Speed.
        const melee = isMeleeWeapon(weapon);
        const stat = melee ? "might" : "speed";
        return {
          stat,
          attack: true,
          damage: weapon.effectiveDamage,
          rules: this.actor.rulesFor({
            stat,
            weapon: this,
            context: {
              kind: "attack",
              stat,
              melee,
              weight: weapon.weight,
              families: [...weapon.families],
              itemName: this.name,
              itemId: this.id
            }
          })
        };
      }
      default:
        return {};
    }
  }
}
