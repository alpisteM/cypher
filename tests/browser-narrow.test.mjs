import { describe, expect, it } from "vitest";
import { missingAllowed, narrowEntries, visibleSources } from "../module/rules/browser-narrow.mjs";

describe("visibleSources", () => {
  const packs = [
    { collection: "a.items", documentName: "Item", visible: true },
    { collection: "b.items", documentName: "Item", visible: false },
    { collection: "c.items", documentName: "Item", visible: true },
    { collection: "d.actors", documentName: "Actor", visible: true }
  ];
  it("drops hidden, switched-off and non-Item packs", () => {
    expect(visibleSources(packs, ["c.items"]).map(pack => pack.collection)).toEqual(["a.items"]);
  });
  it("accepts a Set of switched-off packs", () => {
    expect(visibleSources(packs, new Set()).map(pack => pack.collection)).toEqual(["a.items", "c.items"]);
  });
});

describe("narrowEntries", () => {
  const entry = (uuid, name, tier) => ({ uuid, name, raw: { system: { tier } } });
  const list = [entry("u1", "Alpha", 1), entry("u2", "Beta", 2), entry("u3", "Gamma", 4)];

  it("applies the allow-list, the deny-list by UUID or name, the filter and the hint", () => {
    const out = narrowEntries(list, {
      allow: new Set(["u1", "u2", "u3"]),
      deny: new Set(["Beta"]),
      filter: raw => raw.system.tier <= 2,
      hint: raw => `T${raw.system.tier}`
    });
    expect(out.map(item => [item.uuid, item.hint])).toEqual([["u1", "T1"]]);
  });
  it("denies by UUID too", () => {
    expect(narrowEntries(list, { deny: new Set(["u3"]) }).map(item => item.uuid)).toEqual(["u1", "u2"]);
  });
  it("gives an empty list when everything allowed is denied", () => {
    expect(narrowEntries(list, { allow: new Set(["u1"]), deny: new Set(["u1"]) })).toEqual([]);
  });
  it("returns every entry as new objects with no options", () => {
    const out = narrowEntries(list, {});
    expect(out).toHaveLength(3);
    expect(out[0]).not.toBe(list[0]);
    expect(out[0]).toEqual(list[0]);
  });
});

describe("missingAllowed", () => {
  it("lists the allowed UUIDs no gathered entry has", () => {
    const entries = [{ uuid: "u1" }, { uuid: "u2" }];
    expect(missingAllowed(entries, new Set(["u1", "u3", "u4"]))).toEqual(["u3", "u4"]);
  });
  it("is empty with no allow-list", () => {
    expect(missingAllowed([{ uuid: "u1" }], undefined)).toEqual([]);
  });
});
