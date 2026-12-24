import { ModeToggleMixin } from "../../helpers/mode-toggle.mjs";
import BaseVehicleSheet from "./base/vehicle-sheet.mjs";
import { ACTOR_WINDOW, CLASSES, TEMPLATES } from "./classic.mjs";

/**
 * Classic vehicle sheet: a band with the name and level, a quick damage box, then the parts grouped by kind.
 */
export default class VehicleSheet extends ModeToggleMixin(BaseVehicleSheet) {
  /** @override */
  static DEFAULT_OPTIONS = {
    classes: [...CLASSES, "actor", "vehicle"],
    position: { width: 500, height: 600 },
    window: ACTOR_WINDOW
  };

  /** @override */
  static PARTS = {
    header: { template: `${TEMPLATES}/actor/vehicle/header.hbs` },
    body: { template: `${TEMPLATES}/actor/vehicle/body.hbs`, scrollable: [""] },
    limited: { template: `${TEMPLATES}/actor/vehicle/limited.hbs`, scrollable: [""] }
  };
}
