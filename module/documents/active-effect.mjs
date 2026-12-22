import { CHAT_TEMPLATES } from "../chat/templates.mjs";
import { effectState, suppressionReason } from "../rules/effects.mjs";

const { renderTemplate } = foundry.applications.handlebars;

/**
 * Active Effect document for Cypher. A passive effect of an item (`transfer: true`) only reaches its
 * owner while the item is in use: equipped, not depleted, not a broken shield.
 */
export default class CypherActiveEffect extends ActiveEffect {
  /**
   * Why the item holding this passive effect keeps it from its owner, if it does.
   * @type {"unequipped"|"broken"|"depleted"|null}
   */
  get suppressionReason() {
    const item = this.parent;
    if (item?.documentName !== "Item" || !this.transfer) return null;
    return suppressionReason(item);
  }

  /**
   * Core's own reasons (an ended duration) keep suppressing.
   * @override
   */
  get isSuppressed() {
    return super.isSuppressed || !!this.suppressionReason;
  }

  /**
   * Whether the effect is listed as active, and the reason when it is not.
   * @type {{active: boolean, reason: string|null}}
   */
  get listState() {
    return effectState({
      disabled: this.disabled,
      reason: this.suppressionReason,
      expired: !!this.duration.expired
    });
  }

  /**
   * Where the effect comes from, for its row: the item that holds it, or the document its origin names
   * (`flags.cypher.sourceName` once that document is gone). Empty for an effect made on the actor.
   * @type {string}
   */
  get sourceLabel() {
    const item = this.parent?.documentName === "Item" ? this.parent : null;
    if (item) {
      const type = game.i18n.localize(CONFIG.Item.typeLabels[item.type]);
      return item.name === this.name ? type : `${item.name} (${type})`;
    }
    if (!this.origin) return "";
    let name;
    try {
      name = foundry.utils.fromUuidSync(this.origin)?.name;
    } catch {
      name = null;
    }
    return name ?? this.getFlag("cypher", "sourceName") ?? "";
  }

  /**
   * When the effect ends, for its row: the recovery that ends it, core's own duration, or "while
   * equipped" for a passive effect of an item that can be unequipped. Empty when it has no end.
   * @type {string}
   */
  get endLabel() {
    const { expiry } = this.duration;
    const recovery = Object.values(CONFIG.CYPHER.recoveryExpiry).find(entry => entry.event === expiry);
    if (recovery) return game.i18n.localize(`${recovery.label}Until`);
    if (this.isTemporary) return this.duration.label ?? "";
    const item = this.parent?.documentName === "Item" ? this.parent : null;
    if (item && this.transfer && "equipped" in item.system)
      return game.i18n.localize("CYPHER.Effect.WhileEquipped");
    return "";
  }

  /**
   * Show this effect in chat: its name, where it comes from, when it ends and its description.
   * @returns {Promise<ChatMessage>}
   */
  async toChat() {
    const actor = this.target?.documentName === "Actor" ? this.target : (this.parent?.actor ?? null);
    const content = await renderTemplate(CHAT_TEMPLATES.item, {
      item: this,
      action: "CYPHER.Card.ItemShown",
      details: [game.i18n.localize("DOCUMENT.ActiveEffect"), this.sourceLabel, this.endLabel].filter(Boolean),
      description: await foundry.applications.ux.TextEditor.implementation.enrichHTML(this.description, {
        relativeTo: this,
        secrets: false
      })
    });
    return ChatMessage.implementation.create({
      speaker: ChatMessage.implementation.getSpeaker({ actor }),
      content
    });
  }
}
