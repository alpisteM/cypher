/**
 * What a set of sheets must provide on top of the base sheets (`base/`), by sheet. No Foundry globals:
 * the tests check Classic against it, and a module can check its own templates (`missingFromTemplates`).
 *
 * - `actions`: every action the set must offer (`data-action`), with the `data-*` attributes its
 *   handler reads from the element or, where marked "closest", from an ancestor.
 * - `optional`: actions the base also handles; the set may leave them out.
 * - `hooks`: attributes the base looks for besides those, and what each marks. `optionalHooks`: those the
 *   set may leave out, with the action or the state they serve.
 * - `fields`: input names the base reads in its own way. Any other input is named by its data path.
 * - `context`: what every part's context holds (`contextByType`: more of it, for some Item types).
 * - `sections`: what each context section adds; `SECTIONS` on the sheet says which part shows which.
 *   `gmSections`: what it also adds for a GM (`notMembers` in Edit mode only).
 * - `parts`: part ids with a meaning for the base.
 */

/** The Active Effects list (`effectsContext` in module/helpers/effects.mjs). */
const EFFECTS = {
  createEffect: [],
  toggleEffect: ["data-effect-id (closest)", "data-parent-id (closest)"],
  effectMenu: ["data-effect-id (closest)", "data-parent-id (closest)"]
};

const EFFECT_HOOKS = {
  "data-effect-id": "An effect's row: it opens the effect's menu on a right click."
};

/** Handled by Foundry itself. */
const IMAGE = { editImage: ["data-edit"] };
const MODE = { toggleMode: [] };

const ACTOR_OPTIONAL = {
  editItem: ["data-item-id (closest)"],
  deleteItem: ["data-item-id (closest)"],
  rollItem: ["data-item-id (closest)"],
  toggleEquipped: ["data-item-id (closest)"],
  createItem: ["data-type"],
  step: ["data-path", "data-delta", "data-max-path"]
};

const ACTOR_CONTEXT = ["actor", "system", "systemSource", "systemFields", "config", "maxLevel", "editable"];

/** The optional actor actions left once a sheet requires some of them. */
const optionalBut = (...required) =>
  Object.fromEntries(Object.entries(ACTOR_OPTIONAL).filter(([action]) => !required.includes(action)));

const pick = (...names) => Object.fromEntries(names.map(name => [name, ACTOR_OPTIONAL[name]]));

export const SHEET_CONTRACT = {
  character: {
    actions: {
      ...IMAGE,
      ...MODE,
      ...EFFECTS,
      ...pick("createItem", "rollItem", "toggleEquipped", "step"),
      rollStat: ["data-stat"],
      rollDefense: ["data-defense", "data-stat"],
      toggleWound: ["data-severity", "data-index"],
      rally: ["data-severity"],
      treat: ["data-severity"],
      useRecovery: ["data-key"],
      resetRecoveries: [],
      nonRestRecovery: [],
      spendXP: [],
      useCypher: ["data-item-id (closest)"],
      useArtifact: ["data-item-id (closest)"],
      toggleDescription: ["data-item-id (closest)"],
      itemMenu: ["data-item-row (closest)"],
      toggleFreeUse: ["data-kind", "data-weight"],
      buyAdvancement: ["data-key"],
      pickFreeAbility: ["data-kind"],
      newArc: [],
      arcEvent: ["data-event", "data-arc-id (closest)"],
      removeArc: ["data-arc-id (closest)"],
      openCreator: [],
      applyBenefits: ["data-item-id (closest)"],
      advanceTier: []
    },
    optional: optionalBut("createItem", "rollItem", "toggleEquipped", "step"),
    hooks: {
      ...EFFECT_HOOKS,
      "data-item-row": "An item's row, with its `data-item-id`: it opens the item's menu on a right click."
    },
    fields: ["system.arcs.<index>.<field>"],
    context: [
      ...ACTOR_CONTEXT,
      "isGM",
      "locked",
      "columns",
      "sentence",
      "unapplied",
      "pools",
      "wounds",
      "recoveries",
      "recoveryFormula",
      "recoveryBase",
      "cypherCount",
      "cypherSlots",
      "currencyName",
      "xpSplitHint",
      "superhero"
    ],
    sections: {
      abilities: ["abilities", "sentenceItems", "formerFoci", "descriptions"],
      skills: ["skills", "descriptions"],
      cyphers: ["cyphers", "artifacts", "artifactLevels", "descriptions"],
      equipment: [
        "weapons",
        "armor",
        "equipment",
        "hasShield",
        "gearColumns",
        "armorEffects",
        "weaponUse",
        "armorUse",
        "descriptions"
      ],
      advancement: ["advancements", "advanceTo", "pending", "arcs"],
      notes: ["enriched"],
      effects: ["effects"]
    },
    parts: {}
  },

  npc: {
    actions: {
      ...IMAGE,
      ...MODE,
      ...EFFECTS,
      ...pick("createItem"),
      addAttack: [],
      addModification: [],
      removeModification: ["data-modification-id (closest)"],
      resetHealth: [],
      useAbility: ["data-item-id (closest)"],
      showPortrait: []
    },
    optional: {
      ...optionalBut("createItem"),
      // A row's menu, on a set that marks its rows with `data-item-row`: Open, Send to chat, Delete.
      itemMenu: ["data-item-row (closest)"]
    },
    hooks: {
      ...EFFECT_HOOKS,
      "data-description": "On an ability's `<details>`, inside its `data-item-id`: stays open across renders."
    },
    fields: ["system.modificationList.<index>.<field>"],
    context: [
      ...ACTOR_CONTEXT,
      "locked",
      "target",
      "healthDiffers",
      "healthPct",
      "movementLabel",
      "modificationRows",
      "modificationTaskOptions",
      "attackRows",
      "abilityRows",
      "showAbilities",
      "enriched",
      "loreFields",
      "intrusion",
      "hasLore",
      "effects"
    ],
    sections: {},
    parts: { limited: "All that a user with limited permission sees: portrait, name and description." }
  },

  vehicle: {
    actions: {
      ...IMAGE,
      ...MODE,
      addPart: [],
      removePart: ["data-part-id (closest)"],
      stepLost: ["data-delta", "data-part-id (closest)"],
      stepExcess: ["data-delta", "data-part-id (closest)"],
      requestMight: ["data-part-id (closest)"]
    },
    // A set offers one of the two ways to damage: a box for the whole vehicle, or a button on each part.
    optional: { ...optionalBut(), applyDamage: [], damagePart: ["data-part-id (closest)"] },
    hooks: {
      "data-argument":
        "An input that is an action's argument, with no name: `kind` for addPart; `amount`, `part` and `ignoreArmor` for applyDamage."
    },
    optionalHooks: {
      "data-fold": "On a `<details>`, with a key of its own: `open.<key>` in the context keeps it open."
    },
    fields: ["system.parts.<index>.<field>"],
    context: [
      ...ACTOR_CONTEXT,
      "locked",
      "groups",
      "targets",
      "kinds",
      "status",
      "reference",
      "open",
      "enriched"
    ],
    sections: {},
    parts: { limited: "All that a user with limited permission sees: portrait, name and description." }
  },

  party: {
    actions: {
      ...MODE,
      openSheet: ["data-actor-id (closest)"],
      award: ["data-amount"],
      arcEvent: ["data-event", "data-arc-id (closest)", "data-actor-id (closest)"],
      addMember: ["data-actor-id"],
      removeMember: ["data-actor-id (closest)"],
      gmIntrusion: ["data-actor-id (closest), or none: the one marked character, or the group"],
      draw: [],
      choose: [],
      addItem: [],
      reroll: ["data-row-id (closest)"],
      discard: ["data-row-id (closest)"],
      discardAll: [],
      give: ["data-row-id (closest)"],
      reveal: ["data-row-id (closest), or none: the marked rows"],
      claim: ["data-row-id (closest)"],
      done: [],
      pick: ["data-actor-id", "data-row-id (closest)"],
      roll: ["data-row-id (closest)"],
      rollAll: [],
      withdraw: ["data-row-id (closest)"],
      awardAll: [],
      endAll: [],
      rollRequest: [],
      placeTokens: [],
      editPortrait: [],
      newDay: []
    },
    optional: { selectAll: [], groupIntrusion: [], selectAllAwards: [], revealAll: [] },
    optionalHooks: {
      "data-select-all":
        "A checkbox with the `selectAll` action: ticked with everyone marked, a dash with some.",
      "data-award-select": "A hidden award's checkbox, with its row id.",
      "data-award-all": "The checkbox that marks every hidden award.",
      "data-reveal": "The button that reveals the marked rows, disabled while nothing is marked.",
      "data-reveal-label": "Inside it, the text with the number marked."
    },
    hooks: {
      "data-select": "A character's checkbox, with their id. With none marked, the buttons act on everyone.",
      "data-party-name": "The input with the Party's name.",
      "data-drag-actor": "What drags a character, with their id.",
      "data-drop-awards": "Where an Item is dropped to become an award.",
      "data-description": "On an award's `<details>`, inside its `data-row-id`: stays open across renders.",
      "data-menu": "On the `<details>` of a floating menu, with a key of its own.",
      "data-menu-items": "Inside it, what floats. The set's CSS gives it `position: fixed`."
    },
    fields: [],
    context: ["document", "isGM", "editing", "awards", "tabs"],
    sections: {
      party: ["rows", "woundBoxes", "poolHeads"],
      advancement: ["rows", "advancementHeads", "colspan"],
      awards: ["rows", "canClaim", "isDone"]
    },
    gmSections: {
      party: ["notMembers"],
      awards: ["strip", "anyTie", "canAward", "awardLabel", "hiddenRows", "selectedCount", "allSelected"]
    },
    parts: { advancement: "Never rendered for a player (`GM_TABS`)." }
  },

  item: {
    actions: {
      ...IMAGE,
      ...MODE,
      ...EFFECTS,
      addGrantChoice: ["data-list"],
      addPoolChoice: [],
      openGrant: ["data-uuid"],
      removeGrant: ["data-list", "data-index"],
      removePoolChoice: ["data-index"],
      rollArtifactLevel: [],
      toggleFlowchart: []
    },
    optional: {},
    hooks: {
      ...EFFECT_HOOKS,
      "data-effect-mode": "On an effect's two selects, `applies` and `target`: how it applies and on whom.",
      "data-grant-list": "Where an Item is dropped to be granted, with the list's key.",
      "data-flowchart":
        "The flowchart partial's grid (templates/item/flowchart.hbs), whose lines are drawn over it."
    },
    fields: [
      "skillsText",
      "backgroundsText",
      "poolChoiceRows.<index>.<field>",
      "<list>Number.<index>",
      "<list>Choice.<index>.<field>",
      "abilitiesLinks.<index>",
      "abilitiesColumn.<index>"
    ],
    context: [
      "item",
      "system",
      "systemFields",
      "editable",
      "locked",
      "typeLabel",
      "quantityField",
      "details",
      "detailsHidden",
      "facts",
      "genreFacts",
      "warning",
      "weaponBlocks",
      "grants",
      "effects",
      "effectsHidden",
      "descriptionHidden",
      "enrichedDescription"
    ],
    contextByType: {
      ability: ["costText", "abilityTags"],
      cypher: ["kindText", "levelText", "powerIconText", "powerTooltip"],
      artifact: ["kindText", "levelText", "levelIsFormula", "formText", "canRollLevel"],
      equipment: ["blocks", "rest", "restFacts", "woundBlocks", "armorSteps"],
      weapon: ["blocks", "rest", "restFacts"],
      armor: ["blocks", "rest", "restFacts", "armorSteps"]
    },
    sections: {},
    parts: {}
  }
};

/**
 * What a set's templates leave out of the contract.
 * @param {keyof typeof SHEET_CONTRACT} sheet
 * @param {string[]} sources       The text of every template the sheet uses, partials included.
 * @param {object} [options]
 * @param {string[]} [options.elsewhere]  Actions the set offers in code, e.g. on the window's frame.
 * @returns {{actions: string[], hooks: string[]}}
 */
export function missingFromTemplates(sheet, sources, { elsewhere = [] } = {}) {
  const { actions, hooks } = SHEET_CONTRACT[sheet];
  const text = sources.join("\n");
  const offered = new Set([...offeredActions(text), ...elsewhere]);
  return {
    actions: Object.keys(actions).filter(action => !offered.has(action)),
    hooks: Object.keys(hooks).filter(hook => !new RegExp(`\\s${hook}(?=[\\s=>])`).test(text))
  };
}

/**
 * The actions a template offers. An action a partial gets as a parameter (`action="useCypher"`) counts,
 * as do the quoted words of an expression (`action=(ifThen usable "rollItem" "useArtifact")`).
 * @param {string} text
 * @returns {Set<string>}
 */
export function offeredActions(text) {
  const found = new Set();
  for (const [, value] of text.matchAll(/(?:^|[\s-])action="(\w+)"/g)) found.add(value);
  for (const [, expression] of text.matchAll(/\saction=\(([^)]*)\)/g)) {
    for (const [, word] of expression.matchAll(/"(\w+)"/g)) found.add(word);
  }
  return found;
}
