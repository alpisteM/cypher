import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { CYPHER } from "../module/config.mjs";

const lang = JSON.parse(readFileSync(new URL("../lang/en.json", import.meta.url), "utf8"));
const text = key => key.split(".").reduce((node, part) => node?.[part], lang);

describe("rule tooltips", () => {
  it("has a text for the task dialog's hints and the cooperative rows", () => {
    const keys = [
      "CYPHER.Task.AssetsHint",
      "CYPHER.Task.EaseHint",
      "CYPHER.Task.HinderHint",
      "CYPHER.Rule.Guarding",
      "CYPHER.Rule.DrawnAttack",
      "CYPHER.RuleSource.Guarding",
      "CYPHER.RuleSource.DrawnAttack",
      "CYPHER.NPCAttack.TakeHint"
    ];
    for (const key of keys) expect(text(key), key).toEqual(expect.any(String));
  });

  it("has a text for every wound, recovery and advancement", () => {
    const keys = [
      ...Object.values(CYPHER.wounds).map(wound => wound.hint),
      ...Object.keys(CYPHER.recoveries).map(key => CYPHER.recoveryHints[key]),
      ...Object.keys(CYPHER.advancements).map(key => CYPHER.advancementHints[key])
    ];
    expect(keys).toHaveLength(12);
    for (const key of keys) expect(text(key), key).toEqual(expect.any(String));
  });
});
