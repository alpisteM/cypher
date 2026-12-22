import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = path.resolve(import.meta.dirname, "..");
const { documentTypes } = JSON.parse(readFileSync(path.join(ROOT, "system.json"), "utf8"));

/** The HTML fields a data model file declares, by name. */
const htmlFields = file =>
  [...readFileSync(path.join(ROOT, "module/data", file), "utf8").matchAll(/(\w+): new HTMLField\(/g)]
    .map(match => match[1])
    .sort();

describe("the HTML fields in system.json, which the server cleans", () => {
  it.each(["character", "npc", "party", "vehicle"])("has every one of a %s", type => {
    expect([...(documentTypes.Actor[type].htmlFields ?? [])].sort()).toEqual(htmlFields(`actor/${type}.mjs`));
  });

  it("has those of every Item type", () => {
    for (const [type, { htmlFields: listed }] of Object.entries(documentTypes.Item)) {
      expect(listed, type).toEqual(htmlFields("item/base.mjs"));
    }
  });
});
