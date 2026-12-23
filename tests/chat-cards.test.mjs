import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { CYPHER } from "../module/config.mjs";
import { damageNPC } from "../module/rules/combat.mjs";
import { add, addMessage, dice, installFoundry, resetWorld, users } from "./helpers/foundry.mjs";

vi.mock("../module/settings.mjs", () => ({ SYSTEM_ID: "cypher", automation: () => true }));
vi.mock("../module/applications/roll-request.mjs", () => ({ default: {} }));
vi.mock("../module/applications/recovery-dialog.mjs", () => ({ default: {} }));

const { gm, assistant, ana, rui } = users;
let TaskRoll, runAction;

beforeAll(async () => {
  installFoundry();
  resetWorld(CYPHER);
  ({ default: TaskRoll } = await import("../module/rolls/task-roll.mjs"));
  ({ runAction } = await import("../module/chat/card-actions.mjs"));
  const { registerChat } = await import("../module/chat/_module.mjs");
  registerChat();
  const cards = {
    registerRollRequestCard: await import("../module/chat/roll-request-card.mjs"),
    registerUndoCard: await import("../module/chat/undo-card.mjs"),
    registerRerollCards: await import("../module/chat/reroll-cards.mjs"),
    registerEffectCards: await import("../module/chat/effect-cards.mjs"),
    registerAbilityCards: await import("../module/chat/ability-cards.mjs"),
    registerVehicleCard: await import("../module/chat/vehicle-card.mjs")
  };
  for (const [name, module] of Object.entries(cards)) module[name]();
});

beforeEach(() => resetWorld(CYPHER));

/* -------------------------------------------- */
/*  The world                                   */
/* -------------------------------------------- */

const wounds = () => ({
  minor: { value: 0, max: 3 },
  moderate: { value: 0, max: 2 },
  major: { value: 0, max: 1 }
});

const character = (id, owner, { xp = 5, ...data } = {}) =>
  add(`Actor.${id}`, {
    name: id,
    type: "character",
    owners: [owner.id],
    items: [],
    system: {
      xp,
      wounds: wounds(),
      pools: Object.fromEntries(["might", "speed", "intellect"].map(s => [s, { value: 5, max: 10 }]))
    },
    ...data
  });

/** An NPC and its token, which attacks target. */
function npc(id, health) {
  const actor = add(`Actor.${id}`, {
    name: id,
    type: "npc",
    system: { health: { value: health, max: health }, armor: 0 },
    async applyDamage(amount, { ignoreArmor } = {}) {
      const result = damageNPC(this.system.health.value, amount, { armor: this.system.armor, ignoreArmor });
      await this.update({ "system.health.value": result.health });
      return result;
    }
  });
  add(`Token.${id}`, {}).actor = actor;
  return actor;
}

/** A task card rolled by a player's character. */
function taskCard(id, { author = ana, die = 5, ...task } = {}) {
  const roll = TaskRoll.fromData({
    formula: "1d20",
    terms: [{ number: 1, results: [{ result: die, active: true }] }],
    total: die,
    options: {
      task: {
        actor: "Actor.kira",
        stat: "might",
        target: 9,
        cost: 0,
        damage: null,
        effort: { ease: 0, damage: 0, free: 0 },
        ...task
      }
    }
  });
  return addMessage(id, { author, rolls: [roll] });
}

const task = message => message.rolls[0].task;

/** A click by a user on another client: the active GM's client answers it. */
const ask = (user, action, message, data = {}) =>
  globalThis.CONFIG.queries["cypher.cardAction"]({ action, messageId: message.id, data }, { user });

const settle = promises => Promise.allSettled(promises).then(all => all.map(p => p.status));

const DENIED = "CYPHER.Warning.notAllowed";

/* -------------------------------------------- */
/*  Permissions                                 */
/* -------------------------------------------- */

/** Each action's card, its data, and who may do it. Rui owns another character and not the card. */
const PERMISSIONS = {
  applyDamage: { card: () => taskCard("m"), data: { targets: [] }, may: [gm, ana] },
  reroll: { card: () => taskCard("m"), data: { payer: "Actor.kira" }, may: [gm, ana] },
  taskVerdict: { card: () => taskCard("m", { target: null }), data: { verdict: "failure" }, may: [gm] },
  gmIntrusion: { card: () => taskCard("m"), may: [gm] },
  spendCost: { card: () => taskCard("m", { cost: 2, costPending: true }), may: [gm, ana] },
  refundCost: { card: () => taskCard("m", { cost: 2, spend: true }), may: [gm, ana] },
  pushWound: { card: () => taskCard("m", { pushPending: true }), may: [gm, ana] },
  healTreatment: {
    card: () =>
      taskCard("m", {
        die: 15,
        treatPending: { patient: "Actor.kira", patientName: "Kira", severity: "minor" }
      }),
    may: [gm, ana]
  },
  shareXP: { card: () => gmIntrusionCard(), data: { recipient: "Actor.taro" }, may: [gm, ana] },
  acceptIntrusion: { card: () => playerIntrusionCard(), may: [gm] },
  refuseIntrusion: { card: () => playerIntrusionCard(), may: [gm] },
  claimDefense: { card: () => attackCard(), data: { actor: "Actor.kira" }, may: [gm, ana] },
  recordDefense: {
    card: () => attackCard(),
    data: { actor: "Actor.kira", defense: "dodge", outcome: "avoided", wound: null },
    may: [gm, ana]
  },
  resetDefense: {
    card: () => attackCard({ Actor_kira: { actor: "Actor.kira", outcome: "avoided" } }),
    data: { actor: "Actor.kira" },
    may: [gm]
  },
  requestClaim: { card: () => requestCard(), data: { actor: "Actor.kira" }, may: [gm, ana] },
  requestRecord: {
    card: () => requestCard(),
    data: { actor: "Actor.kira", stat: "might", messageId: "t" },
    may: [gm, ana]
  },
  requestReset: {
    card: () => requestCard({ Actor_kira: { actor: "Actor.kira" } }),
    data: { actor: "Actor.kira" },
    may: [gm]
  },
  requestRevealAll: { card: () => requestCard(), may: [gm] },
  distributeRecovery: {
    card: () => recoveryCard({ pending: 3 }),
    data: { allocation: { might: 3 } },
    may: [gm, ana]
  },
  applyRecovery: { card: () => recoveryCard({ applyPending: true }), may: [gm, ana] },
  rerollRecovery: { card: () => recoveryCard(), data: { payer: "Actor.kira" }, may: [gm, ana] }
};

function gmIntrusionCard() {
  return addMessage("m", {
    author: gm,
    flags: {
      intrusion: {
        kind: "gmIntrusion",
        actor: "Actor.kira",
        share: "pending",
        recipients: [
          { uuid: "Actor.taro", name: "taro" },
          { uuid: "Actor.lia", name: "lia" }
        ]
      }
    }
  });
}

function playerIntrusionCard() {
  return addMessage("m", {
    author: ana,
    flags: { intrusion: { kind: "playerIntrusion", actor: "Actor.kira", cost: 1, status: "pending" } }
  });
}

function attackCard(results = {}) {
  return addMessage("m", {
    author: gm,
    flags: {
      npcAttack: {
        npc: "Actor.wolf",
        npcName: "wolf",
        difficulty: 3,
        target: "Actor.kira",
        targetName: "kira",
        attack: { name: "Bite", wound: "minor", count: 1 },
        results
      }
    }
  });
}

function requestCard(results = {}, card = {}) {
  return addMessage("m", {
    author: gm,
    flags: {
      rollRequest: {
        stat: "might",
        difficulty: 3,
        visibility: "hidden",
        actors: ["Actor.kira"],
        results,
        ...card
      }
    }
  });
}

function recoveryCard(card = {}) {
  const message = addMessage("m", {
    author: ana,
    flags: {
      recovery: {
        key: "action",
        tier: 1,
        bonus: 0,
        dice: [2],
        points: 3,
        pending: 0,
        lost: 0,
        restored: { might: 0, speed: 0, intellect: 0 },
        removed: {},
        rerolls: [],
        ...card
      }
    }
  });
  message.speakerActor = globalThis.fromUuidSync("Actor.kira");
  return message;
}

describe("who may use a card's button", () => {
  beforeEach(() => {
    const kira = character("kira", ana);
    Object.assign(kira, {
      gmIntrusion: async () => {},
      takePushWound: async () => {},
      healWound: async () => {},
      applyRecoveryCard: async () => ({ pending: 0 })
    });
    character("taro", rui);
    character("lia", rui);
    npc("wolf", 6);
  });

  for (const [action, { card, data, may }] of Object.entries(PERMISSIONS)) {
    for (const user of [gm, ana, rui]) {
      const allowed = may.includes(user);
      it(`${action}: ${user.name} ${allowed ? "may" : "may not"}`, async () => {
        const message = card();
        const click = ask(user, action, message, data);
        if (allowed) await click;
        else {
          await expect(click).rejects.toThrow(DENIED);
          expect(message.writes).toBe(0);
        }
      });
    }
  }

  it("lets anyone pay for a reroll with their own character, never with another's", async () => {
    const message = taskCard("m");
    await ask(rui, "reroll", message, { payer: "Actor.taro" });
    expect(task(message).rerolls).toHaveLength(1);
    await expect(ask(rui, "reroll", message, { payer: "Actor.kira" })).rejects.toThrow(DENIED);
  });

  it("refuses an unknown action, a name every object has, and a deleted card", async () => {
    const message = taskCard("m");
    for (const name of ["nope", "toString", "constructor"]) {
      await expect(ask(ana, name, message)).rejects.toThrow(DENIED);
    }
    await expect(ask(ana, "applyDamage", { id: "gone" })).rejects.toThrow(DENIED);
  });

  it("keeps only the answer's own fields on a roll request", async () => {
    const message = requestCard();
    await ask(ana, "requestRecord", message, {
      actor: "Actor.kira",
      stat: "might",
      messageId: "t",
      revealed: true,
      success: true
    });
    const row = message.flags.cypher.rollRequest.results.Actor_kira;
    expect(row).toMatchObject({ stat: "might", messageId: "t", user: "ana" });
    expect(row.revealed).toBeUndefined();
    expect(row.success).toBeUndefined();
  });
});

/* -------------------------------------------- */
/*  Two at once                                 */
/* -------------------------------------------- */

describe("the mark a 19 or 20 leaves on its card", () => {
  const mark = (die, data = {}) => {
    character("kira", ana);
    const { task, outcome } = taskCard("m", { die, ...data }).rolls[0];
    return TaskRoll.cardContext(task, outcome, die).effectClass;
  };

  it("tells a major effect from a minor one", () => {
    expect(mark(20)).toBe("effect-major");
    expect(mark(19)).toBe("effect-minor");
    expect(mark(18)).toBe("");
  });

  it("is not there on a failure", () => {
    expect(mark(20, { target: 21 })).toBe("");
  });

  it("waits for the GM's Reveal", () => {
    const request = { visibility: "hidden", revealed: false };
    expect(mark(20, { request })).toBe("");
    expect(mark(20, { request: { ...request, revealed: true } })).toBe("effect-major");
  });
});

describe("two clicks at once", () => {
  it("keeps both rerolls that were paid for", async () => {
    const kira = character("kira", ana);
    const taro = character("taro", rui);
    const message = taskCard("m");
    dice.push(12, 17);
    await Promise.all([
      ask(ana, "reroll", message, { payer: "Actor.kira" }),
      ask(rui, "reroll", message, { payer: "Actor.taro" })
    ]);
    expect(task(message).rerolls).toHaveLength(2);
    expect(message.rolls[0].die).toBe(17);
    expect([kira.system.xp, taro.system.xp]).toEqual([4, 4]);
  });

  it("never pays for two rerolls with one XP, even on two cards", async () => {
    const kira = character("kira", ana, { xp: 1 });
    const cards = [taskCard("a"), taskCard("b")];
    const results = await settle(cards.map(card => ask(ana, "reroll", card, { payer: "Actor.kira" })));
    expect(results.sort()).toEqual(["fulfilled", "rejected"]);
    expect(kira.system.xp).toBe(0);
    expect(cards.flatMap(card => task(card).rerolls ?? [])).toHaveLength(1);
  });

  it("shares an intrusion's XP once", async () => {
    const kira = character("kira", ana);
    const taro = character("taro", rui);
    const lia = character("lia", rui);
    const message = gmIntrusionCard();
    await settle([
      ask(ana, "shareXP", message, { recipient: "Actor.taro" }),
      ask(gm, "shareXP", message, { recipient: "Actor.lia" })
    ]);
    expect(kira.system.xp).toBe(4);
    expect(taro.system.xp + lia.system.xp).toBe(11);
  });

  it("intrudes on a task once", async () => {
    let intrusions = 0;
    Object.assign(character("kira", ana), { gmIntrusion: async () => void (intrusions += 1) });
    const message = taskCard("m");
    await settle([ask(gm, "gmIntrusion", message), ask(assistant, "gmIntrusion", message)]);
    expect(intrusions).toBe(1);
    await expect(ask(gm, "gmIntrusion", message)).rejects.toThrow(DENIED);
  });

  it("keeps a verdict given while the player spends the cost", async () => {
    const kira = character("kira", ana);
    const message = taskCard("m", { target: null, cost: 2, costPending: true });
    await Promise.all([
      ask(ana, "spendCost", message),
      ask(gm, "taskVerdict", message, { verdict: "success" })
    ]);
    expect(task(message)).toMatchObject({ verdict: "success", costPending: false });
    expect(kira.system.pools.might.value).toBe(3);
  });

  it("places a recovery's pending points once", async () => {
    const kira = character("kira", ana);
    const message = recoveryCard({ pending: 3 });
    await settle([
      ask(ana, "distributeRecovery", message, { allocation: { might: 3 } }),
      ask(gm, "distributeRecovery", message, { allocation: { speed: 3 } })
    ]);
    const { might, speed } = kira.system.pools;
    expect(might.value + speed.value).toBe(13);
  });

  it("claims a defense once", async () => {
    character("kira", ana);
    const message = attackCard();
    const results = await settle([
      ask(ana, "claimDefense", message, { actor: "Actor.kira" }),
      ask(gm, "claimDefense", message, { actor: "Actor.kira" })
    ]);
    expect(results.sort()).toEqual(["fulfilled", "rejected"]);
  });
});

describe("which client writes", () => {
  const WRITERS = Object.keys(PERMISSIONS);

  it("sends every write to the active GM, a second GM's and the owner's too", async () => {
    for (const user of [assistant, ana]) {
      for (const action of WRITERS) {
        const asked = [];
        const activeGM = { ...gm, query: async (_name, { action: name }) => asked.push(name) };
        resetWorld(CYPHER, { user, activeGM });
        character("kira", ana);
        character("taro", rui);
        const { card, data = {} } = PERMISSIONS[action];
        await runAction(action, card(), data);
        expect(asked, `${action} by ${user.name}`).toEqual([action]);
      }
    }
  });

  it("lets the owner go on alone with no GM connected", async () => {
    resetWorld(CYPHER, { user: ana, activeGM: null });
    const kira = character("kira", ana);
    const message = taskCard("m", { cost: 2, costPending: true });
    await runAction("spendCost", message, {});
    await runAction("reroll", message, { payer: "Actor.kira" });
    expect(kira.system.pools.might.value).toBe(3);
    expect(task(message).rerolls).toHaveLength(1);
  });

  it("asks for a GM when the user can't write alone", async () => {
    resetWorld(CYPHER, { user: rui, activeGM: null });
    character("kira", ana);
    character("taro", rui);
    await expect(runAction("reroll", taskCard("m"), { payer: "Actor.taro" })).rejects.toThrow(
      "CYPHER.Warning.needsGM"
    );
  });
});

/* -------------------------------------------- */
/*  Damage and Undo                             */
/* -------------------------------------------- */

describe("automatic damage and its Undo", () => {
  const attack = { damage: 4, autoDamage: true, targets: ["Token.wolf"] };
  const auto = { targets: ["Token.wolf"], auto: true };
  const undoOf = message => message.flags.cypher.undo[0];

  it("applies once, however often it is triggered", async () => {
    character("kira", ana);
    const wolf = npc("wolf", 10);
    const message = taskCard("m", { die: 12, ...attack });
    await Promise.all([ask(ana, "applyDamage", message, auto), ask(ana, "applyDamage", message, auto)]);
    expect(wolf.system.health.value).toBe(6);
  });

  it("is refused on a card rolled without Damage on hit", async () => {
    character("kira", ana);
    const wolf = npc("wolf", 10);
    const message = taskCard("m", { die: 12, ...attack, autoDamage: false });
    await ask(ana, "applyDamage", message, auto);
    expect(wolf.system.health.value).toBe(10);
  });

  it("gives back only its own hit, keeping another player's", async () => {
    character("kira", ana);
    const wolf = npc("wolf", 10);
    const message = taskCard("m", { die: 12, ...attack });
    await ask(ana, "applyDamage", message, auto);
    await wolf.applyDamage(3);
    await ask(gm, "undoAuto", message, { id: undoOf(message).id });
    expect(wolf.system.health.value).toBe(7);
    await expect(ask(gm, "undoAuto", message, { id: undoOf(message).id })).rejects.toThrow(DENIED);
  });

  it("raises its own hit after a reroll, keeping another player's, once", async () => {
    character("kira", ana);
    const wolf = npc("wolf", 10);
    const message = taskCard("m", { die: 12, ...attack });
    await ask(ana, "applyDamage", message, auto);
    await wolf.applyDamage(2);
    // The reroll kept a 17: one more damage.
    dice.push(17);
    await ask(ana, "reroll", message, { payer: "Actor.kira" });
    const click = { targets: ["Token.wolf"] };
    await Promise.all([ask(ana, "applyDamage", message, click), ask(gm, "applyDamage", message, click)]);
    expect(wolf.system.health.value).toBe(3);
    await ask(gm, "undoAuto", message, { id: undoOf(message).id });
    expect(wolf.system.health.value).toBe(8);
  });
});
