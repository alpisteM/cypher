import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { CYPHER } from "../module/config.mjs";
import { installFoundry, resetWorld } from "./helpers/foundry.mjs";

let applySentenceBenefits;
beforeAll(async () => {
  installFoundry();
  globalThis.foundry.utils.isEmpty = value => !Object.keys(value).length;
  ({ applySentenceBenefits } = await import("../module/documents/sentence.mjs"));
});
beforeEach(() => resetWorld(CYPHER));

/** A character holding one species that gives 3 Might, with stored and derived Pools of their own. */
function character(source, derived) {
  const pools = might => ({
    might,
    speed: { value: 9, max: 9, edge: 0 },
    intellect: { value: 9, max: 9, edge: 0 }
  });
  const wounds = { minor: { max: 3 }, moderate: { max: 2 }, major: { max: 1 } };
  const flags = {};
  const item = {
    id: "species",
    uuid: "Actor.a.Item.species",
    type: "species",
    system: {
      pools: { might: 3, speed: 0, intellect: 0 },
      wounds: { minor: 0, moderate: 0, major: 0 },
      poolChoices: [],
      edge: 0,
      skills: [],
      abilities: []
    },
    getFlag: (_scope, key) => flags[key],
    setFlag: async (_scope, key, value) => (flags[key] = value)
  };
  return {
    item,
    updates: [],
    items: new Map([[item.id, item]]),
    itemTypes: { skill: [] },
    system: { tier: 1, pools: pools(derived), proficiencies: { weapons: new Set(), armor: new Set() } },
    _source: { system: { pools: pools(source), wounds } },
    async update(changes) {
      this.updates.push(changes);
    }
  };
}

describe("applySentenceBenefits", () => {
  it("adds a Pool bonus to the maximum and the points", async () => {
    const actor = character({ value: 8, max: 10, edge: 0 }, { value: 8, max: 10, edge: 0 });
    await applySentenceBenefits(actor, actor.item);
    expect(actor.updates).toEqual([{ "system.pools.might.max": 13, "system.pools.might.value": 11 }]);
  });

  it("keeps the points an effect's lower maximum hides (INT-34)", async () => {
    const actor = character({ value: 10, max: 10, edge: 0 }, { value: 6, max: 6, edge: 0 });
    await applySentenceBenefits(actor, actor.item);
    expect(actor.updates).toEqual([{ "system.pools.might.max": 13, "system.pools.might.value": 13 }]);
  });
});
