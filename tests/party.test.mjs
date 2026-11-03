import { describe, expect, it } from "vitest";
import {
  applyClaim,
  awardItemData,
  awardOutcome,
  awardState,
  awardWinner,
  claimsStrip,
  giveChoices,
  keepListed,
  liveAward,
  nonMembers,
  partyCondition,
  partyMembers,
  partyRow,
  rollOff,
  toggleInterest,
  woundColumnBoxes
} from "../module/helpers/party.mjs";

const actor = (id, name, hasPlayerOwner) => ({ id, name, hasPlayerOwner });

const keys = {
  stats: ["might", "speed", "intellect"],
  wounds: ["minor", "moderate", "major"],
  recoveries: ["action", "tenMinutes", "oneHour", "tenHours"]
};

const system = overrides => ({
  pools: {
    might: { value: 12, max: 14 },
    speed: { value: 3, max: 11 },
    intellect: { value: 0, max: 0 }
  },
  wounds: {
    minor: { value: 2, max: 3 },
    moderate: { value: 0, max: 11 },
    major: { value: 0, max: 3 }
  },
  recoveries: { action: true, tenMinutes: false, oneHour: false, tenHours: false, bonus: 2 },
  cypherLimit: 3,
  hindrance: 0,
  dead: false,
  ...overrides
});

const award = (interested, winner = null) => ({ state: "claims", table: null, interested, winner });

describe("partyMembers and nonMembers", () => {
  it("lists members only and skips ids with no actor", () => {
    const actors = [actor("1", "Zed", true), actor("2", "Pre-gen", false), actor("3", "Ana", true)];
    expect(partyMembers(actors, ["1", "2", "gone"]).map(a => a.id)).toEqual(["1", "2"]);
  });
  it("offers players' characters who are not members", () => {
    const actors = [actor("1", "Zed", true), actor("2", "Pre-gen", false), actor("3", "Ana", true)];
    expect(nonMembers(actors, ["1"]).map(a => a.id)).toEqual(["3"]);
  });
});

describe("partyCondition", () => {
  const wounds = (minor, moderate, major) => ({
    minor: { value: minor },
    moderate: { value: moderate },
    major: { value: major }
  });
  it("words the condition, worst first", () => {
    expect(partyCondition({ dead: true, hindrance: 2, wounds: wounds(1, 0, 3) })).toBe("dead");
    expect(partyCondition({ dead: false, hindrance: 1, wounds: wounds(0, 3, 0) })).toBe("hindered");
    expect(partyCondition({ dead: false, hindrance: 0, wounds: wounds(1, 0, 0) })).toBe("wounded");
    expect(partyCondition({ dead: false, hindrance: 0, wounds: wounds(0, 0, 0) })).toBe("unhurt");
  });
});

describe("awardWinner and awardState", () => {
  it("makes a sole asker the winner, with no click", () => {
    expect(awardWinner(award(["a"]))).toBe("a");
    expect(awardState(award(["a"]))).toBe("won");
  });
  it("is a tie with two askers and no pick", () => {
    expect(awardWinner(award(["a", "b"]))).toBeNull();
    expect(awardState(award(["a", "b"]))).toBe("tie");
  });
  it("honours a stored winner still interested", () => {
    expect(awardWinner(award(["a", "b"], "b"))).toBe("b");
  });
  it("ignores a stored winner who is no longer interested", () => {
    expect(awardWinner(award(["a", "b"], "c"))).toBeNull();
    expect(awardWinner(award(["a"], "c"))).toBe("a");
  });
  it("has nobody with no askers", () => {
    expect(awardState(award([]))).toBe("nobody");
  });
});

describe("liveAward", () => {
  it("drops deleted or removed characters, so a tie can become a sole winner", () => {
    const live = liveAward(award(["a", "gone"], "gone"), ["a", "b"]);
    expect(live.interested).toEqual(["a"]);
    expect(live.winner).toBeNull();
    expect(awardWinner(live)).toBe("a");
  });
});

describe("applyClaim", () => {
  it("adds a second claimant, turning a sole winner into a tie", () => {
    expect(awardState(applyClaim(award(["a"]), "b"))).toBe("tie");
  });
  it("keeps a stored winner when someone else backs out", () => {
    const next = applyClaim(award(["a", "b", "c"], "a"), "b");
    expect(next.interested).toEqual(["a", "c"]);
    expect(next.winner).toBe("a");
  });
  it("clears a stored winner who backs out", () => {
    const next = applyClaim(award(["a", "b"], "a"), "a");
    expect(next.winner).toBeNull();
  });
});

describe("awardOutcome", () => {
  it("awards winners, returns unasked rows and leaves ties", () => {
    const outcome = awardOutcome([
      { id: "won", award: award(["a"]) },
      { id: "unasked", award: award([]) },
      { id: "tied", award: award(["a", "b"]) }
    ]);
    expect(outcome.award).toEqual([{ id: "won", winner: "a" }]);
    expect(outcome.back).toEqual(["unasked"]);
    expect(outcome.stay).toEqual(["tied"]);
    expect(outcome.actionable).toBe(true);
  });
  it("is actionable with only unasked rows", () => {
    const outcome = awardOutcome([{ id: "unasked", award: award([]) }]);
    expect(outcome.award).toEqual([]);
    expect(outcome.actionable).toBe(true);
  });
  it("is not actionable with only ties", () => {
    expect(awardOutcome([{ id: "tied", award: award(["a", "b"]) }]).actionable).toBe(false);
  });
});

describe("rollOff", () => {
  const dice = values => () => values.shift();
  it("gives it to the highest", async () => {
    const result = await rollOff(["a", "b"], dice([5, 12]));
    expect(result.winner).toBe("b");
    expect(result.rounds).toHaveLength(1);
  });
  it("rerolls only the tied, until one is highest", async () => {
    const result = await rollOff(["a", "b", "c"], dice([9, 9, 2, 4, 4, 7, 3]));
    expect(result.winner).toBe("a");
    expect(result.rounds.map(round => round.map(entry => entry.id))).toEqual([
      ["a", "b", "c"],
      ["a", "b"],
      ["a", "b"]
    ]);
  });
  it("accepts dice that resolve later", async () => {
    const values = [3, 8];
    const result = await rollOff(["a", "b"], async () => values.shift());
    expect(result.winner).toBe("b");
  });
});

describe("awardItemData", () => {
  it("strips the id and the award flag and keeps the rest", () => {
    const data = {
      _id: "x",
      name: "Rope",
      flags: { cypher: { award: award([]), other: 1 }, core: { a: 1 } }
    };
    const result = awardItemData(data);
    expect(result).toEqual({ name: "Rope", flags: { cypher: { other: 1 }, core: { a: 1 } } });
    expect(data._id).toBe("x");
  });
});

describe("keepListed", () => {
  it("drops whoever left the list", () => {
    expect([...keepListed(new Set(["1", "2"]), ["2", "3"])]).toEqual(["2"]);
  });
});

describe("giveChoices", () => {
  const full = { id: "1", name: "Ana", count: 2, limit: 2 };
  const room = { id: "2", name: "Zed", count: 1, limit: 2 };

  it("marks who a cypher would put over the limit and selects the first with room", () => {
    const choices = giveChoices([full, room], { isCypher: true });
    expect(choices.map(choice => choice.over)).toEqual([true, false]);
    expect(choices.map(choice => choice.selected)).toEqual([false, true]);
  });

  it("selects the first when a cypher fits nobody", () => {
    const choices = giveChoices([full], { isCypher: true });
    expect(choices[0]).toMatchObject({ over: true, selected: true });
  });

  it("ignores the limit for other items", () => {
    const choices = giveChoices([full, room]);
    expect(choices.map(choice => choice.over)).toEqual([false, false]);
    expect(choices[0].selected).toBe(true);
  });
});

describe("toggleInterest", () => {
  it("adds a character", () => {
    expect(toggleInterest(["1"], "2")).toEqual(["1", "2"]);
  });

  it("takes off a character already there", () => {
    expect(toggleInterest(["1", "2"], "1")).toEqual(["2"]);
  });
});

describe("woundColumnBoxes", () => {
  const row = (...boxes) => ({ wounds: boxes.map(count => ({ boxes: Array(count).fill(false) })) });

  it("fits the longest track of any row", () => {
    expect(woundColumnBoxes([row(3, 3, 3), row(5, 4, 3)])).toBe(5);
  });

  it("stops at the widest build, so longer tracks wrap", () => {
    expect(woundColumnBoxes([row(11, 5, 3)])).toBe(9);
  });

  it("ignores rows with no wounds shown", () => {
    expect(woundColumnBoxes([{ reduced: true }, row(3, 3, 3)])).toBe(3);
    expect(woundColumnBoxes([{ reduced: true }])).toBe(0);
  });
});

describe("claimsStrip", () => {
  const members = [actor("1", "Kira", true), actor("2", "Ally", true), actor("3", "Hireling", false)];

  it("is empty with nothing up for claims", () => {
    expect(claimsStrip(members, [], false)).toEqual([]);
  });

  it("lists who has a player, and whether they are done", () => {
    expect(claimsStrip(members, ["2"], true)).toEqual([
      { name: "Kira", done: false },
      { name: "Ally", done: true }
    ]);
  });
});

describe("partyRow", () => {
  const row = partyRow({ system: system(), cypherCount: 4 }, keys);

  it("gives four recoveries, never one for the bonus", () => {
    expect(row.recoveries).toEqual([
      { key: "action", used: true },
      { key: "tenMinutes", used: false },
      { key: "oneHour", used: false },
      { key: "tenHours", used: false }
    ]);
  });

  it("gives a Pool's value, max and percentage", () => {
    expect(row.pools[0]).toEqual({ key: "might", value: 12, max: 14, percent: 86 });
  });

  it("gives 0% for a Pool with no maximum", () => {
    expect(row.pools[2].percent).toBe(0);
  });

  it("gives one box per wound capacity, filled up to the value", () => {
    expect(row.wounds[0].boxes).toEqual([true, true, false]);
    expect(row.wounds[1].boxes).toHaveLength(11);
  });

  it("marks cyphers over the limit", () => {
    expect(row.cyphers).toEqual({ count: 4, limit: 3, over: true });
  });

  it("flags 10 or more XP, when the GM may ask for an advancement", () => {
    const xpRow = xp => partyRow({ system: system({ xp }), cypherCount: 0 }, keys).xp;
    expect(xpRow(9)).toEqual({ value: 9, forceAdvancement: false });
    expect(xpRow(10)).toEqual({ value: 10, forceAdvancement: true });
  });

  it("has no tag for a healthy character", () => {
    expect(row.tag).toBeNull();
  });

  it("tags hindrance with its steps", () => {
    const hindered = partyRow({ system: system({ hindrance: 2 }), cypherCount: 0 }, keys);
    expect(hindered.tag).toEqual({ key: "hindered", steps: 2 });
  });

  it("prefers the dead tag", () => {
    const dead = partyRow({ system: system({ hindrance: 1, dead: true }), cypherCount: 0 }, keys);
    expect(dead.tag).toEqual({ key: "dead" });
  });
});
