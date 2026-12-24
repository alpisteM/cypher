import { describe, expect, it } from "vitest";
import {
  sentenceParts,
  spentLine,
  abilityCostParts,
  abilityIsUsable,
  ANY_POOL,
  cypherKindLabel,
  cypherSlots,
  diceLine,
  equipmentLayout,
  factText,
  freeUseRows,
  groupRows,
  isAnyPool,
  itemFamily,
  newGrantChoice,
  orderParts,
  poolChoiceChips,
  powerIcon,
  readGrantChoice,
  readPoolChoices,
  resolveCostPools,
  ringPercent,
  stepParts,
  stepSources,
  stepValue,
  taskChoices,
  untickedLine
} from "../module/helpers/display.mjs";
import { resolveTask } from "../module/rules/task.mjs";

const STATS = ["might", "speed", "intellect"];

describe("taskChoices", () => {
  const options = {
    t: (key, data) => (data ? `${key} ${JSON.stringify(data)}` : key),
    stats: { might: "Might" },
    skillLevels: { trained: { label: "Trained", steps: 1 } }
  };
  const task = fields => ({
    stat: "might",
    skill: null,
    cost: 0,
    effort: { ease: 0, damage: 0, free: 0 },
    choices: { skillLevel: null, assets: 0, ease: 0, hinder: 0, woundHindrance: 0, rules: [] },
    ...fields
  });

  it("lists where each step came from, the other Effort and the cost, under a fixed title", () => {
    const result = taskChoices(
      task({
        skill: "Climbing",
        cost: 3,
        effort: { ease: 1, damage: 2, free: 1 },
        choices: {
          skillLevel: "trained",
          assets: 1,
          ease: 1,
          hinder: 2,
          woundHindrance: 1,
          rules: [
            { key: "heavy", reason: "CYPHER.Rule.Heavy", ease: 0, hinder: 0, assets: 0 },
            {
              key: "armorDodge",
              source: "Jacket",
              reason: "CYPHER.Rule.ArmorDodge",
              ease: 0,
              hinder: 1,
              assets: 0
            }
          ]
        }
      }),
      options
    );
    expect(result.summary).toBe("CYPHER.Task.Details");
    expect(result.rows).toEqual([
      {
        label: 'CYPHER.Task.Eased {"steps":4}',
        value:
          "Climbing (Trained) 1 · CYPHER.Task.SourceAssets 1 · CYPHER.Task.SourceEffort 1 · CYPHER.Task.SourceOther 1"
      },
      {
        label: 'CYPHER.Task.Hindered {"steps":4}',
        value: "Jacket 1 · CYPHER.Task.SourceWounds 1 · CYPHER.Task.SourceOther 2"
      },
      { label: "CYPHER.Task.EffortDamage", value: "2" },
      { label: "CYPHER.Task.FreeEffort", value: "1" },
      { label: "CYPHER.Task.Rule", value: "CYPHER.Rule.Heavy" },
      { label: "CYPHER.Task.CostLabel", value: "3 Might" }
    ]);
  });

  it("leaves out values at zero", () => {
    const { rows } = taskChoices(task({ choices: { assets: 2, ease: 0, hinder: 0 } }), options);
    expect(rows).toEqual([{ label: 'CYPHER.Task.Eased {"steps":2}', value: "CYPHER.Task.SourceAssets 2" }]);
  });

  it("caps free Effort at the levels applied", () => {
    const { rows } = taskChoices(task({ effort: { ease: 1, damage: 0, free: 3 } }), options);
    expect(rows).toContainEqual({ label: "CYPHER.Task.FreeEffort", value: "1" });
  });

  it("lists a rule stored before rules carried their steps as a plain rule", () => {
    const { rows } = taskChoices(
      task({ choices: { rules: [{ reason: "CYPHER.Rule.AllyHelps" }] } }),
      options
    );
    expect(rows).toEqual([{ label: "CYPHER.Task.Rule", value: "CYPHER.Rule.AllyHelps" }]);
  });

  it("returns null with no choice made and on a task stored before they were recorded", () => {
    expect(taskChoices(task({ skill: "Climbing" }), options)).toBeNull();
    expect(taskChoices(task({ choices: undefined, skill: "Climbing", cost: 3 }), options)).toBeNull();
  });
});

describe("stepSources", () => {
  const options = {
    t: (key, data) => (data ? `${key} ${JSON.stringify(data)}` : key),
    skillLevels: {
      inability: { label: "Inability", steps: -1 },
      practiced: { label: "Practiced", steps: 0 },
      specialized: { label: "Specialized", steps: 2 }
    }
  };

  it("is empty when nothing eases or hinders", () => {
    expect(stepSources({}, options)).toEqual([]);
    expect(stepSources({ skillName: "Jumping", skillLevel: "practiced" }, options)).toEqual([]);
  });

  it("counts an inability as a hindrance", () => {
    expect(stepSources({ skillName: "Swimming", skillLevel: "inability" }, options)).toEqual([
      { label: 'CYPHER.Task.Hindered {"steps":1}', value: "Swimming (Inability) 1" }
    ]);
  });

  it("names a rule by its source, translating it when it is a key", () => {
    const rules = [
      { key: "armorBlock", source: "Leather Jacket", ease: 1, hinder: 0, assets: 0 },
      { key: "areaDodge", source: "CYPHER.RuleSource.AreaDodge", ease: 0, hinder: 1, assets: 0 }
    ];
    expect(stepSources({ rules }, options)).toEqual([
      { label: 'CYPHER.Task.Eased {"steps":1}', value: "Leather Jacket 1" },
      { label: 'CYPHER.Task.Hindered {"steps":1}', value: "CYPHER.RuleSource.AreaDodge 1" }
    ]);
  });

  it("agrees with resolveTask, asset limit included", () => {
    const rules = [{ key: "allyHelps", source: "Ally", ease: 0, hinder: 0, assets: 1 }];
    const rows = stepSources({ assets: 2, effortEase: 1, hinder: 1, wounds: 1, rules }, options);
    const { steps } = resolveTask({
      difficulty: 5,
      assets: 3,
      effort: { ease: 1 },
      hinder: 2
    });
    expect(rows.map(row => row.label)).toEqual([
      'CYPHER.Task.Eased {"steps":3}',
      'CYPHER.Task.Hindered {"steps":2}'
    ]);
    expect(rows[0].value).not.toContain("Ally");
    expect(steps).toBe(3 - 2);
  });
});

describe("stepParts", () => {
  const options = {
    t: key => key,
    skillLevels: {
      inability: { label: "Inability", steps: -1 },
      trained: { label: "Trained", steps: 1 }
    }
  };

  it("lists each source on its own, eased and hindered apart", () => {
    expect(
      stepParts(
        { skillName: "Climbing", skillLevel: "trained", assets: 1, effortEase: 2, hinder: 1 },
        options
      )
    ).toEqual({
      eased: [
        { label: "Climbing (Trained)", steps: 1 },
        { label: "CYPHER.Task.SourceAssets", steps: 1 },
        { label: "CYPHER.Task.SourceEffort", steps: 2 }
      ],
      hindered: [{ label: "CYPHER.Task.SourceOther", steps: 1 }]
    });
  });

  it("puts an inability among the hindrances", () => {
    expect(stepParts({ skillName: "Swimming", skillLevel: "inability" }, options)).toEqual({
      eased: [],
      hindered: [{ label: "Swimming (Inability)", steps: 1 }]
    });
  });
});

describe("freeUseRows", () => {
  const WEIGHTS = {
    light: { label: "Light", short: "L" },
    medium: { label: "Medium", short: "M" },
    heavy: { label: "Heavy", short: "H" }
  };

  it("marks the recorded weights", () => {
    const rows = freeUseRows(WEIGHTS, new Set(["medium"]));
    expect(rows.map(row => row.on)).toEqual([false, true, false]);
    expect(rows.some(row => row.fixed)).toBe(false);
  });

  it("always marks a fixed weight, even when it isn't recorded", () => {
    const [light, medium] = freeUseRows(WEIGHTS, [], { always: ["light"] });
    expect(light).toEqual({ key: "light", label: "Light", short: "L", on: true, fixed: true });
    expect(medium.on).toBe(false);
  });
});

describe("factText", () => {
  const options = { localize: key => `<${key}>`, yes: "Yes" };
  it("shows a true boolean and hides a false one", () => {
    expect(factText(true, options)).toBe("Yes");
    expect(factText(false, options)).toBe("");
  });
  it("hides empty values", () => {
    expect(factText(null, options)).toBe("");
    expect(factText("", options)).toBe("");
    expect(factText(new Set(), options)).toBe("");
  });
  it("keeps a zero", () => expect(factText(0, options)).toBe("0"));
  it("localizes a choice, from an object or a function", () => {
    expect(factText("a", { ...options, choices: { a: "KEY.A" } })).toBe("<KEY.A>");
    expect(factText("a", { ...options, choices: () => ({ a: "KEY.A" }) })).toBe("<KEY.A>");
  });
  it("leaves a value outside the choices or an array of choices as it is", () => {
    expect(factText("b", { ...options, choices: { a: "KEY.A" } })).toBe("b");
    expect(factText("a", { ...options, choices: ["a"] })).toBe("a");
  });
  it("joins a Set", () =>
    expect(factText(new Set(["a", "b"]), { ...options, choices: { a: "KEY.A" } })).toBe("<KEY.A>, b"));
});

describe("equipmentLayout", () => {
  it("leads a weapon with damage, weight and range", () =>
    expect(equipmentLayout("weapon").blocks).toEqual(["damage", "weight", "range"]));
  it("leads armor with weight", () => expect(equipmentLayout("armor").blocks).toEqual(["weight"]));
  it("gives gear no blocks: its price reads like a weapon's", () =>
    expect(equipmentLayout("equipment").blocks).toEqual([]));
  it.each([
    ["weapon", ["weight", "families", "damage", "range", "equipped", "price", "inabilityCancelled"]],
    ["armor", ["weight", "equipped", "price"]],
    ["equipment", ["shield", "equipped", "price"]]
  ])("loses no %s field but the quantity, which the header shows", (type, fields) => {
    const { blocks, rest } = equipmentLayout(type);
    expect([...blocks, ...rest].toSorted()).toEqual(fields.toSorted());
  });
});

describe("itemFamily", () => {
  it.each([
    ["descriptor", "sentence"],
    ["type", "sentence"],
    ["focus", "sentence"],
    ["species", "sentence"],
    ["ability", "ability"],
    ["skill", "skill"],
    ["cypher", "cypher"],
    ["artifact", "cypher"],
    ["equipment", "equipment"],
    ["weapon", "equipment"],
    ["armor", "equipment"]
  ])("%s is %s", (type, family) => expect(itemFamily(type)).toBe(family));
});

describe("orderParts", () => {
  const parts = { header: 1, details: 2, grants: 3, description: 4 };
  it("puts the sentence grants before the description", () =>
    expect(Object.keys(orderParts({ header: 1, grants: 3, description: 4 }, "sentence"))).toEqual([
      "header",
      "grants",
      "description"
    ]));
  it.each(["ability", "skill", "cypher", "equipment"])("puts the %s details first", family =>
    expect(Object.keys(orderParts({ header: 1, details: 2, description: 4 }, family))).toEqual([
      "header",
      "details",
      "description"
    ])
  );
  it("keeps only the parts present", () =>
    expect(orderParts(parts, "sentence")).not.toHaveProperty("details"));
});

describe("cypherKindLabel", () => {
  it("names a nonphysical cypher just Cypher", () =>
    expect(cypherKindLabel({ kind: "subtle", powerBoost: false })).toBe("CYPHER.CypherKind.Cypher"));
  it("names a manifest cypher", () =>
    expect(cypherKindLabel({ kind: "manifest", powerBoost: false })).toBe(
      "CYPHER.CypherKind.ManifestCypher"
    ));
  it.each(["subtle", "manifest"])("names a %s power boost by the boost", kind =>
    expect(cypherKindLabel({ kind, powerBoost: true })).toBe("CYPHER.CypherKind.PowerBoostCypher")
  );
});

describe("poolChoiceChips", () => {
  it("shows a choice of Pools as one chip", () =>
    expect(poolChoiceChips([{ points: 2, stats: ["speed", "might"] }], stat => stat)).toEqual([
      { text: "+2 speed / might" }
    ]));
  it("has no chips with no choices", () => expect(poolChoiceChips(undefined, stat => stat)).toEqual([]));
});

describe("powerIcon", () => {
  it("gives the key of a power level's icon", () =>
    expect(powerIcon("medium")).toBe("CYPHER.CypherPower.Icon.Medium"));
  it("has no icon without a power level", () => expect(powerIcon("")).toBeNull());
});

describe("abilityIsUsable", () => {
  const free = { value: 0, plus: false };
  it("is false for a perpetual ability with no cost", () =>
    expect(abilityIsUsable({ activation: "perpetual", cost: free })).toBe(false));
  it("is true for any other activation", () =>
    expect(abilityIsUsable({ activation: "action", cost: free })).toBe(true));
  it("is true for a perpetual ability with a cost", () => {
    expect(abilityIsUsable({ activation: "perpetual", cost: { value: 2, plus: false } })).toBe(true);
    expect(abilityIsUsable({ activation: "perpetual", cost: { value: 0, plus: true } })).toBe(true);
  });
  it("is true for one that attacks", () =>
    expect(abilityIsUsable({ activation: "perpetual", cost: free, attack: { enabled: true } })).toBe(true));
});

describe("abilityCostParts", () => {
  it("returns null without a cost", () =>
    expect(abilityCostParts({ value: 0, plus: false, pools: [] }, STATS)).toBeNull());
  it("keeps a plus-only cost", () =>
    expect(abilityCostParts({ value: 0, plus: true, pools: ["speed"] }, STATS).plus).toBe(true));
  it("orders the Pools by stat", () =>
    expect(abilityCostParts({ value: 2, plus: false, pools: ["intellect", "speed"] }, STATS).pools).toEqual([
      "speed",
      "intellect"
    ]));
  it("flags every Pool as any", () =>
    expect(abilityCostParts({ value: 1, plus: false, pools: STATS }, STATS).any).toBe(true));
});

describe("isAnyPool", () => {
  it("is true with every Pool, in any order", () =>
    expect(isAnyPool(["speed", "intellect", "might"], STATS)).toBe(true));
  it("accepts a Set", () => expect(isAnyPool(new Set(STATS), STATS)).toBe(true));
  it("is false with some Pools", () => expect(isAnyPool(["might", "speed"], STATS)).toBe(false));
  it("is false with no Pool", () => expect(isAnyPool([], STATS)).toBe(false));
});

describe("resolveCostPools", () => {
  it("keeps a plain selection", () => expect(resolveCostPools(["might"], STATS, false)).toEqual(["might"]));
  it("turns Any into every Pool", () => expect(resolveCostPools([ANY_POOL], STATS, false)).toEqual(STATS));
  it("lets Any win when picked over Pools", () =>
    expect(resolveCostPools(["might", ANY_POOL], STATS, false)).toEqual(STATS));
  it("lets a Pool replace an existing Any", () =>
    expect(resolveCostPools([ANY_POOL, "speed"], STATS, true)).toEqual(["speed"]));
  it("keeps Any when nothing else changed", () =>
    expect(resolveCostPools([ANY_POOL], STATS, true)).toEqual(STATS));
  it("clears when Any is removed", () => expect(resolveCostPools([], STATS, true)).toEqual([]));
});

describe("stepValue", () => {
  it("adds the delta", () => expect(stepValue(5, 1, { max: 10 })).toBe(6));
  it("stops at max", () => expect(stepValue(10, 1, { max: 10 })).toBe(10));
  it("stops at 0", () => expect(stepValue(0, -1)).toBe(0));
  it("has no upper bound by default (XP)", () => expect(stepValue(99, 1)).toBe(100));
  it("treats a missing value as 0", () => expect(stepValue(undefined, 1)).toBe(1));
});

describe("ringPercent", () => {
  it("is the share of max", () => expect(ringPercent(12, 14)).toBe(86));
  it("is 0 when max is 0", () => expect(ringPercent(3, 0)).toBe(0));
  it("never exceeds 100", () => expect(ringPercent(15, 10)).toBe(100));
  it("is 0 for a value that is not a number", () => {
    expect(ringPercent(Number.NaN, 10)).toBe(0);
    expect(ringPercent(undefined, 10)).toBe(0);
  });
  it("never goes below 0", () => expect(ringPercent(-2, 10)).toBe(0));
});

describe("cypherSlots", () => {
  it("lights one slot per cypher", () =>
    expect(cypherSlots(2, 3)).toEqual([
      { lit: true, over: false },
      { lit: true, over: false },
      { lit: false, over: false }
    ]));
  it("adds over slots past the limit", () =>
    expect(cypherSlots(4, 3).map(s => s.over)).toEqual([false, false, false, true]));
  it("is empty with no limit and no cyphers", () => expect(cypherSlots(0, 0)).toEqual([]));
});

describe("sentenceParts", () => {
  const blank = type => type.toUpperCase();
  it("puts the profession of a Real World character in place of the type, with no focus", () => {
    const parts = sentenceParts(
      {
        descriptors: [{ name: "Clever" }],
        species: null,
        type: null,
        focus: null,
        profession: "lawyer",
        realWorld: true
      },
      blank
    );
    expect(parts.words.map(word => word.label)).toEqual(["Clever", "lawyer"]);
    expect(parts.words[1]).toMatchObject({ type: "profession", profession: true, item: null });
    expect(parts.focus).toBeNull();
  });
  it("keeps a type and focus given later after the profession", () => {
    const parts = sentenceParts(
      {
        descriptors: [{ name: "Clever" }],
        species: null,
        type: { name: "Warrior" },
        focus: { name: "Fights Dirty" },
        profession: "lawyer",
        realWorld: false
      },
      blank
    );
    expect(parts.words.map(word => word.label)).toEqual(["Clever", "lawyer", "Warrior"]);
    expect(parts.focus.label).toBe("Fights Dirty");
  });
  it("lists the descriptors and type, with the focus apart", () => {
    const parts = sentenceParts(
      {
        descriptors: [{ name: "Agile" }, { name: "Tough" }],
        species: null,
        type: { name: "Warrior" },
        focus: { name: "Fights Dirty" }
      },
      blank
    );
    expect(parts.intro).toBe("CYPHER.Sheet.SentenceAn");
    expect(parts.is).toBe("CYPHER.Sheet.SentenceIsAn");
    expect(parts.words.map(word => word.label)).toEqual(["Agile", "Tough", "Warrior"]);
    expect(parts.words.map(word => !!word.and)).toEqual([false, true, false]);
    expect(parts.focus.label).toBe("Fights Dirty");
  });
  it("adds the species when there is one and names what is missing", () => {
    const parts = sentenceParts(
      { descriptors: [], species: { name: "Elf" }, type: null, focus: null },
      blank
    );
    expect(parts.intro).toBe("CYPHER.Sheet.SentenceA");
    expect(parts.words.map(word => word.label)).toEqual(["DESCRIPTOR", "Elf", "TYPE"]);
    expect(parts.focus.label).toBe("FOCUS");
  });
  it("joins several active foci with and", () => {
    const first = { name: "Fights Dirty" };
    const second = { name: "Leads" };
    const parts = sentenceParts(
      {
        descriptors: [{ name: "Tough" }],
        species: null,
        type: { name: "Warrior" },
        focus: first,
        foci: [first, second]
      },
      blank
    );
    expect(parts.foci.map(word => word.label)).toEqual(["Fights Dirty", "Leads"]);
    expect(parts.foci.map(word => !!word.and)).toEqual([false, true]);
    expect(parts.foci[1].item).toBe(second);
    expect(parts.focus.label).toBe("Fights Dirty");
  });
  it("gives no focus words to a Real World character with no focus", () => {
    const parts = sentenceParts(
      {
        descriptors: [{ name: "Clever" }],
        species: null,
        type: null,
        focus: null,
        foci: [],
        profession: "lawyer",
        realWorld: true
      },
      blank
    );
    expect(parts.focus).toBeNull();
    expect(parts.foci).toEqual([]);
  });
  it("falls back to the single focus when foci is absent", () => {
    const parts = sentenceParts(
      { descriptors: [], species: null, type: null, focus: { name: "Leads" } },
      blank
    );
    expect(parts.foci.map(word => word.label)).toEqual(["Leads"]);
  });
});

describe("readPoolChoices", () => {
  const before = [{ points: 2, stats: ["might", "speed"] }];
  it("reads points and stats by row", () => {
    expect(readPoolChoices({ 0: { points: "3", stats: ["speed"] } }, before)).toEqual([
      { points: 3, stats: ["speed"] }
    ]);
  });
  it("keeps the Superheroics mark of a ticked row", () => {
    expect(readPoolChoices({ 0: { points: 4, stats: ["speed"], superheroics: true } }, before)).toEqual([
      { points: 4, stats: ["speed"], superheroics: true }
    ]);
  });
  it("keeps points at 1 or more", () => {
    expect(readPoolChoices({ 0: { points: "0", stats: ["speed"] } }, before)[0].points).toBe(1);
  });
  it("never stores a row offering no Pool", () => {
    expect(readPoolChoices({ 0: { points: 2, stats: [] } }, before)[0].stats).toEqual(["might", "speed"]);
  });
  it("drops a row with no Pool to fall back on", () => {
    const rows = { 0: { points: 2, stats: [] }, 1: { points: 3, stats: ["speed"] } };
    expect(readPoolChoices(rows, [])).toEqual([{ points: 3, stats: ["speed"] }]);
  });
  it("follows the numeric order of the rows", () => {
    const rows = { 10: { points: 1, stats: ["speed"] }, 2: { points: 2, stats: ["might"] } };
    expect(readPoolChoices(rows, []).map(row => row.points)).toEqual([2, 1]);
  });
  it("reads a stored Set as the previous stats", () => {
    const previous = [{ points: 2, stats: new Set(["intellect"]) }];
    expect(readPoolChoices({ 0: { points: 2 } }, previous)[0].stats).toEqual(["intellect"]);
  });
});

describe("grant choices", () => {
  it("a new choice is one weapon of any kind", () => {
    expect(newGrantChoice()).toEqual({
      uuid: null,
      quantity: 1,
      choose: { type: "weapon", weights: [], families: [] }
    });
  });
  it("only weapons keep family filters", () => {
    expect(readGrantChoice({ type: "armor", weights: ["medium"], families: ["axes"] })).toEqual({
      type: "armor",
      weights: ["medium"],
      families: []
    });
    expect(readGrantChoice({ type: "weapon", weights: ["light"] })).toEqual({
      type: "weapon",
      weights: ["light"],
      families: []
    });
  });
  it("plain equipment keeps no filter", () => {
    expect(readGrantChoice({ type: "equipment", weights: ["light"], families: ["axes"] })).toEqual({
      type: "equipment",
      weights: [],
      families: []
    });
  });
});

describe("untickedLine", () => {
  const t = (key, data) =>
    key === "CYPHER.Task.NotTicked" ? `Not ticked: ${data.rules}` : data ? `${key}(${data.steps})` : key;

  it("is null without detected rows left unticked", () => {
    expect(untickedLine({}, t)).toBeNull();
    expect(untickedLine({ choices: {} }, t)).toBeNull();
    expect(untickedLine({ choices: { unticked: [] } }, t)).toBeNull();
  });

  it("joins the reasons with semicolons", () => {
    const task = { choices: { unticked: [{ reason: "a.one" }, { reason: "a.two", data: { steps: 1 } }] } };
    expect(untickedLine(task, t)).toBe("Not ticked: a.one; a.two(1)");
  });
});

describe("spentLine", () => {
  it("is null when the cost was spent at the roll", () => {
    expect(spentLine({ stat: "might", cost: 3 }, {})).toBeNull();
    expect(spentLine({ stat: "might", cost: 3, costPending: true }, {})).toBeNull();
  });

  it("gives the amount for a cost spent at the roll with Spend from Pool", () => {
    expect(spentLine({ stat: "might", cost: 3, spend: true }, {})).toEqual({ amount: 3, stat: "might" });
  });

  it("is null once that cost was refunded, or on a 20", () => {
    expect(spentLine({ stat: "might", cost: 3, spend: true, costRefunded: true }, {})).toBeNull();
    expect(spentLine({ stat: "might", cost: 3, spend: true }, { free: true })).toBeNull();
  });

  it("gives the amount once the pending cost was spent", () => {
    expect(spentLine({ stat: "might", cost: 3, costPending: false }, {})).toEqual({
      amount: 3,
      stat: "might"
    });
  });

  it("is null for a free outcome or no cost", () => {
    expect(spentLine({ stat: "might", cost: 3, costPending: false }, { free: true })).toBeNull();
    expect(spentLine({ stat: "might", cost: 0, costPending: false }, {})).toBeNull();
  });
});

describe("diceLine", () => {
  it("shows one die alone", () => {
    expect(diceLine([4])).toBe("4");
  });

  it("shows every die and the one kept", () => {
    expect(diceLine([4, 6])).toBe("4, 6 (keeps 6)");
    expect(diceLine([6, 3])).toBe("6, 3 (keeps 6)");
  });
});

describe("taskChoices: base difficulty and spent cost", () => {
  const options = {
    t: key => key,
    stats: { might: "Might" },
    skillLevels: {}
  };
  const base = {
    stat: "might",
    skill: null,
    cost: 2,
    effort: { ease: 0, damage: 0, free: 0 },
    choices: { skillLevel: null, assets: 0, ease: 0, hinder: 0, woundHindrance: 0, rules: [] }
  };

  it("lists the base difficulty first when it changed, and not when it did not", () => {
    expect(taskChoices({ ...base, base: 4, difficulty: 1 }, options).rows[0]).toEqual({
      label: "CYPHER.Task.BaseDifficulty",
      value: "4"
    });
    const rows = taskChoices({ ...base, base: 3, difficulty: 3 }, options).rows;
    expect(rows.map(row => row.label)).not.toContain("CYPHER.Task.BaseDifficulty");
  });

  it("labels the cost row Spent once the cost was spent", () => {
    expect(taskChoices(base, { ...options, spent: true }).rows).toContainEqual({
      label: "CYPHER.Task.SpentLabel",
      value: "2 Might"
    });
    expect(taskChoices(base, options).rows).toContainEqual({
      label: "CYPHER.Task.CostLabel",
      value: "2 Might"
    });
  });
});

describe("groupRows", () => {
  const rows = [
    { name: "a", kind: "enabler" },
    { name: "b", kind: "action" },
    { name: "c", kind: "enabler" },
    { name: "d", kind: "odd" }
  ];
  it("groups in the given order, keeps the rows' order and leaves out empty groups", () => {
    const groups = groupRows(rows, row => row.kind, ["action", "firstAction", "enabler"]);
    expect(groups.map(({ key, rows }) => [key, rows.map(row => row.name)])).toEqual([
      ["action", ["b"]],
      ["enabler", ["a", "c"]],
      ["odd", ["d"]]
    ]);
  });
});
