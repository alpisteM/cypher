import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { CYPHER } from "../module/config.mjs";
import {
  OPTIONAL_RULE_KEYS,
  addOnContent,
  genrePreset,
  horrorStep,
  ruleLabel,
  ruleSections,
  taskHorrorRange
} from "../module/rules/rule-variants.mjs";

const lang = JSON.parse(readFileSync(new URL("../lang/en.json", import.meta.url), "utf8"));
const localized = key => key.split(".").reduce((node, part) => node?.[part], lang);

describe("optional rules registry", () => {
  it("holds the genre, the moved settings, really impossible tasks and the genre add-ons", () => {
    expect(OPTIONAL_RULE_KEYS).toEqual([
      "genre",
      "showAllGenres",
      "desperateActions",
      "actionWounds",
      "actionTreatment",
      "xpSplit",
      "majorRally",
      "reallyImpossible",
      "weakness",
      "graduatedSuccess",
      "magic",
      "horror"
    ]);
  });
  it("gives every rule a known type, group, default, page and localized name and hint", () => {
    for (const key of OPTIONAL_RULE_KEYS) {
      const rule = CYPHER.optionalRules[key];
      expect(["boolean", "choice"]).toContain(rule.type);
      expect(CYPHER.ruleGroups).toContain(rule.group);
      if (rule.type === "boolean") expect(typeof rule.default).toBe("boolean");
      else expect(Object.keys(CYPHER[rule.choices])).toContain(rule.default);
      expect(typeof localized(ruleLabel(key).name)).toBe("string");
      expect(typeof localized(ruleLabel(key).hint)).toBe("string");
      if (key !== "showAllGenres") expect(rule.page).toMatch(/p\. \d+/);
    }
  });
  it("is off by default for every new rule", () => {
    expect(CYPHER.optionalRules.reallyImpossible.default).toBe(false);
    expect(CYPHER.optionalRules.magic.default).toBe(false);
    expect(CYPHER.optionalRules.horror.default).toBe(false);
    expect(CYPHER.optionalRules.weakness.default).toBe(false);
    expect(CYPHER.optionalRules.graduatedSuccess.default).toBe(false);
  });
});

describe("ruleSections", () => {
  it("lists the groups in order, each with its rules in registry order", () => {
    expect(ruleSections()).toEqual([
      { group: "genre", keys: ["genre", "showAllGenres"] },
      {
        group: "core",
        keys: [
          "desperateActions",
          "actionWounds",
          "actionTreatment",
          "xpSplit",
          "majorRally",
          "reallyImpossible",
          "weakness",
          "graduatedSuccess"
        ]
      },
      { group: "addOns", keys: ["magic", "horror"] }
    ]);
  });
});

describe("genrePreset", () => {
  const off = {
    majorRally: false,
    reallyImpossible: false,
    actionWounds: false,
    actionTreatment: false,
    showAllGenres: false
  };
  it("suggests major rallies and really impossible tasks for superheroes", () => {
    expect(genrePreset("superhero", off)).toEqual([
      { key: "majorRally", current: false, suggested: true },
      { key: "reallyImpossible", current: false, suggested: true }
    ]);
  });
  it("suggests the Action wound rules for the real world", () => {
    expect(genrePreset("realWorld", off)).toEqual([
      { key: "actionWounds", current: false, suggested: true },
      { key: "actionTreatment", current: false, suggested: true }
    ]);
  });
  it("lists only the rows that differ", () => {
    expect(genrePreset("superhero", { ...off, majorRally: true })).toEqual([
      { key: "reallyImpossible", current: false, suggested: true }
    ]);
    expect(genrePreset("superhero", { ...off, majorRally: true, reallyImpossible: true })).toEqual([]);
  });
  it("suggests nothing for a genre without a preset or an unknown genre", () => {
    expect(genrePreset("hardSciFi", off)).toEqual([]);
    expect(genrePreset("invented", off)).toEqual([]);
  });
  it("never suggests showAllGenres or the genre itself", () => {
    const genres = { odd: { rules: { showAllGenres: true, genre: "standard", magic: true } } };
    expect(genrePreset("odd", off, genres)).toEqual([{ key: "magic", current: undefined, suggested: true }]);
  });
});

describe("addOnContent", () => {
  it("is empty with every add-on off", () => {
    expect(addOnContent({})).toEqual({ flagTags: [], abilities: [], artifactGenres: [] });
    expect(addOnContent({ magic: false })).toEqual({ flagTags: [], abilities: [], artifactGenres: [] });
  });
  it("opens the magic tag, the fantasy abilities and the fantasy artifacts with Magic on", () => {
    expect(addOnContent({ magic: true })).toEqual({
      flagTags: ["magic"],
      abilities: ["fantasy"],
      artifactGenres: ["dungeonFantasy", "swordsSorcery", "epicFantasy"]
    });
  });
  it("merges several add-ons without repeats", () => {
    const table = {
      a: { flagTags: ["x"], abilities: ["fantasy"] },
      b: { flagTags: ["x", "y"], artifactGenres: ["g"] }
    };
    expect(addOnContent({ a: true, b: true }, table)).toEqual({
      flagTags: ["x", "y"],
      abilities: ["fantasy"],
      artifactGenres: ["g"]
    });
  });
});

describe("horrorStep", () => {
  it("starts at 2 and ends at 0", () => {
    expect(horrorStep(0, "start")).toBe(2);
    expect(horrorStep(5, "end")).toBe(0);
  });
  it("raises the range with no maximum", () => {
    expect(horrorStep(2, "up")).toBe(3);
    expect(horrorStep(19, "up")).toBe(20);
    expect(horrorStep(25, "up")).toBe(26);
    expect(horrorStep(0, "up")).toBe(2);
  });
  it("never lowers the range under 2, and leaves it off when off", () => {
    expect(horrorStep(4, "down")).toBe(3);
    expect(horrorStep(2, "down")).toBe(2);
    expect(horrorStep(0, "down")).toBe(0);
  });
  it("reads a broken value as off", () => {
    expect(horrorStep(Number.NaN, "down")).toBe(0);
    expect(horrorStep(-4, "up")).toBe(2);
    expect(horrorStep(3, "unknown")).toBe(3);
  });
});

describe("taskHorrorRange", () => {
  it("stores the range only while the add-on is on and the range is 2 or more", () => {
    expect(taskHorrorRange(true, 4)).toBe(4);
    expect(taskHorrorRange(true, 0)).toBe(0);
    expect(taskHorrorRange(true, 1)).toBe(0);
    expect(taskHorrorRange(false, 4)).toBe(0);
  });
});
