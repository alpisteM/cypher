import { describe, expect, it } from "vitest";
import { notesWithCurrencyText, splitCurrencyText } from "../module/helpers/currency.mjs";

describe("splitCurrencyText", () => {
  it("takes the leading number and keeps the rest", () => {
    expect(splitCurrencyText("120 shins")).toEqual({ amount: 120, rest: "shins" });
    expect(splitCurrencyText(" 35 ")).toEqual({ amount: 35, rest: "" });
    expect(splitCurrencyText("1,200 credits and a ring")).toEqual({
      amount: 1200,
      rest: "credits and a ring"
    });
  });

  it("keeps all the text when it does not start with a number", () => {
    expect(splitCurrencyText("a bag of gems")).toEqual({ amount: 0, rest: "a bag of gems" });
    expect(splitCurrencyText("")).toEqual({ amount: 0, rest: "" });
    expect(splitCurrencyText(undefined)).toEqual({ amount: 0, rest: "" });
  });

  it("does not read a number glued to a word as thousands", () => {
    expect(splitCurrencyText("12345x")).toEqual({ amount: 12345, rest: "x" });
  });
});

describe("notesWithCurrencyText", () => {
  it("appends the leftover text, escaped", () => {
    expect(notesWithCurrencyText("<p>Old</p>", "gems <3", "Currency")).toBe(
      "<p>Old</p><p><strong>Currency:</strong> gems &lt;3</p>"
    );
  });

  it("leaves the notes alone with no leftover", () => {
    expect(notesWithCurrencyText("<p>Old</p>", "", "Currency")).toBe("<p>Old</p>");
  });
});
