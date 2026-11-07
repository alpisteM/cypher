/**
 * Default artwork for Items, chosen from the icon library that ships with Foundry (`icons/`).
 * Pure logic: no Foundry globals. CypherItem.getDefaultArtwork uses it for new items, and a
 * content generator may use it to give every compendium item a specific image.
 *
 * Order of choice: a keyword in the name, then the item's own data (ability Pool, weapon family,
 * weapon range, armor weight, cypher kind), then the icon of its type.
 */

/** The icon of each Item type, used when nothing more specific applies. */
export const TYPE_ICONS = {
  type: "icons/environment/people/charge.webp",
  descriptor: "icons/magic/symbols/mask-yellow-orange.webp",
  focus: "icons/skills/targeting/target-glowing-yellow.webp",
  species: "icons/environment/people/commoner.webp",
  ability: "icons/magic/symbols/star-yellow.webp",
  skill: "icons/skills/trades/academics-study-reading-book.webp",
  cypher: "icons/consumables/potions/bottle-conical-corked-cyan.webp",
  artifact: "icons/magic/perception/orb-crystal-ball-scrying-blue.webp",
  equipment: "icons/containers/bags/pack-simple-leather-tan.webp",
  weapon: "icons/weapons/swords/shortsword-guard.webp",
  armor: "icons/equipment/chest/breastplate-banded-steel.webp"
};

/** An ability paid from a single Pool gets that Pool's icon. */
export const POOL_ICONS = {
  might: "icons/magic/control/buff-strength-muscle-damage-red.webp",
  speed: "icons/skills/movement/feet-winged-boots-blue.webp",
  intellect: "icons/magic/perception/third-eye-blue-red.webp"
};

/** A weapon in a weapon family. */
export const FAMILY_ICONS = {
  axe: "icons/weapons/axes/axe-battle-black.webp",
  knife: "icons/weapons/daggers/dagger-simple-black.webp",
  sword: "icons/weapons/swords/shortsword-guard.webp"
};

/** Armor by weight. */
export const ARMOR_ICONS = {
  light: "icons/equipment/chest/breastplate-layered-leather-brown.webp",
  medium: "icons/equipment/chest/breastplate-collared-steel-grey.webp",
  heavy: "icons/equipment/chest/breastplate-cuirass-steel-grey.webp"
};

/** A nonphysical cypher; manifest cyphers keep the type icon. */
export const NONPHYSICAL_CYPHER_ICON = "icons/magic/symbols/runes-star-blue.webp";

/** A weapon that is not melee and has no keyword or family. */
export const RANGED_WEAPON_ICON = "icons/weapons/bows/bow-recurve-black.webp";

/**
 * Generic words in an item's name and their icon, the first match wins (more specific words first).
 * Only plain English nouns, so it holds no book text.
 * @type {Array<[string[], string]>}
 */
export const NAME_ICONS = [
  // Weapons and ammunition.
  [["grenade", "bomb", "explosive"], "icons/weapons/thrown/grenade-round.webp"],
  [["blaster", "laser", "needler", "pulse"], "icons/weapons/guns/pistol-energy-blaster.webp"],
  [["cannon", "launcher"], "icons/weapons/guns/launcher-rocket-bazooka.webp"],
  [["submachine", "machine gun"], "icons/weapons/guns/machine-gun-sub-pistol.webp"],
  [["shotgun"], "icons/weapons/guns/gun-double-barrel.webp"],
  [["rifle"], "icons/weapons/guns/gun-topbarrel.webp"],
  [["pistol", "handgun", "revolver"], "icons/weapons/guns/pistol-handgun-medium.webp"],
  [
    ["crossbow bolt", "arrow", "bullet", "needles", "energy pack", "ammo"],
    "icons/weapons/ammunition/ammo-magazine-clip.webp"
  ],
  [["crossbow"], "icons/weapons/crossbows/crossbow-heavy.webp"],
  [["blowgun"], "icons/weapons/thrown/dart-feathered.webp"],
  [["bow"], "icons/weapons/bows/bow-recurve-black.webp"],
  [["greatsword"], "icons/weapons/swords/greatsword-crossguard-steel.webp"],
  [["machete"], "icons/weapons/swords/machete.webp"],
  [["rapier", "saber", "sword", "blade"], "icons/weapons/swords/shortsword-guard.webp"],
  [["dagger", "knife"], "icons/weapons/daggers/dagger-simple-black.webp"],
  [["axe"], "icons/weapons/axes/axe-battle-black.webp"],
  [["maul", "hammer"], "icons/weapons/hammers/hammer-double-simple.webp"],
  [["mace", "flail"], "icons/weapons/maces/flail-morning-star.webp"],
  [["stunstick", "nightstick", "baton"], "icons/weapons/clubs/baton-night-stick-truncheon.webp"],
  [["bat", "club"], "icons/weapons/clubs/club-banded-brown.webp"],
  [["staff", "quarterstaff"], "icons/weapons/staves/staff-simple-brown.webp"],
  [["whip"], "icons/weapons/misc/whip-leather.webp"],
  // Armor and clothing.
  [["shield", "force field"], "icons/equipment/shield/heater-steel-gray.webp"],
  [["gas mask", "breather"], "icons/equipment/head/gas-mask.webp"],
  [["goggles", "binoculars", "spyglass"], "icons/equipment/head/goggles-tech.webp"],
  [["cape", "cloak"], "icons/equipment/back/cape-layered-red.webp"],
  [
    ["suit", "costume", "disguise", "jacket", "bodysuit"],
    "icons/equipment/chest/breastplate-layered-leather-black.webp"
  ],
  [["chainmail", "brigandine"], "icons/equipment/chest/breastplate-collared-steel-grey.webp"],
  [
    ["plate", "breastplate", "armor", "vest", "riot gear"],
    "icons/equipment/chest/breastplate-cuirass-steel-grey.webp"
  ],
  [["hide", "furs", "jerkin"], "icons/equipment/chest/breastplate-layered-leather-brown.webp"],
  // Gear.
  [
    ["tools", "multitool", "crowbar", "bolt cutter", "spikes", "duct tape"],
    "icons/tools/hand/hammer-and-nail.webp"
  ],
  [["book", "lore"], "icons/sundries/books/book-embossed-bound-brown.webp"],
  [["rope", "grappling", "climbing"], "icons/equipment/waist/belt-rope.webp"],
  [
    ["lantern", "flashlight", "torch", "candle", "everlight", "matchstick", "tinderbox"],
    "icons/sundries/lights/lantern-iron-yellow.webp"
  ],
  [
    ["first aid", "medical", "healer", "doctor", "nanodoctor", "stim", "pill", "serum"],
    "icons/tools/medical/medkit-white-red.webp"
  ],
  [
    [
      "phone",
      "communicator",
      "computer",
      "laptop",
      "smart device",
      "interface",
      "scanner",
      "detector",
      "camera",
      "microphone"
    ],
    "icons/commodities/tech/data-pad.webp"
  ],
  [
    ["lockpick", "padlock", "surelock", "handcuffs", "restraints"],
    "icons/sundries/misc/lock-steel-blue.webp"
  ],
  [
    ["meal", "food", "rations", "bread", "meat", "banquet", "energy bars", "nutritabs"],
    "icons/consumables/grains/bread-loaf-boule-tan.webp"
  ],
  [["wine", "ale", "beer", "waterskin", "flask"], "icons/consumables/drinks/wine-amphora-clay-pink.webp"],
  [["tent", "bedroll", "sleeping bag", "camping"], "icons/environment/wilderness/camp-improvised.webp"],
  [["horse", "dog"], "icons/environment/creatures/horse-brown.webp"],
  [
    ["car", "hovercraft", "boat", "ship", "spaceship", "jetpack"],
    "icons/environment/vehicles/car-automobile-classic.webp"
  ],
  [["room"], "icons/environment/settlement/house-two-stories-small.webp"],
  [["instrument", "horn"], "icons/tools/instruments/lute-gold-brown.webp"],
  [["compass", "hourglass"], "icons/tools/navigation/compass-brass-blue-red.webp"],
  [["mirror", "magnifying"], "icons/tools/scribal/magnifying-glass.webp"],
  [["robot", "auton", "servant"], "icons/creatures/magical/construct-golem-robot-blue.webp"],
  // Containers last, so a "sleeping bag" or a "doctor's bag" keeps its own icon.
  [["backpack", "sack", "bag"], "icons/containers/bags/pack-simple-leather-tan.webp"]
];

/** Foundry's default Item image, the only one the migration replaces. */
export const DEFAULT_ITEM_ICON = "icons/svg/item-bag.svg";

/**
 * The icon an existing item should get instead of Foundry's default bag.
 * @param {{img?: string, type?: string, name?: string, system?: object}} source  Item source data.
 * @returns {string|null}  The new icon, or null to leave the item alone (a chosen image, or no better icon).
 */
export function replacementIcon(source = {}) {
  if (source.img && source.img !== DEFAULT_ITEM_ICON) return null;
  const icon = itemIcon(source);
  return icon && icon !== source.img ? icon : null;
}

/** Every icon path this module can return. */
export function allItemIcons() {
  return [
    ...Object.values(TYPE_ICONS),
    ...Object.values(POOL_ICONS),
    ...Object.values(FAMILY_ICONS),
    ...Object.values(ARMOR_ICONS),
    NONPHYSICAL_CYPHER_ICON,
    RANGED_WEAPON_ICON,
    ...NAME_ICONS.map(([, icon]) => icon)
  ];
}

/** Item types whose names describe a physical object, so a keyword in the name picks the icon. */
const NAMED_TYPES = new Set(["equipment", "weapon", "armor", "artifact"]);

/**
 * Does a name contain a word or phrase? Matches whole words, also in plural ("arrows"),
 * and inside compounds ("battleaxe", "handaxe").
 * @param {string} name   Lower-case name.
 * @param {string} word   Lower-case keyword.
 */
function hasWord(name, word) {
  const escaped = word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`(^|[^a-z])(\\w*${escaped})(s|es)?($|[^a-z])`).test(name);
}

/**
 * The icon of an item from its name.
 * @param {string} name
 * @returns {string|null}
 */
export function iconForName(name) {
  const lower = String(name ?? "").toLowerCase();
  if (!lower) return null;
  for (const [words, icon] of NAME_ICONS) if (words.some(word => hasWord(lower, word))) return icon;
  return null;
}

/**
 * The default icon of an item.
 * @param {{type?: string, name?: string, system?: object}} itemData
 * @returns {string|null}  An icon path, or null for an unknown type (keep Foundry's default).
 */
export function itemIcon(itemData = {}) {
  const { type, name, system = {} } = itemData;
  if (!(type in TYPE_ICONS)) return null;
  if (NAMED_TYPES.has(type)) {
    const byName = iconForName(name);
    if (byName) return byName;
  }
  switch (type) {
    case "ability": {
      const pools = [...(system.cost?.pools ?? [])];
      if (pools.length === 1 && POOL_ICONS[pools[0]]) return POOL_ICONS[pools[0]];
      break;
    }
    case "weapon": {
      const family = [...(system.families ?? [])].find(f => FAMILY_ICONS[f]);
      if (family) return FAMILY_ICONS[family];
      if (system.range && system.range !== "immediate") return RANGED_WEAPON_ICON;
      break;
    }
    case "armor":
      if (ARMOR_ICONS[system.weight]) return ARMOR_ICONS[system.weight];
      break;
    case "cypher":
      // "subtle" (nonphysical) is the schema's initial kind.
      if ((system.kind ?? "subtle") === "subtle") return NONPHYSICAL_CYPHER_ICON;
      break;
  }
  return TYPE_ICONS[type];
}
