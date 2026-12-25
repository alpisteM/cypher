import { readdirSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  ARMOR_ICONS,
  FAMILY_ICONS,
  NAME_ICONS,
  NAME_WORDS_PT,
  NONPHYSICAL_CYPHER_ICON,
  POOL_ICONS,
  REPLACED_ICONS,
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

  it("gives an ability the icon of the one Pool that pays it", () => {
    const icon = pools => itemIcon({ type: "ability", system: { cost: { pools } } });
    expect(icon(["speed"])).toBe(POOL_ICONS.speed);
    expect(icon(new Set(["might"]))).toBe(POOL_ICONS.might);
    expect(icon(["might", "intellect"])).toBe(TYPE_ICONS.ability);
    expect(icon([])).toBe(TYPE_ICONS.ability);
  });

  it("picks a skill's icon from its name, in English or Portuguese", () => {
    const icon = name => path.basename(itemIcon({ type: "skill", name }));
    expect(icon("Initiative")).toBe("hourglass.svg");
    expect(icon("Percepção")).toBe("eye.svg");
    expect(icon("Attacking with axes")).toBe("swords.svg");
    expect(icon("Piloting spacecraft")).toBe("spaceship.svg");
    expect(icon("Healings")).toBe("skill.svg");
    expect(icon("Juggling")).toBe("skill.svg");
  });

  it("gives a skill that had the generic book the icon of its name", () => {
    const skill = { type: "skill", name: "Athletics", img: TYPE_ICONS.skill };
    const now = replacementIcon(skill);
    expect(path.basename(now)).toBe("dumbbell.svg");
    expect(replacementIcon({ ...skill, img: now })).toBeNull();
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
    expect(iconForName("Arrows (12)")).toBe(iconForName("Crossbow bolts (12)"));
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
      ["Nave pequena", "Small spaceship"],
      ["Cão de guarda", "Guard dog"],
      ["Ampulheta", "Hourglass"],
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

describe("icon files", () => {
  const folder = path.join(import.meta.dirname, "../assets/icons/items");
  const named = [...new Set(allItemIcons())].map(icon => path.basename(icon)).sort();

  it("are all in the system", () => {
    const files = readdirSync(folder);
    expect(named.filter(name => !files.includes(name))).toEqual([]);
  });

  it("replace the old ones by an icon that is given out", () => {
    const icons = allItemIcons();
    expect(Object.values(REPLACED_ICONS).filter(icon => !icons.includes(icon))).toEqual([]);
    expect(RETIRED_ICONS.filter(icon => icons.includes(icon))).toEqual([]);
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
    expect(replacementIcon({ img: RETIRED_ICONS.at(-1), type: "type" })).toBe(TYPE_ICONS.type);
    expect(replacementIcon({ img: TYPE_ICONS.skill, type: "skill" })).toBeNull();
  });

  it("prefers the icon of the compendium entry", () => {
    const fromPack = "icons/skills/trades/mining-pickaxe-iron-blue.webp";
    expect(replacementIcon({ img: TYPE_ICONS.skill, type: "skill" }, fromPack)).toBe(fromPack);
    expect(replacementIcon({ img: "worlds/x/mine.png", type: "skill" }, fromPack)).toBeNull();
  });

  it("never goes back to an old icon of a compendium", () => {
    const bolt = "icons/commodities/treasure/brooch-lightning-gold.webp";
    const ability = { type: "ability", system: { cost: { pools: ["might"] } } };
    expect(replacementIcon({ ...ability, img: bolt }, bolt)).toBe(POOL_ICONS.might);
    expect(replacementIcon({ ...ability, img: POOL_ICONS.might }, bolt)).toBeNull();
  });

  it("keeps the subject of an icon a compendium picked, and settles there", () => {
    const car = "icons/environment/vehicles/car-automobile-classic.webp";
    const driving = { type: "skill", name: "Driving" };
    const now = replacementIcon({ ...driving, img: car }, car);
    expect(now).toBe(REPLACED_ICONS[car]);
    expect(replacementIcon({ ...driving, img: now }, car)).toBeNull();
    expect(replacementIcon({ ...driving, img: now })).toBeNull();
  });

  it("takes the own icon of the compendium entry in place of the Foundry one it had", () => {
    const old = "icons/magic/time/hourglass-tilted-glowing-gold.webp";
    const own = "systems/cypher/assets/icons/items/hourglass.svg";
    expect(replacementIcon({ img: old, type: "skill", name: "Initiative" }, own)).toBe(own);
    expect(replacementIcon({ img: old, type: "skill", name: "Initiative" }, old)).toBeNull();
    expect(replacementIcon({ img: old, type: "skill", name: "Initiative" })).toBeNull();
  });

  it("keeps one of the system's icons chosen by hand", () => {
    expect(replacementIcon({ img: FAMILY_ICONS.axe, type: "artifact", name: "Relic" })).toBeNull();
  });

  it("leaves unknown types alone", () => {
    expect(replacementIcon({ img: DEFAULT_ITEM_ICON, type: "unknown" })).toBeNull();
  });
});
