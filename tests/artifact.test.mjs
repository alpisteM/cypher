import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  parseDepletion,
  isDepleted,
  rerollDepletion,
  levelFormulaRollable,
  artifactLevelText,
  rolledLevel
} from "../module/rules/artifact.mjs";

describe("rerollDepletion", () => {
  const depletion = { min: 1, max: 2, die: "1d10" };

  it("is saved by any roll outside the range", () => {
    expect(rerollDepletion([1, 7], depletion)).toEqual({ die: 7, depleted: false });
    expect(rerollDepletion([1, 2, 9], depletion)).toEqual({ die: 9, depleted: false });
  });

  it("stays depleted while every roll is in the range", () => {
    expect(rerollDepletion([1, 2], depletion)).toEqual({ die: 1, depleted: true });
  });
});

describe("parseDepletion", () => {
  it("bounds the die", () => {
    expect(parseDepletion("1 in 1d1000")).toEqual({ min: 1, max: 1, die: "1d1000" });
    expect(parseDepletion("1 in 100d6")).toMatchObject({ die: "100d6" });
    expect(parseDepletion("1 in 1d1001")).toEqual({ never: true, unknown: true });
    expect(parseDepletion("1 in 101d6")).toEqual({ never: true, unknown: true });
  });

  it("parses a single number on a die", () => {
    expect(parseDepletion("1 in 1d6")).toEqual({ min: 1, max: 1, die: "1d6" });
  });

  it("parses a range with an en dash or a hyphen", () => {
    expect(parseDepletion("1–2 in 1d10")).toEqual({ min: 1, max: 2, die: "1d10" });
    expect(parseDepletion("1-2 in 1d10")).toEqual({ min: 1, max: 2, die: "1d10" });
  });

  it("keeps a lower bound above 1", () => {
    expect(parseDepletion("2–3 in 1d10")).toEqual({ min: 2, max: 3, die: "1d10" });
    expect(parseDepletion("6 in 1d6")).toEqual({ min: 6, max: 6, die: "1d6" });
  });

  it("tolerates extra spaces, case and a bare die", () => {
    expect(parseDepletion("  1 - 3   IN  1D20 ")).toEqual({ min: 1, max: 3, die: "1d20" });
    expect(parseDepletion("1 in d6")).toEqual({ min: 1, max: 1, die: "1d6" });
  });

  it("treats empty and dashes as never depleting", () => {
    for (const text of ["", "   ", "—", "–", "-", undefined, null]) {
      expect(parseDepletion(text)).toEqual({ never: true, unknown: false });
    }
  });

  it("reads 1d00 as a d100", () => {
    expect(parseDepletion("1 in 1d00")).toEqual({ min: 1, max: 1, die: "1d100" });
    expect(parseDepletion("1–2 in 1d00")).toEqual({ min: 1, max: 2, die: "1d100" });
  });

  it("ignores a note after the die", () => {
    expect(parseDepletion("1 in 1d20 (roll once a day)")).toEqual({ min: 1, max: 1, die: "1d20" });
    expect(parseDepletion("1 in 1d20, a note in plain words")).toEqual({
      min: 1,
      max: 1,
      die: "1d20"
    });
    expect(parseDepletion("1 in 1d6x")).toEqual({ never: true, unknown: true });
  });

  it("treats a dash with a note as never depleting", () => {
    expect(parseDepletion("— (a note)")).toEqual({
      never: true,
      unknown: false
    });
  });

  it("reads automatic as depleted after one use, with or without a note", () => {
    expect(parseDepletion("Automatic")).toEqual({ automatic: true });
    expect(parseDepletion("automatic (a note)")).toEqual({ automatic: true });
    expect(parseDepletion("automatically")).toEqual({ never: true, unknown: true });
  });

  it("flags unknown text as never depleting, without throwing", () => {
    expect(parseDepletion("sometimes")).toEqual({ never: true, unknown: true });
    expect(parseDepletion("3-1 in 1d6")).toEqual({ never: true, unknown: true });
    expect(parseDepletion("1 in 1d0")).toEqual({ never: true, unknown: true });
  });
});

describe("isDepleted", () => {
  it("is depleted when the roll is within the range", () => {
    expect(isDepleted(1, { min: 1, max: 1, die: "1d6" })).toBe(true);
    expect(isDepleted(2, { min: 1, max: 1, die: "1d6" })).toBe(false);
  });

  it("is not depleted below the lower bound", () => {
    const depletion = { min: 2, max: 3, die: "1d10" };
    expect(isDepleted(1, depletion)).toBe(false);
    expect(isDepleted(2, depletion)).toBe(true);
    expect(isDepleted(3, depletion)).toBe(true);
    expect(isDepleted(4, depletion)).toBe(false);
  });

  it("never depletes when there is no depletion", () => {
    expect(isDepleted(1, { never: true, unknown: false })).toBe(false);
  });
});

describe("levelFormulaRollable", () => {
  it.each(["1d6 + 2", "1d6", "2d10+1", "d6 + 4"])("%s has a die", f =>
    expect(levelFormulaRollable(f)).toBe(true)
  );
  it.each(["", "  ", null, undefined, "5", "Varies", "5 (level 7 when solved/opened)", "@level + 1d6"])(
    "%s is not rollable",
    f => expect(levelFormulaRollable(f)).toBe(false)
  );
});

describe("parseDepletion in Brazilian Portuguese", () => {
  it.each([
    ["1 em 1d20", { min: 1, max: 1, die: "1d20" }],
    ["1–3 em 1d6", { min: 1, max: 3, die: "1d6" }],
    ["1 em 1d00 (uma nota)", { min: 1, max: 1, die: "1d100" }],
    ["1 em 1d20, uma nota", { min: 1, max: 1, die: "1d20" }],
    ["Automático", { automatic: true }],
    ["automático (uma nota)", { automatic: true }],
    ["Automa\u0301tico", { automatic: true }],
    ["— (uma nota)", { never: true, unknown: false }]
  ])("%s", (text, expected) => expect(parseDepletion(text)).toEqual(expected));

  it("still refuses other words", () => {
    expect(parseDepletion("1 de 1d20")).toEqual({ never: true, unknown: true });
    expect(parseDepletion("automaticamente")).toEqual({ never: true, unknown: true });
  });

  it("understands every example its own warning gives", () => {
    for (const lang of ["en", "pt-BR"]) {
      const { CYPHER } = JSON.parse(readFileSync(new URL(`../lang/${lang}.json`, import.meta.url), "utf8"));
      const examples = [...CYPHER.Warning.depletionUnknown.matchAll(/"([^"]+)"/g)].map(match => match[1]);
      expect(examples).toHaveLength(4);
      for (const text of examples) expect(parseDepletion(text).unknown ?? false).toBe(false);
    }
  });
});

describe("artifactLevelText", () => {
  it("prefers the level", () =>
    expect(artifactLevelText({ level: 5, levelFormula: "1d6 + 2" })).toEqual({ text: "5", formula: false }));
  it("shows the formula while the level is empty", () =>
    expect(artifactLevelText({ level: null, levelFormula: " 1d6 + 2 " })).toEqual({
      text: "1d6 + 2",
      formula: true
    }));
  it("shows non-roll text as a formula too", () =>
    expect(artifactLevelText({ level: null, levelFormula: "Varies" })).toEqual({
      text: "Varies",
      formula: true
    }));
  it("is empty with neither", () =>
    expect(artifactLevelText({ level: null, levelFormula: "" })).toEqual({ text: "", formula: false }));
  it("is empty when the formula is missing", () =>
    expect(artifactLevelText({ level: null })).toEqual({ text: "", formula: false }));
});

describe("rolledLevel", () => {
  it.each([
    [7, 7],
    [0, 1],
    [-2, 1],
    [3.5, 3],
    [15, 15]
  ])("%d → %d", (total, level) => expect(rolledLevel(total)).toBe(level));
});
