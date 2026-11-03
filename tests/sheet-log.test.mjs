import { describe, expect, it } from "vitest";
import { changeLine, mergeChanges, sheetChanges, trackedValues } from "../module/helpers/sheet-log.mjs";

const pool = () => ({ value: 8, max: 8, edge: 0 });
const wound = () => ({ value: 0, max: 3 });
const system = () => ({
  tier: 1,
  xp: 2,
  effort: 1,
  cypherLimit: 2,
  resourcePoints: 0,
  pools: { might: pool(), speed: pool(), intellect: pool() },
  wounds: { minor: wound(), moderate: wound(), major: wound() },
  recoveries: { action: false, tenMinutes: false, oneHour: false, tenHours: false, bonus: 0 },
  advancements: { capabilities: false, perfection: false, effort: false, skill: false, other: false },
  notes: "not tracked"
});
const t = (key, data) => (data ? `${key} ${JSON.stringify(data)}` : key);

describe("sheetChanges", () => {
  it("finds nothing when nothing tracked changed", () => {
    const after = system();
    after.notes = "edited";
    expect(sheetChanges(trackedValues(system()), trackedValues(after))).toEqual([]);
  });

  it("lists each tracked value that changed", () => {
    const after = system();
    after.xp = 5;
    after.pools.speed.value = 3;
    after.wounds.minor.value = 1;
    after.recoveries.action = true;
    expect(sheetChanges(trackedValues(system()), trackedValues(after))).toEqual([
      { path: "xp", from: 2, to: 5 },
      { path: "pools.speed.value", from: 8, to: 3 },
      { path: "wounds.minor.value", from: 0, to: 1 },
      { path: "recoveries.action", from: false, to: true }
    ]);
  });
});

describe("mergeChanges", () => {
  it("keeps the first value across several clicks", () => {
    const first = mergeChanges([], [{ path: "xp", from: 2, to: 3 }]);
    expect(mergeChanges(first, [{ path: "xp", from: 3, to: 4 }])).toEqual([{ path: "xp", from: 2, to: 4 }]);
  });

  it("drops a value that ends where it began", () => {
    const first = mergeChanges([], [{ path: "xp", from: 2, to: 3 }]);
    expect(mergeChanges(first, [{ path: "xp", from: 3, to: 2 }])).toEqual([]);
  });

  it("keeps a value that started at zero", () => {
    const first = mergeChanges([], [{ path: "xp", from: 0, to: 1 }]);
    expect(mergeChanges(first, [{ path: "xp", from: 1, to: 2 }])).toEqual([{ path: "xp", from: 0, to: 2 }]);
  });
});

describe("changeLine", () => {
  it("names a Pool and its numbers", () => {
    const line = changeLine({ path: "pools.might.value", from: 11, to: 8 }, t);
    expect(line).toContain('"label":"CYPHER.Stat.Might"');
    expect(line).toContain('"from":11');
    expect(line).toContain('"to":8');
  });

  it("names a Pool's maximum and a wound's capacity", () => {
    expect(changeLine({ path: "pools.speed.max", from: 8, to: 9 }, t)).toContain("CYPHER.SheetLog.PoolMax");
    expect(changeLine({ path: "wounds.minor.max", from: 3, to: 4 }, t)).toContain("CYPHER.SheetLog.WoundMax");
  });

  it("words recoveries and advancements instead of true and false", () => {
    const recovery = changeLine({ path: "recoveries.action", from: true, to: false }, t);
    expect(recovery).toContain('"from":"CYPHER.SheetLog.Used"');
    expect(recovery).toContain('"to":"CYPHER.SheetLog.Available"');
    const advancement = changeLine({ path: "advancements.skill", from: false, to: true }, t);
    expect(advancement).toContain('"to":"CYPHER.SheetLog.Bought"');
  });

  it("keeps the recovery bonus as a number", () => {
    const line = changeLine({ path: "recoveries.bonus", from: 0, to: 2 }, t);
    expect(line).toContain("CYPHER.Actor.Character.FIELDS.recoveries.bonus.label");
    expect(line).toContain('"to":2');
  });
});
