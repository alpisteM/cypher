import { existsSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  ARMOR_ICONS,
  FAMILY_ICONS,
  NAME_ICONS,
  NAME_WORDS_PT,
  NONPHYSICAL_CYPHER_ICON,
  RETIRED_ICONS,
  RANGED_WEAPON_ICON,
  TYPE_ICONS,
  DEFAULT_ITEM_ICON,
  allItemIcons,
  iconForName,
  itemIcon,
  replacementIcon
} from "../module/rules/item-icons.mjs";

describe("itemIcon", () => {
  it("falls back to the type icon", () => {
    expect(itemIcon({ type: "skill", name: "Climbing" })).toBe(TYPE_ICONS.skill);
    expect(itemIcon({ type: "equipment", name: "Infiltrator" })).toBe(TYPE_ICONS.equipment);
  });

  it("returns null for an unknown type", () => {
    expect(itemIcon({ type: "unknown" })).toBeNull();
    expect(itemIcon()).toBeNull();
  });

  it("gives every ability the same icon, whatever Pool pays it", () => {
    expect(itemIcon({ type: "ability", system: { cost: { pools: ["speed"] } } })).toBe(TYPE_ICONS.ability);
    expect(itemIcon({ type: "ability", system: { cost: { pools: ["might", "intellect"] } } })).toBe(
      TYPE_ICONS.ability
    );
  });

  it("does not pick an ability icon from its name", () => {
    expect(itemIcon({ type: "ability", name: "Sword Strike" })).toBe(TYPE_ICONS.ability);
  });

  it("picks a weapon by name, then family, then range", () => {
    expect(iconForName("Heavy blaster rifle")).toBe(
      itemIcon({ type: "weapon", name: "Light blaster pistol" })
    );
    expect(itemIcon({ type: "weapon", name: "Odd thing", system: { families: ["knife"] } })).toBe(
      FAMILY_ICONS.knife
    );
    expect(itemIcon({ type: "weapon", name: "Odd thing", system: { range: "long" } })).toBe(
      RANGED_WEAPON_ICON
    );
    expect(itemIcon({ type: "weapon", name: "Odd thing", system: { range: "immediate" } })).toBe(
      TYPE_ICONS.weapon
    );
  });

  it("matches compounds and plurals, not word fragments", () => {
    expect(iconForName("Battleaxe")).toBe(FAMILY_ICONS.axe);
    expect(iconForName("Handaxe")).toBe(FAMILY_ICONS.axe);
    expect(iconForName("Arrows (12)")).toBe(iconForName("Bullets (50)"));
    expect(iconForName("Holographic suite")).toBeNull();
  });

  it("prefers tools over bags", () => {
    expect(iconForName("Bag of light tools")).not.toBe(iconForName("Backpack"));
  });

  it("knows Portuguese names, with or without accents, in plural too", () => {
    for (const [pt, en] of [
      ["Espada longa", "Longsword"],
      ["Machadinha", "Handaxe"],
      ["Virotes de besta (12)", "Crossbow bolts (12)"],
      ["Besta pesada", "Heavy crossbow"],
      ["Canhões", "Cannon"],
      ["Pao", "Bread"],
      ["Rações de viagem", "Rations"],
      ["Bolsa de ferramentas leves", "Bag of light tools"],
      ["Saco de dormir", "Sleeping bag"],
      ["Óculos de proteção", "Goggles"]
    ]) {
      expect(iconForName(en), en).not.toBeNull();
      expect(iconForName(pt), pt).toBe(iconForName(en));
    }
  });

  it("matches whole Portuguese words only", () => {
    expect(iconForName("Barco pequeno")).toBe(iconForName("Small boat"));
    expect(iconForName("Escapamento")).toBeNull();
  });

  it("takes every Portuguese icon from an English keyword", () => {
    const keywords = NAME_ICONS.flatMap(([words]) => words);
    expect(NAME_WORDS_PT.map(([, keyword]) => keyword).filter(k => !keywords.includes(k))).toEqual([]);
  });

  it("uses armor weight and cypher kind", () => {
    expect(itemIcon({ type: "armor", name: "Mystery", system: { weight: "medium" } })).toBe(
      ARMOR_ICONS.medium
    );
    expect(itemIcon({ type: "cypher", name: "Bleed", system: { kind: "subtle" } })).toBe(
      NONPHYSICAL_CYPHER_ICON
    );
    expect(itemIcon({ type: "cypher", name: "Bleed", system: { kind: "manifest" } })).toBe(TYPE_ICONS.cypher);
  });
});

// Only on a machine with Foundry installed (FOUNDRY_PATH or a default Windows folder); skipped in CI.
const FOUNDRY_PUBLIC =
  [
    process.env.FOUNDRY_PATH,
    process.env.LOCALAPPDATA &&
      path.join(process.env.LOCALAPPDATA, "Programs/Foundry Virtual Tabletop/resources/app"),
    "C:/Program Files/Foundry Virtual Tabletop/resources/app"
  ]
    .filter(Boolean)
    .map(app => path.join(app, "public"))
    .find(p => existsSync(p)) ?? "";
describe.skipIf(!existsSync(FOUNDRY_PUBLIC))("icon files", () => {
  it("exist in the core icon library", () => {
    const missing = [...new Set(allItemIcons())].filter(icon => !existsSync(path.join(FOUNDRY_PUBLIC, icon)));
    expect(missing).toEqual([]);
  });
});

describe("replacementIcon", () => {
  it("replaces Foundry's default bag, or a missing image", () => {
    expect(replacementIcon({ img: DEFAULT_ITEM_ICON, type: "skill" })).toBe(TYPE_ICONS.skill);
    expect(replacementIcon({ type: "skill" })).toBe(TYPE_ICONS.skill);
  });

  it("keeps a chosen image", () => {
    expect(replacementIcon({ img: "worlds/x/my-sword.png", type: "weapon", name: "Sword" })).toBeNull();
  });

  it("replaces an icon the system gave out before, current or retired", () => {
    expect(replacementIcon({ img: RETIRED_ICONS[0], type: "type" })).toBe(TYPE_ICONS.type);
    expect(replacementIcon({ img: TYPE_ICONS.skill, type: "skill" })).toBeNull();
  });

  it("prefers the icon of the compendium entry", () => {
    const fromPack = "icons/skills/trades/mining-pickaxe-iron-blue.webp";
    expect(replacementIcon({ img: TYPE_ICONS.skill, type: "skill" }, fromPack)).toBe(fromPack);
    expect(replacementIcon({ img: "worlds/x/mine.png", type: "skill" }, fromPack)).toBeNull();
  });

  it("leaves unknown types alone", () => {
    expect(replacementIcon({ img: DEFAULT_ITEM_ICON, type: "unknown" })).toBeNull();
  });
});
