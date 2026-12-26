import { readdirSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  ACTOR_ICONS,
  ARMOR_ICONS,
  FAMILY_ICONS,
  NAME_ICONS,
  NAME_WORDS_PT,
  NONPHYSICAL_CYPHER_ICON,
  REPLACED_ICONS,
  RETIRED_ICONS,
  RANGED_WEAPON_ICON,
  TYPE_ICONS,
  DEFAULT_ITEM_ICON,
  allItemIcons,
  iconForName,
  itemIcon,
  replacementActorIcon,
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

  it("gives every ability, skill and artifact the icon of its type", () => {
    const ability = { type: "ability", name: "Sword Strike", system: { cost: { pools: ["speed"] } } };
    expect(itemIcon(ability)).toBe(TYPE_ICONS.ability);
    expect(itemIcon({ type: "skill", name: "Initiative" })).toBe(TYPE_ICONS.skill);
    expect(itemIcon({ type: "artifact", name: "Shock blade" })).toBe(TYPE_ICONS.artifact);
  });

  it("picks a weapon by name, then family, then range", () => {
    expect(iconForName("Heavy blaster pistol")).toBe(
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

describe("weapon names", () => {
  const icon = name => path.basename(iconForName(name) ?? "", ".svg");

  it("tells a dagger, a rapier and a spear from a knife and a sword", () => {
    expect(["Dagger", "Hunting knife", "Rapier", "Broadsword", "Spear", "Halberd"].map(icon)).toEqual([
      "dagger",
      "knife",
      "rapier",
      "weapon",
      "spear",
      "spear"
    ]);
    expect(["Adaga", "Faca", "Rapieira", "Espada", "Lança"].map(icon)).toEqual([
      "dagger",
      "knife",
      "rapier",
      "weapon",
      "spear"
    ]);
  });

  it("tells an energy weapon and its ammunition from the ordinary ones", () => {
    expect(["Heavy blaster rifle", "Light blaster pistol", "Heavy rifle"].map(icon)).toEqual([
      "blaster-rifle",
      "blaster",
      "rifle"
    ]);
    expect(["Energy pack (50)", "Needles (50)", "Needler", "Bullets (50)"].map(icon)).toEqual([
      "energy-pack",
      "needles",
      "blaster",
      "ammo"
    ]);
    expect(["Rifle blaster pesado", "Bateria de energia", "Agulhas", "Balas"].map(icon)).toEqual([
      "blaster-rifle",
      "energy-pack",
      "needles",
      "ammo"
    ]);
  });

  it("tells what is worn apart", () => {
    expect(
      ["Leather jacket", "Straightjacket", "Spandex costume", "Vacuum suit", "Battlesuit"].map(icon)
    ).toEqual(["jacket", "suit", "suit", "sealed-suit", "sealed-suit"]);
    expect(
      ["Kevlar vest", "Lightweight body armor", "Full plate armor", "Disguise kit", "Spyglass"].map(icon)
    ).toEqual(["vest", "vest", "armor", "disguise", "spyglass"]);
    expect(
      ["Jaqueta de couro", "Traje de vácuo", "Colete de kevlar", "Kit de disfarce", "Luneta"].map(icon)
    ).toEqual(["jacket", "sealed-suit", "vest", "disguise", "spyglass"]);
  });

  it("tells gear apart", () => {
    const gear = {
      computer: ["Computer/Laptop", "Wrist computer", "Computador/Notebook"],
      book: ["Blank book", "Livro em branco"],
      device: ["Smartphone", "Portable scanner", "Comunicador"],
      flashlight: ["Crank flashlight", "Lanterna de manivela"],
      torch: ["Torch (3)", "Tinderbox", "Fósforos (10)"],
      lantern: ["Electric lantern", "Candle", "Lampião elétrico"],
      medicine: ["Stim", "Nanodoctor", "Antiradiation pill (5)", "Nanomédico"],
      medkit: ["First aid kit", "Scavenged doctor's bag", "Kit médico de campo"],
      handcuffs: ["Handcuffs", "Restraints", "Algemas"],
      lock: ["Lockpicks", "Cadeado com chaves"],
      jetpack: ["Jetpack"],
      spaceship: ["Small spaceship"]
    };
    for (const [key, names] of Object.entries(gear)) expect(names.map(icon)).toEqual(names.map(() => key));
  });

  it("tells binoculars from goggles", () => {
    expect(["Binoculars", "Binóculos", "Nightvision goggles"].map(icon)).toEqual([
      "binoculars",
      "binoculars",
      "goggles"
    ]);
  });

  it("keeps a launcher apart from a spear in Portuguese", () => {
    expect(["Lançador de granadas", "Lança-foguetes"].map(icon)).toEqual(["grenade", "cannon"]);
  });
});

describe("icon files", () => {
  const folder = path.join(import.meta.dirname, "../assets/icons/items");
  const named = [...new Set([...allItemIcons(), ...Object.values(ACTOR_ICONS)])]
    .map(icon => path.basename(icon))
    .sort();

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

describe("replacementActorIcon", () => {
  it("replaces Foundry's generic figure by the icon of the actor's type", () => {
    for (const type of ["character", "npc", "vehicle"]) {
      expect(replacementActorIcon(type, "icons/svg/mystery-man.svg")).toBe(ACTOR_ICONS[type]);
    }
    expect(replacementActorIcon("vehicle", "icons/svg/wing.svg")).toBe(ACTOR_ICONS.vehicle);
  });

  it("keeps a chosen image, the system's own, and a type with no icon here", () => {
    expect(replacementActorIcon("character", "worlds/mine/kira.webp")).toBeNull();
    expect(replacementActorIcon("npc", "icons/svg/wing.svg")).toBeNull();
    expect(replacementActorIcon("npc", ACTOR_ICONS.npc)).toBeNull();
    expect(replacementActorIcon("party", "icons/svg/mystery-man.svg")).toBeNull();
    expect(replacementActorIcon(undefined, "icons/svg/mystery-man.svg")).toBeNull();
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
    expect(replacementIcon({ ...ability, img: bolt }, bolt)).toBe(TYPE_ICONS.ability);
    expect(replacementIcon({ ...ability, img: TYPE_ICONS.ability }, bolt)).toBeNull();
  });

  it("keeps the subject of an icon a compendium picked, and settles there", () => {
    const car = "icons/environment/vehicles/car-automobile-classic.webp";
    const driving = { type: "focus", name: "Drives" };
    const now = replacementIcon({ ...driving, img: car }, car);
    expect(now).toBe(REPLACED_ICONS[car]);
    expect(replacementIcon({ ...driving, img: now }, car)).toBeNull();
    expect(replacementIcon({ ...driving, img: now })).toBeNull();
  });

  it("gives an ability, skill or artifact its one icon, whatever Foundry icon it had", () => {
    const img = "icons/environment/vehicles/car-automobile-classic.webp";
    for (const type of ["ability", "skill", "artifact"]) {
      expect(replacementIcon({ type, name: "Driving", img }, img)).toBe(TYPE_ICONS[type]);
    }
  });

  it("takes the own icon of the compendium entry in place of the Foundry one it had", () => {
    const old = "icons/magic/time/hourglass-tilted-glowing-gold.webp";
    const own = "systems/cypher/assets/icons/items/skill.svg";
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
