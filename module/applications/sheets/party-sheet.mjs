import { ModeToggleMixin } from "../../helpers/mode-toggle.mjs";
import BasePartySheet from "./base/party-sheet.mjs";
import { CLASSES, TEMPLATES } from "./classic.mjs";

const FOLDER = `${TEMPLATES}/apps/party`;

/**
 * Classic Party sheet: a bar with the group's name and tabs, then one tab at a time.
 */
export default class PartySheet extends ModeToggleMixin(BasePartySheet) {
  /** @override */
  static DEFAULT_OPTIONS = {
    classes: [...CLASSES, "party-sheet"],
    position: { width: 760, height: "auto" },
    window: { icon: "fa-solid fa-users", resizable: true }
  };

  /** @override */
  static PARTS = {
    header: { template: `${FOLDER}/header.hbs` },
    party: { template: `${FOLDER}/party.hbs`, scrollable: [".party-scroll"] },
    advancement: { template: `${FOLDER}/advancement.hbs`, scrollable: [""] },
    awards: { template: `${FOLDER}/awards.hbs`, scrollable: [""] }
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
}
