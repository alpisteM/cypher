import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import {
  SHEET_CONTRACT,
  missingFromTemplates,
  offeredActions
} from "../module/applications/sheets/contract.mjs";
import { installFoundry } from "./helpers/foundry.mjs";

const ROOT = path.resolve(import.meta.dirname, "..");
const TEMPLATES = path.join(ROOT, "templates");

/** The text of every template in some folders or files of `templates/`. */
const read = (...places) =>
  places.flatMap(place => {
    const full = path.join(TEMPLATES, place);
    if (place.endsWith(".hbs")) return [readFileSync(full, "utf8")];
    return readdirSync(full, { recursive: true })
      .filter(file => file.endsWith(".hbs"))
      .map(file => readFileSync(path.join(full, file), "utf8"));
  });

const CLASSIC = {
  character: read("actor/character"),
  npc: read("actor/npc", "actor/character/effects.hbs", "actor/character/effect-add.hbs"),
  vehicle: read("actor/vehicle"),
  party: read("apps/party"),
  item: read("item", "actor/character/effect-add.hbs")
};

/** Actions Foundry handles on every sheet. */
const CORE = ["editImage", "tab"];

/** Every option a class and its parents set, as core gathers them. */
function optionsOf(cls) {
  const all = [];
  for (let at = cls; at; at = Object.getPrototypeOf(at)) {
    if (Object.hasOwn(at, "DEFAULT_OPTIONS")) all.push(at.DEFAULT_OPTIONS);
  }
  return all;
}

const actionsOf = cls => new Set(optionsOf(cls).flatMap(options => Object.keys(options.actions ?? {})));

let sheets;
beforeAll(async () => {
  installFoundry();
  sheets = await import("../module/applications/sheets/_module.mjs");
});

const names = {
  character: "CharacterSheet",
  npc: "NPCSheet",
  vehicle: "VehicleSheet",
  party: "PartySheet",
  item: "ItemSheet"
};
const classicName = sheet => (sheet === "item" ? "CypherItemSheet" : names[sheet]);

describe("offeredActions", () => {
  it("reads plain actions, partial parameters and expressions", () => {
    const text = `<button data-action="rally"></button>
      {{> "icon.hbs" action="useCypher" label="x"}}
      {{> "icon.hbs"
        action=(ifThen item.attack "rollItem" "useArtifact")}}
      {{#if (eq action "ghost")}}{{/if}}`;
    expect([...offeredActions(text)].sort()).toEqual(["rally", "rollItem", "useArtifact", "useCypher"]);
  });
});

describe("missingFromTemplates", () => {
  it("names the actions and hooks a set leaves out", () => {
    const missing = missingFromTemplates("vehicle", ['<details data-fold="x">'], {
      elsewhere: ["toggleMode"]
    });
    expect(missing.actions).toContain("stepLost");
    expect(missing.actions).not.toContain("toggleMode");
    expect(missing.hooks).toEqual(["data-argument"]);
  });
});

describe("a user with limited permission", () => {
  const parts = { header: 1, limited: 2 };
  const split = (limited, given = parts) =>
    sheets.base.ActorSheet.prototype._splitLimited.call({ document: { limited } }, given);

  it("gets the limited part alone, and nothing from a set that has none", () => {
    expect(split(true)).toEqual({ limited: 2 });
    expect(split(true, { header: 1 })).toEqual({});
    expect(split(false)).toEqual({ header: 1 });
  });
});

describe("the effect editor", () => {
  it("has a base with no CSS class, window or size, and Classic is a view on it", () => {
    const { EffectConfig } = sheets.base;
    expect(Object.hasOwn(EffectConfig, "DEFAULT_OPTIONS")).toBe(false);
    expect(EffectConfig.PARTS).toHaveProperty("changes");
    expect(sheets.CypherActiveEffectConfig.prototype).toBeInstanceOf(EffectConfig);
  });
});

describe("the vehicle's parts", () => {
  it("can be damaged in Classic, each from its own button", () => {
    expect(offeredActions(CLASSIC.vehicle.join("\n"))).toContain("damagePart");
  });

  it("are sent only in Edit mode: the array is saved whole, and Play mode disables name and level", () => {
    const body = readFileSync(path.join(TEMPLATES, "actor/vehicle/parts.hbs"), "utf8");
    const editing = [...body.matchAll(/\{\{#unless @root\.locked\}\}([\s\S]*?)\{\{\/unless\}\}/g)]
      .map(([, inside]) => inside)
      .join("");
    const hidden = /<input type="hidden" name="system\.parts/g;
    expect(body.match(hidden)).toHaveLength(4);
    expect(editing.match(hidden)).toHaveLength(4);
  });
});

describe("a user who can only view the document", () => {
  it("can use the buttons that only show, while every other one stays disabled", async () => {
    const { default: BaseSheetMixin } = await import("../module/applications/sheets/base/sheet-mixin.mjs");
    const showing = [
      'button[role="tab"]',
      "button[data-group-by]",
      'button[data-action="toggleDescription"]',
      'button[data-action="openGrant"]',
      'button[data-action="toggleFlowchart"]'
    ];
    const buttons = Object.fromEntries([...showing, "other"].map(name => [name, { disabled: false }]));
    class Core {
      element = {
        querySelectorAll: selector => selector.split(", ").map(name => buttons[name])
      };
      _toggleDisabled(disabled) {
        for (const button of Object.values(buttons)) button.disabled = disabled;
      }
    }
    new (BaseSheetMixin(Core))()._toggleDisabled(true);
    expect(Object.keys(buttons).filter(name => buttons[name].disabled)).toEqual(["other"]);
  });
});

describe.each(Object.keys(SHEET_CONTRACT))("the %s sheet", sheet => {
  const { actions, optional, optionalHooks = {}, hooks, sections } = SHEET_CONTRACT[sheet];

  it("offers in Classic every action and hook of the contract", () => {
    // Classic's mode toggle is on the window's frame, made in code.
    expect(missingFromTemplates(sheet, CLASSIC[sheet], { elsewhere: ["toggleMode"] })).toEqual({
      actions: [],
      hooks: []
    });
  });

  it("has no hook both required and optional", () => {
    expect(Object.keys(optionalHooks).filter(hook => hook in hooks)).toEqual([]);
  });

  it("offers in Classic nothing the contract doesn't list", () => {
    const listed = new Set([...Object.keys(actions), ...Object.keys(optional), ...CORE]);
    const offered = [...CLASSIC[sheet].flatMap(text => [...offeredActions(text)])];
    expect(offered.filter(action => !listed.has(action))).toEqual([]);
  });

  it("handles in its base exactly the actions of the contract", () => {
    const listed = [...Object.keys(actions), ...Object.keys(optional)].filter(a => !CORE.includes(a));
    expect([...actionsOf(sheets.base[names[sheet]])].sort()).toEqual(listed.sort());
  });

  it("has a base with no look: no CSS class, window, size, template or tab", () => {
    const base = sheets.base[names[sheet]];
    for (const options of optionsOf(base)) {
      expect(options.classes).toBeUndefined();
      expect(options.window).toBeUndefined();
      expect(options.position).toBeUndefined();
    }
    for (const key of ["PARTS", "TABS"]) expect(base[key], key).toBeUndefined();
    const source = readFileSync(
      path.join(ROOT, "module/applications/sheets/base", `${sheet}-sheet.mjs`),
      "utf8"
    );
    // Dialogs are the system's own windows; the sheet's element is searched by attributes only.
    expect(source).not.toMatch(/this\.element\s*\.querySelector(All)?\(\s*["'`][^"'`]*\.[a-z]/);
  });

  it("is a view on its base in Classic, with a part for every section", () => {
    const classic = sheets[classicName(sheet)];
    expect(classic.prototype).toBeInstanceOf(sheets.base[names[sheet]]);
    for (const section of Object.keys(sections)) expect(classic.PARTS).toHaveProperty(section);
  });
});
