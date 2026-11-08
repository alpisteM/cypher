import { describe, expect, it } from "vitest";
import { CYPHER } from "../module/config.mjs";
import {
  BROWSER_CATEGORIES,
  categoryFilters,
  categoryFor,
  outOfGenre
} from "../module/rules/browser-categories.mjs";

describe("categories", () => {
  it("lists the nine tabs in order", () => {
    expect(BROWSER_CATEGORIES.map(category => category.key)).toEqual([
      "type",
      "descriptor",
      "focus",
      "species",
      "ability",
      "skill",
      "cypher",
      "artifact",
      "equipment"
    ]);
  });
  it("maps item types to their category", () => {
    expect(categoryFor("weapon")).toBe("equipment");
    expect(categoryFor("armor")).toBe("equipment");
    expect(categoryFor("focus")).toBe("focus");
    expect(categoryFor("shield")).toBeUndefined();
  });
});

describe("categoryFilters", () => {
  it("gives abilities tier, origin, cost Pool and activation", () => {
    const entries = [{ facets: { tier: "1" } }, { facets: { tier: "3" } }];
    const filters = categoryFilters("ability", CYPHER, entries);
    expect(filters.map(filter => filter.key)).toEqual(["tier", "origin", "pools", "activation"]);
    expect(filters[0].options.map(option => option.value)).toEqual(["1", "3"]);
    expect(filters[2].options.map(option => option.value)).toEqual(Object.keys(CYPHER.stats));
  });
  it("shows weight only for weapons and armor, families only for weapons", () => {
    const filters = Object.fromEntries(categoryFilters("equipment", CYPHER, []).map(f => [f.key, f]));
    expect(filters.itemType.options.map(option => option.value)).toEqual([
      "weapon",
      "armor",
      "shield",
      "equipment"
    ]);
    expect(filters.weight.when).toEqual({ itemType: ["weapon", "armor"] });
    expect(filters.families.when).toEqual({ itemType: "weapon" });
    expect(filters.price.options.map(option => option.value)).toEqual(Object.keys(CYPHER.prices));
  });
  it("gives cyphers kind, power level and the two toggles", () => {
    const filters = categoryFilters("cypher", CYPHER, []);
    expect(filters.map(filter => filter.key)).toEqual(["kind", "powerLevel", "nonstandard", "powerBoost"]);
    expect(filters[1].when).toEqual({ kind: "manifest" });
  });
  it("gives artifacts their levels", () => {
    const filters = categoryFilters("artifact", CYPHER, [
      { facets: { level: "6" } },
      { facets: { level: "3" } }
    ]);
    expect(filters[0].options.map(option => option.value)).toEqual(["3", "6"]);
  });
  it("gives skills and sentence items no filters", () => {
    expect(categoryFilters("skill", CYPHER, [])).toEqual([]);
    expect(categoryFilters("focus", CYPHER, [])).toEqual([]);
  });
});

describe("outOfGenre", () => {
  const genre = Object.keys(CYPHER.genres).find(key => CYPHER.genres[key].abilities?.length);
  const list = CYPHER.genres[genre].abilities[0];
  it("checks genre abilities against the genre's lists", () => {
    expect(outOfGenre({ type: "ability", system: { origin: "genre", genreList: list } }, genre, CYPHER)).toBe(
      false
    );
    expect(
      outOfGenre({ type: "ability", system: { origin: "genre", genreList: "invented-list" } }, genre, CYPHER)
    ).toBe(true);
  });
  it("takes every genre ability when the genre names no list", () => {
    expect(
      outOfGenre(
        { type: "ability", system: { origin: "genre", genreList: "invented-list" } },
        "standard",
        CYPHER
      )
    ).toBe(false);
  });
  it("checks other items by their genre tags", () => {
    expect(outOfGenre({ type: "weapon", system: { genres: [] } }, genre, CYPHER)).toBe(false);
    expect(outOfGenre({ type: "weapon", system: { genres: ["invented-genre"] } }, genre, CYPHER)).toBe(true);
  });
});
