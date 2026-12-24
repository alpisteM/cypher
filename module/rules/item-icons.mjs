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
  type: "icons/magic/symbols/chevron-elipse-circle-blue.webp",
  descriptor: "icons/magic/symbols/arrowhead-green.webp",
  focus: "icons/magic/symbols/circled-gem-pink.webp",
  species: "icons/skills/trades/helix-green.webp",
  ability: "icons/commodities/treasure/brooch-lightning-gold.webp",
  skill: "icons/sundries/books/book-tooled-silver-blue.webp",
  cypher: "icons/consumables/potions/bottle-bulb-corked-purple.webp",
  artifact: "icons/magic/perception/orb-crystal-ball-scrying-blue.webp",
  equipment: "icons/containers/bags/pack-simple-leather-tan.webp",
  weapon: "icons/weapons/swords/shortsword-guard.webp",
  armor: "icons/equipment/chest/breastplate-banded-steel.webp",
  creatureAbility: "icons/creatures/claws/claw-curved-jagged-gray.webp"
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
export const NONPHYSICAL_CYPHER_ICON = "icons/magic/symbols/runes-triangle-orange-purple.webp";

/** A weapon that is not melee and has no keyword or family. */
export const RANGED_WEAPON_ICON = "icons/weapons/bows/bow-recurve-black.webp";

/**
 * Generic words in an item's name and their icon, the first match wins (more specific words first).
 * Only plain English nouns, so it holds no book text; NAME_WORDS_PT has the Portuguese ones.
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
  [["virote", "flecha", "bala", "agulha", "bateria de energia", "municao", "municoes"], "ammo"],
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
  [["carro", "aerodeslizador", "barco", "navio", "nave"], "car"],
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
  [["cavalo", "cao", "caes", "cachorro"], "horse"],
  [["quarto"], "room"],
  [["instrumento", "trombeta"], "instrument"],
  [["bussola", "ampulheta"], "compass"],
  [["espelho", "lupa"], "mirror"],
  [["robo", "automato"], "robot"],
  [["mochila", "saco", "sacola", "bolsa"], "backpack"]
];

/** Foundry's default Item image. */
export const DEFAULT_ITEM_ICON = "icons/svg/item-bag.svg";

/** Icons this module gave out before and no longer does, so the migration still treats them as automatic. */
export const RETIRED_ICONS = [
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
 * Is this image one the system set by itself (Foundry's bag, or an icon of this module, current or retired)?
 * Anything else was chosen by someone and is kept.
 * @param {string} [img]
 */
export function isAutomaticIcon(img) {
  return !img || img === DEFAULT_ITEM_ICON || RETIRED_ICONS.includes(img) || allItemIcons().includes(img);
}

/**
 * The icon an existing item should get, when its image was set automatically.
 * @param {{img?: string, type?: string, name?: string, system?: object}} source  Item source data.
 * @param {string} [preferred]  A better icon, e.g. the one of the compendium entry the item came from.
 * @returns {string|null}  The new icon, or null to leave the item alone (a chosen image, or nothing better).
 */
export function replacementIcon(source = {}, preferred) {
  if (!isAutomaticIcon(source.img)) return null;
  const icon = preferred || itemIcon(source);
  return icon && icon !== source.img ? icon : null;
}

/** Every icon path this module can return. */
export function allItemIcons() {
  return [
    ...Object.values(TYPE_ICONS),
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
