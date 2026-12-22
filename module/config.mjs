/**
 * System configuration, exposed as CONFIG.CYPHER.
 * Keep this module free of Foundry globals so it can be imported by unit tests.
 */
export const CYPHER = {};

/** The three stats. Each has a Pool and an Edge. */
CYPHER.stats = {
  might: "CYPHER.Stat.Might",
  speed: "CYPHER.Stat.Speed",
  intellect: "CYPHER.Stat.Intellect"
};

/** Task difficulty 0–10; target number = difficulty × 3. */
CYPHER.difficulties = {
  0: "CYPHER.Difficulty.Routine",
  1: "CYPHER.Difficulty.Simple",
  2: "CYPHER.Difficulty.Standard",
  3: "CYPHER.Difficulty.Demanding",
  4: "CYPHER.Difficulty.Difficult",
  5: "CYPHER.Difficulty.Challenging",
  6: "CYPHER.Difficulty.Intimidating",
  7: "CYPHER.Difficulty.Formidable",
  8: "CYPHER.Difficulty.Heroic",
  9: "CYPHER.Difficulty.Immortal",
  10: "CYPHER.Difficulty.Impossible",
  // Really impossible tasks (superhero genre, p. 137): one more step beyond impossible each.
  11: "CYPHER.Difficulty.Beyond1",
  12: "CYPHER.Difficulty.Beyond2",
  13: "CYPHER.Difficulty.Beyond3",
  14: "CYPHER.Difficulty.Beyond4",
  15: "CYPHER.Difficulty.Beyond5"
};

/** Skill levels and how many steps each one eases a task. */
CYPHER.skillLevels = {
  inability: { label: "CYPHER.Skill.Inability", steps: -1 },
  practiced: { label: "CYPHER.Skill.Practiced", steps: 0 },
  trained: { label: "CYPHER.Skill.Trained", steps: 1 },
  specialized: { label: "CYPHER.Skill.Specialized", steps: 2 },
  expert: { label: "CYPHER.Skill.Expert", steps: 3 }
};

/** Wound severities, in roll-over order, with the core character's capacity. */
CYPHER.wounds = {
  minor: { label: "CYPHER.Wound.Minor", hint: "CYPHER.Wound.MinorHint", base: 3 },
  moderate: { label: "CYPHER.Wound.Moderate", hint: "CYPHER.Wound.ModerateHint", base: 3 },
  major: { label: "CYPHER.Wound.Major", hint: "CYPHER.Wound.MajorHint", base: 3 }
};

/** Largest depletion die an artifact may name: the dice count and the faces. */
CYPHER.depletionLimits = { faces: 1000, count: 100 };

/** Wound capacity of a shield: it breaks when its last major box is filled. */
CYPHER.shieldWounds = { minor: 3, moderate: 2, major: 1 };

/** Range categories. */
CYPHER.ranges = {
  immediate: "CYPHER.Range.Immediate",
  short: "CYPHER.Range.Short",
  long: "CYPHER.Range.Long",
  veryLong: "CYPHER.Range.VeryLong"
};

/** Range labels on the ruler, with the category past very long. */
CYPHER.rangeLabels = { ...CYPHER.ranges, beyond: "CYPHER.Range.Beyond" };

/** Upper limit of each range category, inclusive, in the book's feet and metres (p. 296). */
CYPHER.rangeLimits = {
  ft: { immediate: 10, short: 50, long: 100, veryLong: 500 },
  m: { immediate: 3.5, short: 16, long: 30, veryLong: 150 }
};

/** Scene grid units read as feet or metres by the range ruler (lower case, without a trailing dot). */
CYPHER.rangeUnits = {
  ft: ["ft", "feet", "foot"],
  m: ["m", "meter", "meters", "metre", "metres"]
};

/** Ruler colours per range category, from the system's colour tokens (styles/tokens.css). */
CYPHER.rangeColors = {
  immediate: "#3fbf6a",
  short: "#d9b21e",
  long: "#e07b2a",
  veryLong: "#c0352f",
  beyond: "#a39794"
};

/** Pool and wound colours drawn on tokens, from styles/tokens.css. */
CYPHER.poolColors = { might: "#e0483f", speed: "#3fbf6a", intellect: "#3d9be0" };
/** The three stops of each Pool gauge (dark, base, light), as on the character sheet. */
CYPHER.poolGradients = {
  might: ["#6e1410", "#e0483f", "#ff9a5c"],
  speed: ["#124a26", "#3fbf6a", "#a6f5a0"],
  intellect: ["#123c63", "#3d9be0", "#7fe0ff"]
};
CYPHER.woundColors = { minor: "#d9b21e", moderate: "#e07b2a", major: "#c0352f" };

/** Recoveries available each day, in the order they are usually taken. */
CYPHER.recoveries = {
  action: "CYPHER.Recovery.Action",
  tenMinutes: "CYPHER.Recovery.TenMinutes",
  oneHour: "CYPHER.Recovery.OneHour",
  tenHours: "CYPHER.Recovery.TenHours"
};

/** What each recovery does besides the points, for its tooltip. */
CYPHER.recoveryHints = {
  action: "CYPHER.Recovery.ActionHint",
  tenMinutes: "CYPHER.Recovery.TenMinutesHint",
  oneHour: "CYPHER.Recovery.OneHourHint",
  tenHours: "CYPHER.Recovery.TenHoursHint"
};

/** Hard limits from the rules. */
CYPHER.limits = {
  maxDifficulty: 10,
  maxSkillSteps: 3,
  maxAssetSteps: 2,
  maxEffort: 6,
  // Really impossible tasks (p. 137): the maximum difficulty and NPC level when the rule is on.
  reallyImpossible: 15,
  // Data model maxima for levels, valid whether the rule is on or off.
  maxLevelSchema: 15
};

/**
 * Power shift categories (p. 127–128). `special` ones have their own rules, not free Effort: they never
 * become task rows and show a reference hint only.
 */
CYPHER.powerShifts = Object.fromEntries(
  [
    ["accuracy"],
    ["dexterity"],
    ["flight", true],
    ["healing", true],
    ["increasedRange", true],
    ["intelligence"],
    ["power"],
    ["prodigy", true],
    ["resilience"],
    ["savant"],
    ["singleAttack"],
    ["strength"]
  ].map(([key, special = false]) => {
    const name = `${key.charAt(0).toUpperCase()}${key.slice(1)}`;
    return [
      key,
      { label: `CYPHER.PowerShift.${name}.Name`, hint: `CYPHER.PowerShift.${name}.Hint`, special }
    ];
  })
);

/** Superhero numbers (p. 126–132). */
CYPHER.superhero = {
  maxRank: 5,
  // Power shifts at creation, by rank (p. 128 table); the GM may change the number.
  shiftsByRank: { 1: 2, 2: 3, 3: 4, 4: 5, 5: 6 },
  maxShiftsPerCategory: 3,
  // Superheroics push: free levels of Effort for a moderate wound (p. 130).
  pushLevels: 2,
  // Damage per power shift on damage (p. 127).
  shiftDamage: 3
};

/** Vehicle part kinds, in the book's order (used to group the parts on the sheet). */
CYPHER.vehicleParts = {
  body: "CYPHER.Vehicle.Part.body",
  control: "CYPHER.Vehicle.Part.control",
  power: "CYPHER.Vehicle.Part.power",
  computer: "CYPHER.Vehicle.Part.computer",
  weapon: "CYPHER.Vehicle.Part.weapon",
  shields: "CYPHER.Vehicle.Part.shields"
};

/** Character tiers. There is no maximum: tier 6 tops focus and genre abilities, but advancement goes on. */
CYPHER.tiers = { min: 1 };

/** The core character's starting values (chapter 2). */
CYPHER.coreCharacter = {
  pool: 8,
  edge: 0,
  effort: 1,
  cypherLimit: 2
};

/**
 * Character creation: the 6 extra Pool points, the 2 core skills, the 2 tier 1 focus abilities, and
 * the items bought by hand instead of taking the type's bundle (most of each price category).
 */
CYPHER.creation = {
  extraPoints: 6,
  coreSkills: 2,
  focusPicks: 2,
  equipment: { expensive: 1, moderate: 5, inexpensive: 6 }
};

/**
 * Pool damage that spills past 0 converts to a wound of this severity.
 * Each entry is the lowest amount that produces it, from the most severe down.
 */
CYPHER.poolDamageWounds = [
  { min: 9, severity: "major" },
  { min: 5, severity: "moderate" },
  { min: 1, severity: "minor" }
];

/**
 * Advancements, each bought once per tier for 4 XP. Buying four of them reaches the next tier.
 * "Other" can replace one of the four main ones, choosing one of CYPHER.advancementOthers.
 */
CYPHER.advancements = {
  capabilities: "CYPHER.Advancement.Capabilities",
  perfection: "CYPHER.Advancement.Perfection",
  effort: "CYPHER.Advancement.Effort",
  skill: "CYPHER.Advancement.Skill",
  other: "CYPHER.Advancement.Other"
};

/** What each advancement gives, for its tooltip. */
CYPHER.advancementHints = {
  capabilities: "CYPHER.Advancement.CapabilitiesHint",
  perfection: "CYPHER.Advancement.PerfectionHint",
  effort: "CYPHER.Advancement.EffortHint",
  skill: "CYPHER.Advancement.SkillHint",
  other: "CYPHER.Advancement.OtherHint"
};

/** XP cost of one advancement, and how many reach the next tier. */
CYPHER.advancementCost = 4;
CYPHER.advancementsPerTier = 4;

/** Pool points added by Increasing Capabilities. */
CYPHER.capabilityPoints = 4;

/** Choices for the "Other" advancement. */
CYPHER.advancementOthers = {
  recovery: "CYPHER.Advancement.OtherRecovery",
  focus: "CYPHER.Advancement.OtherFocus",
  armor: "CYPHER.Advancement.OtherArmor",
  weapons: "CYPHER.Advancement.OtherWeapons",
  genre: "CYPHER.Advancement.OtherGenre"
};

/** Variants of the Skill advancement. */
CYPHER.skillAdvancements = {
  train: "CYPHER.Advancement.SkillTrain",
  specialize: "CYPHER.Advancement.SkillSpecialize",
  cancelInability: "CYPHER.Advancement.SkillCancelInability",
  ability: "CYPHER.Advancement.SkillAbility"
};

/**
 * Minimum tiers from the advancement rules: specializing (2), training in a combat skill or an attack
 * ability (2), specializing in a combat skill (4), taking a genre ability with Other (3).
 */
CYPHER.advancementTiers = { specialize: 2, combat: 2, specializeCombat: 4, genre: 3 };

/** Bonus to recovery rolls from the Recovery option of the "Other" advancement. */
CYPHER.recoveryAdvancementBonus = 2;

/** Resource points per advancement, by the tier it is bought at (highest first). */
CYPHER.resourcePoints = [
  { tier: 5, points: 3 },
  { tier: 3, points: 2 },
  { tier: 1, points: 1 }
];

/** A free genre ability every this many tiers (3, 6, 9…). */
CYPHER.genreAbilityEvery = 3;

/** Tiers at which a Real World character gains a genre skill (p. 40). */
CYPHER.realWorldGenreTiers = [3, 6];

/** Genre ability lists in the book. */
CYPHER.genreLists = {
  fantasy: "CYPHER.GenreList.Fantasy",
  scifi: "CYPHER.GenreList.SciFi"
};

/** XP from a character arc. */
CYPHER.arcRewards = { step: 1, climaxSuccess: 4, climaxFailure: 2, resolution: 1 };

/** Where a character arc stands. */
CYPHER.arcStatuses = {
  active: "CYPHER.Arc.Active",
  succeeded: "CYPHER.Arc.Succeeded",
  failed: "CYPHER.Arc.Failed",
  resolved: "CYPHER.Arc.Resolved",
  abandoned: "CYPHER.Arc.Abandoned"
};

/** How long an ability takes to activate. Abilities that state nothing are perpetual. */
CYPHER.abilityActivations = {
  action: "CYPHER.Activation.Action",
  firstAction: "CYPHER.Activation.FirstAction",
  lastAction: "CYPHER.Activation.LastAction",
  enabler: "CYPHER.Activation.Enabler",
  time: "CYPHER.Activation.Time",
  perpetual: "CYPHER.Activation.Perpetual"
};

/** Where an ability comes from. */
CYPHER.abilityOrigins = {
  type: "TYPES.Item.type",
  descriptor: "TYPES.Item.descriptor",
  focus: "TYPES.Item.focus",
  species: "TYPES.Item.species",
  genre: "CYPHER.Origin.Genre",
  other: "CYPHER.Origin.Other"
};

/** Weapon weights and their base damage against NPCs. */
CYPHER.weaponWeights = {
  light: { label: "CYPHER.Weight.Light", short: "CYPHER.Weight.LightShort", damage: 2 },
  medium: { label: "CYPHER.Weight.Medium", short: "CYPHER.Weight.MediumShort", damage: 4 },
  heavy: { label: "CYPHER.Weight.Heavy", short: "CYPHER.Weight.HeavyShort", damage: 6 }
};

/** Armor weights: steps by which block rolls are eased and dodge rolls hindered. */
CYPHER.armorWeights = {
  light: { label: "CYPHER.Weight.Light", short: "CYPHER.Weight.LightShort", steps: 1 },
  medium: { label: "CYPHER.Weight.Medium", short: "CYPHER.Weight.MediumShort", steps: 2 },
  heavy: { label: "CYPHER.Weight.Heavy", short: "CYPHER.Weight.HeavyShort", steps: 3 }
};

/**
 * Weapon families some types use freely ("all axes", module 14 § type tables); each weapon of the
 * equipment compendium says which families it belongs to.
 */
CYPHER.weaponFamilies = {
  axe: "CYPHER.WeaponFamily.Axe",
  knife: "CYPHER.WeaponFamily.Knife",
  sword: "CYPHER.WeaponFamily.Sword",
  bladed: "CYPHER.WeaponFamily.Bladed",
  bow: "CYPHER.WeaponFamily.Bow",
  spear: "CYPHER.WeaponFamily.Spear",
  firearm: "CYPHER.WeaponFamily.Firearm",
  projectile: "CYPHER.WeaponFamily.Projectile",
  energy: "CYPHER.WeaponFamily.Energy",
  thrown: "CYPHER.WeaponFamily.Thrown",
  unarmed: "CYPHER.WeaponFamily.Unarmed"
};

/** Families of weapons that shoot: attacks with them are ranged even at immediate range (shotguns). */
CYPHER.rangedFamilies = ["projectile", "energy"];

/**
 * Cyphers are nonphysical by default; manifest cyphers are physical objects. The key "subtle" is
 * the previous edition's word for nonphysical, kept so stored data needs no migration.
 */
CYPHER.cypherKinds = {
  subtle: "CYPHER.CypherKind.Nonphysical",
  manifest: "CYPHER.CypherKind.Manifest"
};

/** Fixed level of a cypher by kind: nonphysical 4, manifest 6 (pp. 267-268). */
CYPHER.cypherLevels = { subtle: 4, manifest: 6 };

/** Power levels of manifest cyphers (p. 268), used by abilities that turn a cypher into a spell. */
CYPHER.cypherPowerLevels = {
  low: "CYPHER.CypherPower.Low",
  medium: "CYPHER.CypherPower.Medium",
  advanced: "CYPHER.CypherPower.Advanced",
  high: "CYPHER.CypherPower.High",
  ultra: "CYPHER.CypherPower.Ultra"
};

/** Price categories; each costs about ten times the previous one. */
CYPHER.prices = {
  inexpensive: "CYPHER.Price.Inexpensive",
  moderate: "CYPHER.Price.Moderate",
  expensive: "CYPHER.Price.Expensive",
  veryExpensive: "CYPHER.Price.VeryExpensive",
  exorbitant: "CYPHER.Price.Exorbitant"
};

/** Extra damage per level of Effort spent on damage instead of easing an attack. */
CYPHER.effortDamage = 3;
// Effort on an area attack (explosives, etc.) adds less damage per level.
CYPHER.effortDamageArea = 2;

/**
 * Special d20 results. A 1 is a free GM intrusion; 17–20 add damage to a damaging attack that hits,
 * and a 19 or 20 can give a minor or major effect instead. A 20 also makes the action free.
 */
CYPHER.specialRolls = {
  1: { intrusion: true },
  17: { damage: 1 },
  18: { damage: 2 },
  19: { damage: 3, effect: "minor" },
  20: { damage: 4, effect: "major", free: true }
};

/**
 * Experience points earned and spent at the table. A GM intrusion gives the player 2 XP, one of which
 * they pass to another player; a roll of 1 is a free intrusion with no XP. Rerolls and player intrusions
 * cost 1 XP each, and so does every character arc after the first. A lucky shot costs 1 XP.
 */
/** Tasks an NPC's modifications can apply to, as label keys. */
CYPHER.npcModificationTasks = Object.fromEntries(
  [
    "attack",
    "mightDefense",
    "speedDefense",
    "intellectDefense",
    "initiative",
    "perception",
    "stealth",
    "interaction",
    "other"
  ].map(key => [key, `CYPHER.Actor.NPC.Modification.${key}`])
);

CYPHER.xp = {
  gmIntrusion: 2,
  groupIntrusion: 1,
  intrusionShare: 1,
  reroll: 1,
  playerIntrusion: 1,
  newArc: 1,
  luckyShot: 1
};

/** A lucky shot's attack is hindered by four steps (p. 315). */
CYPHER.luckyShotHinder = 4;

/** Each step an initiative roll is eased or hindered counts as ±3 on the d20. */
CYPHER.initiativeStep = 3;

/** Bonus to a one-action recovery taken as a Last action. */
CYPHER.lastActionRecoveryBonus = 2;

/** Might cost to rally one wound (Edge does not apply). Major wounds rally only in superheroic games. */
CYPHER.rally = { minor: 2, moderate: 5, major: 10 };

/** Difficulty of the Intellect (healing) task to treat one wound. */
CYPHER.treatment = { minor: 0, moderate: 3, major: 6 };

/**
 * Optional rules for real-world action games (p. 35), each a world setting apart from the genre: the GM
 * may use them in action, rescue or any other game. Action Wounds adds wound boxes per severity; Wound
 * Treatment replaces the genre's treatment times.
 */
CYPHER.actionWounds = { minor: 2, moderate: 1, major: 0 };
CYPHER.actionTreatment = ["lastAction", "oneMinute", "tenMinutes"];

/**
 * Colour themes for the system's windows and chat cards, chosen per user (setting `sheetTheme`). Each key
 * other than `default` matches a `body.cypher-theme-<key>` block in styles/tokens.css. A module may add a
 * theme by adding a key here during init and shipping the matching CSS block.
 */
CYPHER.sheetThemes = {
  default: { label: "CYPHER.SheetTheme.Default" },
  ruin: { label: "CYPHER.SheetTheme.Ruin" },
  synth: { label: "CYPHER.SheetTheme.Synth" }
};

/** Optional rule: Splitting XP (p. 314). A reminder on the sheet only; the system never blocks a spend. */
CYPHER.xpSplit = {
  off: { label: "CYPHER.XPSplit.Off" },
  half: { label: "CYPHER.XPSplit.Half", hint: "CYPHER.XPSplit.HalfHint" },
  source: { label: "CYPHER.XPSplit.Source", hint: "CYPHER.XPSplit.SourceHint" }
};

/** Difficulty of the Might task to remove a major wound with a ten-hour rest. */
CYPHER.restMajorDifficulty = 6;

/** Durations used by treatment times. */
CYPHER.durations = {
  lastAction: "CYPHER.Duration.LastAction",
  oneMinute: "CYPHER.Duration.OneMinute",
  tenMinutes: "CYPHER.Duration.TenMinutes",
  oneHour: "CYPHER.Duration.OneHour",
  oneWeek: "CYPHER.Duration.OneWeek"
};

/**
 * Genres (the book's subgenres), with the suggested time to treat a minor, moderate and major wound,
 * the genre ability lists their characters choose from (none named: every list) and the item genre
 * tags they offer at creation (`tags` null: every item; missing: the genre's own key).
 */
CYPHER.genres = {
  standard: { label: "CYPHER.Genre.Standard", treatment: ["oneMinute", "tenMinutes", "oneHour"], tags: null },
  realWorld: {
    label: "CYPHER.Genre.RealWorld",
    treatment: ["tenMinutes", "oneHour", "oneWeek"],
    realWorld: true,
    rules: { actionWounds: true, actionTreatment: true }
  },
  dungeonFantasy: {
    label: "CYPHER.Genre.DungeonFantasy",
    treatment: ["oneMinute", "tenMinutes", "oneHour"],
    abilities: ["fantasy"]
  },
  swordsSorcery: {
    label: "CYPHER.Genre.SwordsSorcery",
    treatment: ["oneMinute", "tenMinutes", "oneHour"],
    abilities: ["fantasy"]
  },
  epicFantasy: {
    label: "CYPHER.Genre.EpicFantasy",
    treatment: ["tenMinutes", "oneHour", "oneWeek"],
    abilities: ["fantasy"]
  },
  hardSciFi: {
    label: "CYPHER.Genre.HardSciFi",
    treatment: ["tenMinutes", "oneHour", "oneWeek"],
    abilities: ["scifi"]
  },
  spaceOpera: {
    label: "CYPHER.Genre.SpaceOpera",
    treatment: ["lastAction", "oneMinute", "tenMinutes"],
    abilities: ["scifi"]
  },
  postapocalypse: {
    label: "CYPHER.Genre.Postapocalypse",
    treatment: ["tenMinutes", "oneHour", "oneWeek"],
    abilities: ["scifi"]
  },
  superhero: {
    label: "CYPHER.Genre.Superhero",
    treatment: ["lastAction", "oneMinute", "tenMinutes"],
    abilities: ["fantasy", "scifi"],
    rules: { majorRally: true, reallyImpossible: true }
  }
};

/**
 * The Rules menu's groups, in order (see module/rules/rule-variants.mjs).
 */
CYPHER.ruleGroups = ["genre", "core", "addOns"];

/**
 * The optional rules, genre and add-ons the GM sets in the Rules menu, in menu order. Each is a world
 * setting with the same key (`config: false`); labels are `CYPHER.Rules.<Key>.Name/Hint`. `choices`
 * names the CYPHER map a choice reads; `page` is the printed page the hint cites.
 */
CYPHER.optionalRules = {
  genre: {
    type: "choice",
    group: "genre",
    choices: "genres",
    default: "standard",
    page: "Character Rulebook p. 31"
  },
  showAllGenres: { type: "boolean", group: "genre", default: false, page: "" },
  desperateActions: { type: "boolean", group: "core", default: false, page: "Character Rulebook p. 33" },
  actionWounds: { type: "boolean", group: "core", default: false, page: "Character Rulebook p. 33" },
  actionTreatment: { type: "boolean", group: "core", default: false, page: "Character Rulebook p. 33" },
  xpSplit: {
    type: "choice",
    group: "core",
    choices: "xpSplit",
    default: "off",
    page: "Character Rulebook p. 312"
  },
  majorRally: { type: "boolean", group: "core", default: false, page: "Character Rulebook p. 126" },
  reallyImpossible: { type: "boolean", group: "core", default: false, page: "Character Rulebook p. 137" },
  weakness: { type: "boolean", group: "core", default: false, page: "GM's Guide p. 49" },
  graduatedSuccess: { type: "boolean", group: "core", default: false, page: "GM's Guide p. 52" },
  magic: { type: "boolean", group: "addOns", default: false, page: "GM's Guide p. 123" },
  horror: { type: "boolean", group: "addOns", default: false, page: "GM's Guide p. 127" }
};

/**
 * What each genre add-on opens in the pickers, whatever the genre: items whose `flags.cypher.tags`
 * hold one of `flagTags`, the genre ability lists in `abilities`, and artifacts tagged with one of
 * `artifactGenres`. Magic: GM's Guide p. 123.
 */
CYPHER.addOns = {
  magic: {
    flagTags: ["magic"],
    abilities: ["fantasy"],
    artifactGenres: ["dungeonFantasy", "swordsSorcery", "epicFantasy"]
  }
};

/** Defense tasks against attacks. */
CYPHER.defenses = {
  block: { label: "CYPHER.Defense.Block", stat: "might" },
  dodge: { label: "CYPHER.Defense.Dodge", stat: "speed" }
};

/** Defenses that roll a stat instead of a block or dodge, by stat (p. 307). */
CYPHER.statDefenses = {
  might: "CYPHER.Defense.Might",
  speed: "CYPHER.Defense.Speed",
  intellect: "CYPHER.Defense.Intellect"
};

/**
 * Active Effect ends the recoveries fire: an effect "until you use a ten-minute or longer recovery" has
 * `duration.expiry` set to the ten-minute event. Keyed by the shortest recovery that ends it.
 */
CYPHER.recoveryExpiry = {
  tenMinutes: { event: "cypher.recovery.tenMinutes", label: "CYPHER.Effect.Expiry.TenMinutes" },
  oneHour: { event: "cypher.recovery.oneHour", label: "CYPHER.Effect.Expiry.OneHour" },
  tenHours: { event: "cypher.recovery.tenHours", label: "CYPHER.Effect.Expiry.TenHours" }
};

/**
 * The data paths an Active Effect change may target, by Actor type: the effect editor offers them. Each
 * label is formatted with `name`, the localized `nameKey`.
 */
CYPHER.effectKeys = {
  character: [
    ...Object.entries(CYPHER.stats).flatMap(([stat, nameKey]) => [
      { key: `system.pools.${stat}.max`, label: "CYPHER.Effect.Key.PoolMax", nameKey },
      { key: `system.pools.${stat}.edge`, label: "CYPHER.Effect.Key.Edge", nameKey }
    ]),
    { key: "system.effort", label: "CYPHER.Effect.Key.Effort" },
    ...Object.entries(CYPHER.wounds).map(([severity, { label: nameKey }]) => ({
      key: `system.wounds.${severity}.max`,
      label: "CYPHER.Effect.Key.WoundMax",
      nameKey
    })),
    { key: "system.recoveries.bonus", label: "CYPHER.Effect.Key.RecoveryBonus" },
    { key: "system.cypherLimit", label: "CYPHER.Effect.Key.CypherLimit" }
  ],
  npc: [
    { key: "system.level", label: "CYPHER.Effect.Key.Level" },
    { key: "system.armor", label: "CYPHER.Effect.Key.Armor" },
    { key: "system.health.max", label: "CYPHER.Effect.Key.HealthMax" }
  ]
};

/**
 * Scopes of the rule change types (`cypher.ease` and the others), offered in the effect editor's key list.
 * Any other text is a tag matched against the picked skill's name.
 */
CYPHER.effectScopes = [
  "all",
  "might",
  "speed",
  "intellect",
  "defense",
  "defense:might",
  "defense:speed",
  "defense:intellect",
  "defense:block",
  "defense:dodge",
  "attack",
  "attack:melee",
  "attack:ranged",
  "attack:light",
  "attack:medium",
  "attack:heavy",
  ...Object.keys(CYPHER.weaponFamilies).map(family => `attack:${family}`),
  "attack:ability",
  "initiative",
  "item"
];

/**
 * The special-damage conditions (p. 304) on the token HUD. `core` reuses core's status of that id under
 * the book's name. Only dazed has a fixed number (every task hindered).
 */
CYPHER.statusEffects = [
  {
    id: "dazed",
    name: "CYPHER.Status.Dazed",
    img: "icons/svg/daze.svg",
    changes: [{ type: "cypher.hinder", key: "all", value: "1" }]
  },
  { id: "stunned", core: "stun", name: "CYPHER.Status.Stunned" },
  { id: "poisoned", core: "poison", name: "CYPHER.Status.Poison" },
  { id: "diseased", core: "disease", name: "CYPHER.Status.Disease" },
  { id: "paralyzed", core: "paralysis", name: "CYPHER.Status.Paralysis" }
];

/** Kinds of creature ability: an attack or an action the NPC uses, or a passive one that is only read. */
CYPHER.creatureAbilityKinds = {
  attack: "CYPHER.CreatureAbility.Kind.attack",
  action: "CYPHER.CreatureAbility.Kind.action",
  passive: "CYPHER.CreatureAbility.Kind.passive"
};

/**
 * When an attack's follow-up abilities start on a defender: once the attack hurt them, or also when it
 * only touched them (blocked but not dodged), since a touch attack's extra effects survive a block (p. 306).
 */
CYPHER.followUpTriggers = {
  damage: "CYPHER.CreatureAbility.Then.damage",
  touch: "CYPHER.CreatureAbility.Then.touch"
};

/** The automation groups, in the menu's order. Each one is a world setting `automation.<key>`. */
CYPHER.automationKeys = [
  "spendCosts",
  "characterOptions",
  "advanceTier",
  "useCyphers",
  "endEffects",
  "applyEffects",
  "recoveryResults",
  "defenseResults",
  "treatmentResults",
  "ruleRows",
  "depletion",
  "markDefeated",
  "damageOnHit",
  "promptDefense",
  "openRollRequests",
  "effectsOnTargets",
  "followUps"
];

/** The Automation menu's groups (see module/rules/automation.mjs): labels and hints, in menu order. */
CYPHER.automation = Object.fromEntries(
  CYPHER.automationKeys.map(key => {
    const name = `${key.charAt(0).toUpperCase()}${key.slice(1)}`;
    return [
      key,
      { label: `CYPHER.Setting.Automation.${name}.Name`, hint: `CYPHER.Setting.Automation.${name}.Hint` }
    ];
  })
);
