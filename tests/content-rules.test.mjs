import { describe, expect, it } from "vitest";
import {
  fitsGenre,
  matchesChoice,
  migrateGenre,
  moduleCypherTables,
  pickCypherTable
} from "../module/rules/content.mjs";

describe("moduleCypherTables", () => {
  const table = uuid => ({ active: true, flags: { cypher: { cypherTable: uuid } } });
  it("lists the active modules that name a table, in order", () => {
    expect(
      moduleCypherTables([{ active: true }, { ...table("A"), active: false }, table("B"), table("C")])
    ).toEqual(["B", "C"]);
  });
  it("gives an empty list when none does", () => {
    expect(moduleCypherTables([])).toEqual([]);
    expect(moduleCypherTables([{ active: true, flags: {} }])).toEqual([]);
  });
});

describe("pickCypherTable", () => {
  const exists = uuid => uuid !== "dead";
  it("takes the first candidate that exists", () => {
    expect(pickCypherTable(["A", "B"], exists)).toBe("A");
  });
  it("skips a deleted or empty candidate", () => {
    expect(pickCypherTable(["dead", "B"], exists)).toBe("B");
    expect(pickCypherTable(["", null, "B"], exists)).toBe("B");
  });
  it("gives null when none exists", () => {
    expect(pickCypherTable(["dead", null], exists)).toBeNull();
    expect(pickCypherTable([], exists)).toBeNull();
  });
});

describe("fitsGenre", () => {
  it("fits an item with no genre tag in any genre", () => {
    expect(fitsGenre([], "dungeonFantasy")).toBe(true);
  });

  it("fits every item when the genre is standard", () => {
    expect(fitsGenre(["spaceOpera"], "standard")).toBe(true);
  });

  it("keeps a space opera item out of Real World", () => {
    expect(fitsGenre(["realWorld"], "realWorld")).toBe(true);
    expect(fitsGenre(["spaceOpera"], "realWorld")).toBe(false);
  });

  it("keeps a space opera item out of dungeon fantasy", () => {
    expect(fitsGenre(["spaceOpera"], "dungeonFantasy")).toBe(false);
    expect(fitsGenre(["spaceOpera", "dungeonFantasy"], "dungeonFantasy")).toBe(true);
  });

  it("fits everything for an unknown genre key", () => {
    expect(fitsGenre(["spaceOpera"], "unknownGenre")).toBe(true);
  });
});

describe("matchesChoice", () => {
  const sword = { type: "weapon", system: { weight: "medium", families: ["sword"] } };

  it("matches the type and any weight when none is given", () => {
    expect(matchesChoice(sword, { type: "weapon", weights: [], families: [] })).toBe(true);
  });

  it("filters by weight", () => {
    expect(matchesChoice(sword, { type: "weapon", weights: ["light"], families: [] })).toBe(false);
    expect(matchesChoice(sword, { type: "weapon", weights: ["light", "medium"], families: [] })).toBe(true);
  });

  it("filters by family", () => {
    expect(matchesChoice(sword, { type: "weapon", weights: [], families: ["axe"] })).toBe(false);
    expect(matchesChoice(sword, { type: "weapon", weights: [], families: ["sword"] })).toBe(true);
  });

  it("rejects another item type", () => {
    expect(
      matchesChoice(
        { type: "armor", system: { weight: "medium" } },
        { type: "weapon", weights: [], families: [] }
      )
    ).toBe(false);
  });
});

describe("migrateGenre", () => {
  it("maps the old fantasy key to dungeon fantasy", () => {
    expect(migrateGenre("fantasy")).toBe("dungeonFantasy");
  });

  it("maps the old real-world action genre to real world", () => {
    expect(migrateGenre("realWorldAction")).toBe("realWorld");
  });

  it("keeps a known key and resets an unknown one", () => {
    expect(migrateGenre("spaceOpera")).toBe("spaceOpera");
    expect(migrateGenre("nonsense")).toBe("standard");
  });
});

describe("fitsGenre with extra tags", () => {
  it("accepts an item tagged with one of the extra tags", () => {
    expect(fitsGenre(["swordsSorcery"], "spaceOpera")).toBe(false);
    expect(fitsGenre(["swordsSorcery"], "spaceOpera", undefined, ["swordsSorcery"])).toBe(true);
  });
});
