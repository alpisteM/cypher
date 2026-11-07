import { describe, expect, it } from "vitest";
import {
  entryFacets,
  filterShown,
  passesFilters,
  setFilter,
  sourceFilter,
  usefulFilters
} from "../module/rules/picker-filters.mjs";

const type = {
  key: "type",
  label: "Type",
  options: [
    { value: "weapon", label: "Weapon" },
    { value: "armor", label: "Armor" },
    { value: "equipment", label: "Equipment" }
  ]
};
const weight = {
  key: "weight",
  label: "Weight",
  when: { type: ["weapon", "armor"] },
  options: [
    { value: "light", label: "Light" },
    { value: "heavy", label: "Heavy" }
  ]
};
const nonstandard = { key: "nonstandard", label: "Nonstandard", mode: "toggle" };
const filters = [type, weight, nonstandard];

describe("entryFacets", () => {
  it("copies the type, the source and the filled fields", () => {
    expect(
      entryFacets(
        { type: "cypher", system: { kind: "manifest", powerLevel: "", nonstandard: false } },
        "world"
      )
    ).toEqual({
      type: "cypher",
      source: "world",
      kind: "manifest",
      nonstandard: false
    });
  });
  it("works without a system", () => {
    expect(entryFacets({ type: "equipment" }, "pack")).toEqual({ type: "equipment", source: "pack" });
  });
});

describe("filterShown", () => {
  it("shows a filter with no condition", () => {
    expect(filterShown(type, {})).toBe(true);
  });
  it("shows a dependent filter only under its values", () => {
    expect(filterShown(weight, {})).toBe(false);
    expect(filterShown(weight, { type: "armor" })).toBe(true);
    expect(filterShown(weight, { type: "equipment" })).toBe(false);
  });
});

describe("passesFilters", () => {
  const sword = { type: "weapon", weight: "light", nonstandard: false };
  it("passes everything with nothing chosen", () => {
    expect(passesFilters(sword, filters, {})).toBe(true);
  });
  it("matches a choice", () => {
    expect(passesFilters(sword, filters, { type: "weapon" })).toBe(true);
    expect(passesFilters(sword, filters, { type: "armor" })).toBe(false);
    expect(passesFilters(sword, filters, { type: "weapon", weight: "heavy" })).toBe(false);
  });
  it("ignores a hidden filter's value", () => {
    expect(passesFilters({ type: "equipment" }, filters, { weight: "heavy" })).toBe(true);
  });
  it("keeps only entries flagged by a toggle", () => {
    expect(passesFilters(sword, filters, { nonstandard: true })).toBe(false);
    expect(passesFilters({ ...sword, nonstandard: true }, filters, { nonstandard: true })).toBe(true);
  });
});

describe("setFilter", () => {
  it("clears the filters the change hides", () => {
    expect(setFilter(filters, { type: "weapon", weight: "light" }, "type", "equipment")).toEqual({
      type: "equipment"
    });
  });
  it("removes a cleared value", () => {
    expect(setFilter(filters, { type: "weapon", nonstandard: true }, "nonstandard", false)).toEqual({
      type: "weapon"
    });
  });
});

describe("usefulFilters", () => {
  it("drops options and groups that can't narrow the list", () => {
    const entries = [{ facets: { type: "weapon", weight: "light" } }, { facets: { type: "equipment" } }];
    expect(usefulFilters(filters, entries)).toEqual([
      { ...type, options: type.options.filter(option => option.value !== "armor") }
    ]);
  });
  it("keeps a toggle some entries have and others don't", () => {
    const entries = [{ facets: { nonstandard: true } }, { facets: { nonstandard: false } }];
    expect(usefulFilters([nonstandard], entries)).toEqual([nonstandard]);
    expect(usefulFilters([nonstandard], [entries[0]])).toEqual([]);
  });
  it("frees a filter whose condition was dropped", () => {
    const entries = [
      { facets: { type: "weapon", weight: "light" } },
      { facets: { type: "weapon", weight: "heavy" } }
    ];
    expect(usefulFilters(filters, entries)).toEqual([{ ...weight, when: {} }]);
  });
});

describe("sourceFilter", () => {
  it("lists each source once, the world first, compendiums marked", () => {
    const entries = [
      { facets: { source: "pack.b" }, sourceLabel: "Equipment" },
      { facets: { source: "world" }, sourceLabel: "World items" },
      { facets: { source: "pack.a" }, sourceLabel: "Cyphers" },
      { facets: { source: "world" }, sourceLabel: "World items" }
    ];
    expect(sourceFilter(entries, "Source").options).toEqual([
      { value: "world", label: "World items", compendium: false },
      { value: "pack.b", label: "Equipment", compendium: true },
      { value: "pack.a", label: "Cyphers", compendium: true }
    ]);
  });
});
