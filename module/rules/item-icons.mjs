/**
 * Default artwork for Items, the system's own icons (`assets/icons/items/`).
 * Pure logic: no Foundry globals. CypherItem.getDefaultArtwork uses it for new items, and a
 * content generator may use it to give every compendium item a specific image.
 *
 * Order of choice: a keyword in the name, then the item's own data (the ability's only Pool, weapon family,
 * weapon range, armor weight, cypher kind), then the icon of its type.
 */

import { OLD_COMPENDIUM_ICONS } from "./compendium-icons.mjs";
import { SKILL_ICONS, skillIconName } from "./skill-icons.mjs";

/** The folder of the system's own item icons: the ones below, and those only a compendium picks. */
const OWN_FOLDER = "systems/cypher/assets/icons/items/";

/** The path of one of the system's own item icons. */
const own = name => `${OWN_FOLDER}${name}.svg`;

/** The icon of each Item type, used when nothing more specific applies. */
export const TYPE_ICONS = {
  type: own("type"),
  descriptor: own("descriptor"),
  focus: own("focus"),
  species: own("species"),
  ability: own("ability"),
  skill: own("skill"),
  cypher: own("cypher-manifest"),
  artifact: own("artifact"),
  equipment: own("equipment"),
  weapon: own("weapon"),
  armor: own("armor"),
  creatureAbility: own("creature-ability")
};

/** An ability paid from one Pool; one with a choice of Pools, or no cost, keeps the type icon. */
export const POOL_ICONS = {
  might: own("might"),
  speed: own("speed"),
  intellect: own("intellect")
};

/** A weapon in a weapon family. */
export const FAMILY_ICONS = {
  axe: own("axe"),
  knife: own("knife"),
  sword: own("weapon")
};

/** Armor by weight. */
export const ARMOR_ICONS = {
  light: own("armor-light"),
  medium: own("armor-medium"),
  heavy: own("armor")
};

/** A nonphysical cypher; manifest cyphers keep the type icon. */
export const NONPHYSICAL_CYPHER_ICON = own("cypher-subtle");

/** A weapon that is not melee and has no keyword or family. */
export const RANGED_WEAPON_ICON = own("bow");

/**
 * Generic words in an item's name and their icon, the first match wins (more specific words first).
 * Only plain English nouns, so it holds no book text; NAME_WORDS_PT has the Portuguese ones.
 * @type {Array<[string[], string]>}
 */
export const NAME_ICONS = [
  // Weapons and ammunition.
  [["grenade", "bomb", "explosive"], own("grenade")],
  [["blaster", "laser", "needler", "pulse"], own("blaster")],
  [["cannon", "launcher"], own("cannon")],
  [["submachine", "machine gun"], own("smg")],
  [["shotgun"], own("shotgun")],
  [["rifle"], own("rifle")],
  [["pistol", "handgun", "revolver"], own("pistol")],
  [["crossbow bolt", "arrow"], own("arrows")],
  [["bullet", "needles", "energy pack", "ammo"], own("ammo")],
  [["crossbow"], own("crossbow")],
  [["blowgun"], own("blowgun")],
  [["bow"], own("bow")],
  [["greatsword"], own("greatsword")],
  [["machete"], own("machete")],
  [["rapier", "saber", "sword", "blade"], own("weapon")],
  [["dagger", "knife"], own("knife")],
  [["axe"], own("axe")],
  [["maul", "hammer"], own("hammer")],
  [["mace", "flail"], own("mace")],
  [["stunstick", "nightstick", "baton"], own("baton")],
  [["bat", "club"], own("club")],
  [["staff", "quarterstaff"], own("staff")],
  [["whip"], own("whip")],
  // Armor and clothing.
  [["shield", "force field"], own("shield")],
  [["gas mask", "breather"], own("gas-mask")],
  [["goggles", "binoculars", "spyglass"], own("goggles")],
  [["cape", "cloak"], own("cape")],
  [["suit", "costume", "disguise", "jacket", "bodysuit"], own("suit")],
  [["chainmail", "brigandine"], own("armor-medium")],
  [["plate", "breastplate", "armor", "vest", "riot gear"], own("armor")],
  [["hide", "furs", "jerkin"], own("armor-light")],
  // Gear.
  [["tools", "multitool", "crowbar", "bolt cutter", "spikes", "duct tape"], own("tools")],
  [["book", "lore"], own("book")],
  [["rope", "grappling", "climbing"], own("rope")],
  [["lantern", "flashlight", "torch", "candle", "everlight", "matchstick", "tinderbox"], own("lantern")],
  [["first aid", "medical", "healer", "doctor", "nanodoctor", "stim", "pill", "serum"], own("medkit")],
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
    own("device")
  ],
  [["lockpick", "padlock", "surelock", "handcuffs", "restraints"], own("lock")],
  [["meal", "food", "rations", "bread", "meat", "banquet", "energy bars", "nutritabs"], own("food")],
  [["wine", "ale", "beer", "waterskin", "flask"], own("drink")],
  [["tent", "bedroll", "sleeping bag", "camping"], own("tent")],
  [["horse"], own("horse")],
  [["dog"], own("dog")],
  // A spaceship is not a ship.
  [["spaceship", "jetpack"], own("spaceship")],
  [["boat", "ship"], own("boat")],
  [["car", "hovercraft"], own("car")],
  [["room"], own("room")],
  [["instrument", "horn"], own("instrument")],
  [["compass"], own("compass")],
  [["hourglass"], own("hourglass")],
  [["mirror", "magnifying"], own("lens")],
  [["robot", "auton", "servant"], own("robot")],
  // Containers last, so a "sleeping bag" or a "doctor's bag" keeps its own icon.
  [["backpack", "sack", "bag"], own("equipment")]
];

/**
 * Portuguese words, each list with the NAME_ICONS keyword whose icon it takes, the first match wins.
 * Without accents, and with the plurals that do not just add "s" or "es".
 * @type {Array<[string[], string]>}
 */
export const NAME_WORDS_PT = [
  // Weapons and ammunition.
  [["arco e flecha"], "bow"],
  [["granada", "bomba", "explosivo"], "grenade"],
  [["lancador de agulhas", "pistola de energia", "pistola de raios"], "blaster"],
  [["canhao", "canhoes", "lancador", "lanca-foguetes", "bazuca"], "cannon"],
  [["submetralhadora", "metralhadora"], "submachine"],
  [["espingarda", "escopeta"], "shotgun"],
  [["fuzil", "fuzis"], "rifle"],
  [["pistola"], "pistol"],
  [["virote", "flecha"], "arrow"],
  [["bala", "agulha", "bateria de energia", "municao", "municoes"], "ammo"],
  [["besta"], "crossbow"],
  [["zarabatana"], "blowgun"],
  [["arco"], "bow"],
  [["espada grande", "montante"], "greatsword"],
  [["facao", "facoes"], "machete"],
  [["rapieira", "sabre", "espada", "lamina"], "sword"],
  [["adaga", "punhal", "punhais", "faca"], "knife"],
  [["machado", "machadinha"], "axe"],
  [["malho", "martelo", "marreta"], "hammer"],
  [["maca", "mangual", "manguais"], "mace"],
  [["bastao", "bastoes", "cassetete"], "baton"],
  [["taco", "clava", "porrete"], "club"],
  [["bordao", "bordoes", "cajado"], "staff"],
  [["chicote"], "whip"],
  // Armor and clothing.
  [["escudo", "campo de forca"], "shield"],
  [["mascara de gas", "respirador"], "gas mask"],
  [["oculos", "binoculo", "luneta"], "goggles"],
  [["capa", "manto"], "cape"],
  [["traje", "fantasia", "disfarce", "jaqueta", "uniforme", "camisa de forca"], "costume"],
  [["cota de malha", "brigantina"], "chainmail"],
  [["placas", "peitoral", "peitorais", "armadura", "colete", "antimotim"], "armor"],
  [["pele", "couro", "gibao", "giboes"], "hide"],
  // Gear.
  [["ferramenta", "pe de cabra", "alicate", "cravo", "fita adesiva"], "tools"],
  [["livro"], "book"],
  [["corda", "gancho", "escalada"], "rope"],
  // Before the candle: a sailing ship is a "navio à vela".
  [["nave"], "spaceship"],
  [["barco", "navio"], "boat"],
  [["carro", "aerodeslizador"], "car"],
  [["lanterna", "lampiao", "lampioes", "tocha", "vela", "luz", "fosforo", "pederneira"], "lantern"],
  [
    ["primeiros socorros", "medico", "curandeiro", "nanomedico", "estimulante", "comprimido", "soro"],
    "medical"
  ],
  [
    [
      "telefone",
      "celular",
      "comunicador",
      "computador",
      "dispositivo inteligente",
      "interface",
      "detector",
      "camera",
      "microfone"
    ],
    "computer"
  ],
  [["gazua", "cadeado", "trava", "algema", "contencao", "contencoes"], "padlock"],
  [
    [
      "refeicao",
      "refeicoes",
      "comida",
      "racao",
      "racoes",
      "pao",
      "paes",
      "carne",
      "banquete",
      "barras de energia",
      "petisco"
    ],
    "food"
  ],
  [["vinho", "cerveja", "odre", "frasco", "cantil", "cantis"], "wine"],
  [["barraca", "tenda", "saco de dormir", "acampamento"], "tent"],
  [["cavalo"], "horse"],
  [["cao", "caes", "cachorro"], "dog"],
  [["quarto"], "room"],
  [["instrumento", "trombeta"], "instrument"],
  [["bussola"], "compass"],
  [["ampulheta"], "hourglass"],
  [["espelho", "lupa"], "mirror"],
  [["robo", "automato"], "robot"],
  [["mochila", "saco", "sacola", "bolsa"], "backpack"]
];

/** Foundry's default Item image. */
export const DEFAULT_ITEM_ICON = "icons/svg/item-bag.svg";

/**
 * The Foundry icons this module gave out for objects before it had its own, each with the own icon that took
 * its place. A compendium may have picked one for another kind of item (a car for the Driving skill).
 */
export const REPLACED_ICONS = {
  "icons/weapons/axes/axe-battle-black.webp": own("axe"),
  "icons/weapons/daggers/dagger-simple-black.webp": own("knife"),
  "icons/weapons/swords/shortsword-guard.webp": own("weapon"),
  "icons/equipment/chest/breastplate-layered-leather-brown.webp": own("armor-light"),
  "icons/equipment/chest/breastplate-collared-steel-grey.webp": own("armor-medium"),
  "icons/equipment/chest/breastplate-cuirass-steel-grey.webp": own("armor"),
  "icons/weapons/thrown/grenade-round.webp": own("grenade"),
  "icons/weapons/guns/pistol-energy-blaster.webp": own("blaster"),
  "icons/weapons/guns/launcher-rocket-bazooka.webp": own("cannon"),
  "icons/weapons/guns/machine-gun-sub-pistol.webp": own("smg"),
  "icons/weapons/guns/gun-double-barrel.webp": own("shotgun"),
  "icons/weapons/guns/gun-topbarrel.webp": own("rifle"),
  "icons/weapons/guns/pistol-handgun-medium.webp": own("pistol"),
  "icons/weapons/ammunition/ammo-magazine-clip.webp": own("ammo"),
  "icons/weapons/crossbows/crossbow-heavy.webp": own("crossbow"),
  "icons/weapons/thrown/dart-feathered.webp": own("blowgun"),
  "icons/weapons/bows/bow-recurve-black.webp": own("bow"),
  "icons/weapons/swords/greatsword-crossguard-steel.webp": own("greatsword"),
  "icons/weapons/swords/machete.webp": own("machete"),
  "icons/weapons/hammers/hammer-double-simple.webp": own("hammer"),
  "icons/weapons/maces/flail-morning-star.webp": own("mace"),
  "icons/weapons/clubs/baton-night-stick-truncheon.webp": own("baton"),
  "icons/weapons/clubs/club-banded-brown.webp": own("club"),
  "icons/weapons/staves/staff-simple-brown.webp": own("staff"),
  "icons/weapons/misc/whip-leather.webp": own("whip"),
  "icons/equipment/shield/heater-steel-gray.webp": own("shield"),
  "icons/equipment/head/gas-mask.webp": own("gas-mask"),
  "icons/equipment/head/goggles-tech.webp": own("goggles"),
  "icons/equipment/back/cape-layered-red.webp": own("cape"),
  "icons/equipment/chest/breastplate-layered-leather-black.webp": own("suit"),
  "icons/tools/hand/hammer-and-nail.webp": own("tools"),
  "icons/sundries/books/book-embossed-bound-brown.webp": own("book"),
  "icons/equipment/waist/belt-rope.webp": own("rope"),
  "icons/sundries/lights/lantern-iron-yellow.webp": own("lantern"),
  "icons/tools/medical/medkit-white-red.webp": own("medkit"),
  "icons/commodities/tech/data-pad.webp": own("device"),
  "icons/sundries/misc/lock-steel-blue.webp": own("lock"),
  "icons/consumables/grains/bread-loaf-boule-tan.webp": own("food"),
  "icons/consumables/drinks/wine-amphora-clay-pink.webp": own("drink"),
  "icons/environment/wilderness/camp-improvised.webp": own("tent"),
  "icons/environment/creatures/horse-brown.webp": own("horse"),
  "icons/environment/vehicles/car-automobile-classic.webp": own("car"),
  "icons/environment/settlement/house-two-stories-small.webp": own("room"),
  "icons/tools/instruments/lute-gold-brown.webp": own("instrument"),
  "icons/tools/navigation/compass-brass-blue-red.webp": own("compass"),
  "icons/tools/scribal/magnifying-glass.webp": own("lens"),
  "icons/creatures/magical/construct-golem-robot-blue.webp": own("robot"),
  "icons/containers/bags/pack-simple-leather-tan.webp": own("equipment")
};

/** Icons this module gave out before and no longer does, so the migration still treats them as automatic. */
export const RETIRED_ICONS = [
  ...Object.keys(REPLACED_ICONS),
  "icons/magic/symbols/chevron-elipse-circle-blue.webp",
  "icons/magic/symbols/arrowhead-green.webp",
  "icons/magic/symbols/circled-gem-pink.webp",
  "icons/skills/trades/helix-green.webp",
  "icons/commodities/treasure/brooch-lightning-gold.webp",
  "icons/sundries/books/book-tooled-silver-blue.webp",
  "icons/consumables/potions/bottle-bulb-corked-purple.webp",
  "icons/magic/perception/orb-crystal-ball-scrying-blue.webp",
  "icons/equipment/chest/breastplate-banded-steel.webp",
  "icons/creatures/claws/claw-curved-jagged-gray.webp",
  "icons/magic/symbols/runes-triangle-orange-purple.webp",
  "icons/environment/people/charge.webp",
  "icons/magic/symbols/mask-yellow-orange.webp",
  "icons/skills/targeting/target-glowing-yellow.webp",
  "icons/environment/people/commoner.webp",
  "icons/magic/symbols/star-yellow.webp",
  "icons/skills/trades/academics-study-reading-book.webp",
  "icons/consumables/potions/bottle-conical-corked-cyan.webp",
  "icons/magic/symbols/runes-star-blue.webp",
  "icons/magic/control/buff-strength-muscle-damage-red.webp",
  "icons/skills/movement/feet-winged-boots-blue.webp",
  "icons/magic/perception/third-eye-blue-red.webp"
];

/** The Party actor's portrait, and the ones it had before (as portrait or token). */
export const PARTY_ICON = "systems/cypher/assets/party/party-emblem.webp";
/**
 * The Party's token: the portrait cut to a smaller circle on a transparent background. Core draws a dynamic
 * token ring behind the image, so an opaque square would hide it.
 */
export const PARTY_TOKEN = "systems/cypher/assets/party/party-emblem-token.webp";
export const RETIRED_PARTY_ICONS = [
  "icons/environment/people/group.webp",
  "icons/sundries/flags/banner-blue.webp",
  "systems/cypher/assets/party/party-banner.svg"
];

/**
 * Was the image of this item set by the system itself: Foundry's bag, an icon this module gave out before, or
 * the one it gives this item now? Anything else was chosen by someone, or by a compendium, and is kept.
 * @param {{img?: string, type?: string, name?: string, system?: object}} source  Item source data.
 */
export function isAutomaticIcon(source = {}) {
  const { img, type } = source;
  // The book was every skill's icon before the names had their own.
  if (type === "skill" && img === TYPE_ICONS.skill) return true;
  return !img || img === DEFAULT_ITEM_ICON || RETIRED_ICONS.includes(img) || img === itemIcon(source);
}

/**
 * The icon an existing item should get, when its image was set automatically.
 * @param {{img?: string, type?: string, name?: string, system?: object}} source  Item source data.
 * @param {string} [preferred]  A better icon, e.g. the one of the compendium entry the item came from.
 * @returns {string|null}  The new icon, or null to leave the item alone (a chosen image, or nothing better).
 */
export function replacementIcon(source = {}, preferred) {
  if (preferred?.startsWith(OWN_FOLDER) && OLD_COMPENDIUM_ICONS.has(source.img)) return preferred;
  if (!isAutomaticIcon(source)) return null;
  let icon = preferred;
  // A compendium built before the own icons still names the old ones: never go back to them.
  if (!icon || icon === DEFAULT_ITEM_ICON || RETIRED_ICONS.includes(icon)) {
    const fallback = itemIcon(source);
    const generic = !fallback || fallback === TYPE_ICONS[source.type];
    icon = (generic && fallback && REPLACED_ICONS[icon || source.img]) || fallback;
  }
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
    ...SKILL_ICONS.map(([, , icon]) => own(icon)),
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
 * Does a Portuguese name contain a word or phrase? Whole words only, also in plural: inside a longer word it
 * is another word ("arco" in "barco").
 * @param {string} name   Lower-case name, without accents.
 * @param {string} word   Lower-case keyword, without accents.
 */
function hasWordPt(name, word) {
  return new RegExp(`(^|[^a-z])${word}(s|es)?($|[^a-z])`).test(name);
}

/**
 * The icon of an item from its name, in English or else in Portuguese.
 * @param {string} name
 * @returns {string|null}
 */
export function iconForName(name) {
  const lower = String(name ?? "").toLowerCase();
  if (!lower) return null;
  for (const [words, icon] of NAME_ICONS) if (words.some(word => hasWord(lower, word))) return icon;
  const plain = lower.normalize("NFD").replace(/\p{M}/gu, "");
  const match = NAME_WORDS_PT.find(([words]) => words.some(word => hasWordPt(plain, word)));
  return match ? iconForName(match[1]) : null;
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
    case "skill": {
      const icon = skillIconName(name);
      if (icon) return own(icon);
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
