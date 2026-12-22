import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { CYPHER } from "../module/config.mjs";
import { add, dice, installFoundry, resetWorld } from "./helpers/foundry.mjs";

/** An ability that attacks, from its item to its card: the real `Item#roll` and `Actor#rollTask`. */
let automated = false;
vi.mock("../module/settings.mjs", () => ({
  SYSTEM_ID: "cypher",
  automation: key => (key === "damageOnHit" ? automated : true),
  currentLimits: actor => ({ maxDifficulty: 10, maxEffort: 6, effort: actor.system.effort }),
  getSetting: () => false,
  horrorRange: () => 0
}));
vi.mock("../module/applications/roll-request.mjs", () => ({ default: {} }));
vi.mock("../module/applications/recovery-dialog.mjs", () => ({ default: {} }));
vi.mock("../module/chat/effect-cards.mjs", () => ({ postItemEffects: async () => {} }));

let CypherActor, CypherItem, TaskRoll, applied;

beforeAll(async () => {
  installFoundry();
  class Document {
    constructor(data) {
      Object.assign(this, data);
    }
    async update(changes) {
      for (const [path, value] of Object.entries(changes)) {
        const keys = path.split(".");
        const last = keys.pop();
        keys.reduce((at, key) => at[key], this)[last] = value;
      }
    }
  }
  globalThis.Actor = class extends Document {};
  globalThis.Item = class extends Document {};
  globalThis.ChatMessage = { implementation: { getSpeaker: () => ({}) } };
  resetWorld(CYPHER);
  ({ default: CypherActor } = await import("../module/documents/actor.mjs"));
  ({ default: CypherItem } = await import("../module/documents/item.mjs"));
  ({ default: TaskRoll } = await import("../module/rolls/task-roll.mjs"));
  TaskRoll.prototype.toMessage = async () => ({ id: "card", getFlag: () => undefined });
});

beforeEach(() => {
  resetWorld(CYPHER);
  automated = false;
  applied = add("Token.wolf", { name: "wolf" });
  globalThis.game.user.targets = new Set([{ document: applied }]);
});

const pool = { value: 10, max: 10, edge: 1 };

function mage({ appliedRules = [] } = {}) {
  const itemTypes = { type: [], armor: [], skill: [] };
  const actor = new CypherActor({
    uuid: "Actor.mage",
    type: "character",
    items: new Map(),
    system: {
      effort: 3,
      xp: 0,
      hindrance: 0,
      wounds: {},
      superhero: { rank: 0 },
      proficiencies: { weapons: [], armor: [] },
      pools: { might: { ...pool }, speed: { ...pool }, intellect: { ...pool } }
    }
  });
  Object.defineProperty(actor, "itemTypes", { value: itemTypes });
  Object.defineProperty(actor, "appliedRules", { value: appliedRules });
  return actor;
}

const ability = (actor, attack = {}, cost = {}) =>
  new CypherItem({
    id: "blast",
    uuid: "Actor.mage.Item.blast",
    name: "Blast",
    type: "ability",
    actor,
    system: {
      cost: { value: 1, plus: true, pools: { first: () => "intellect" }, ...cost },
      activation: "action",
      attack: { enabled: true, damage: 4, area: false, ignoreArmor: false, ...attack }
    }
  });

const roll = async (item, die, options = {}) => {
  dice.push(die);
  const result = await item.roll({ dialog: false, difficulty: 3, ...options });
  return { task: result.task, card: TaskRoll.cardContext(result.task, result.outcome, result.die) };
};

describe("an ability that attacks", () => {
  it("deals its damage on a hit, with Apply damage and its targets", async () => {
    const { task, card } = await roll(ability(mage()), 10);
    expect(task).toMatchObject({ damage: 4, targets: ["Token.wolf"], ignoreArmor: false, cost: 0 });
    expect(card).toMatchObject({ damage: 4, applyShown: true });
    expect((await roll(ability(mage()), 2)).card.damage).toBeNull();
  });

  it("adds the 17–20 bonus, or the effect instead", async () => {
    expect((await roll(ability(mage()), 18)).card.damage).toBe(6);
    expect((await roll(ability(mage()), 19)).card).toMatchObject({ damage: 7, effectDamage: 4 });
  });

  it("takes Effort on damage: 3 per level, 2 on an area attack", async () => {
    const effort = { damage: 2 };
    expect((await roll(ability(mage()), 10, { effort })).task.damage).toBe(10);
    const fireball = ability(mage(), { damage: 3, area: true, ignoreArmor: true });
    expect((await roll(fireball, 10, { effort })).task).toMatchObject({
      damage: 7,
      area: true,
      ignoreArmor: true
    });
  });

  it("charges Effort on the ability's own options, with no other result", async () => {
    const actor = mage();
    const { task } = await roll(ability(actor), 10, { effort: { ability: 1, damage: 1 } });
    // 1 for the ability and 5 for two levels, less the Edge.
    expect(task).toMatchObject({ cost: 5, damage: 7, steps: 0 });
    expect(actor.system.pools.intellect.value).toBe(5);
    // No "+" in the cost: no such options.
    const plain = await roll(ability(mage(), {}, { plus: false }), 10, { effort: { ability: 1 } });
    expect(plain.task).toMatchObject({ cost: 0, effort: { ability: 0 } });
  });

  it("takes a bonus to abilities, and none for weapons", async () => {
    const bonus = key => ({ type: "cypher.damage", key, value: 1, name: "Power Prowess" });
    const actor = mage({ appliedRules: [bonus("attack:ability"), bonus("attack:melee")] });
    expect((await roll(ability(actor), 10)).task.damage).toBe(5);
  });

  it("has no damage, bonus or Effort on it when it deals none", async () => {
    const { task, card } = await roll(ability(mage(), { damage: null }), 19, { effort: { damage: 1 } });
    expect(task).toMatchObject({ damage: null, cost: 0, targets: ["Token.wolf"] });
    expect(card).toMatchObject({ damage: null, effectDamage: null });
  });

  it("follows Damage on hit like a weapon", async () => {
    expect((await roll(ability(mage()), 10)).task.autoDamage).toBe(false);
    automated = true;
    expect((await roll(ability(mage()), 10)).task.autoDamage).toBe(true);
  });

  it("rolls as before when it isn't an attack", async () => {
    const { task, card } = await roll(ability(mage(), { enabled: false }), 19, { effort: { damage: 1 } });
    expect(task).toMatchObject({ damage: null, targets: [], cost: 0 });
    expect(card.damage).toBeNull();
  });
});
