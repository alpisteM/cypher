import { describe, expect, it } from "vitest";
import {
  REFERENCE_PATTERN,
  isPageUuid,
  moduleReferences,
  parseReference,
  referenceSlug,
  resolveReference
} from "../module/rules/references.mjs";

const PAGE = "Compendium.mod.pack.JournalEntry.abc.JournalEntryPage.def";

describe("referenceSlug", () => {
  it("lowercases and dashes", () => {
    expect(referenceSlug("Time Requirements")).toBe("time-requirements");
    expect(referenceSlug("Objects, Locks, and Hacking")).toBe("objects-locks-and-hacking");
    expect(referenceSlug("  -Effects by Tier- ")).toBe("effects-by-tier");
  });
  it("drops apostrophes and accents", () => {
    expect(referenceSlug("GM’s Rules")).toBe("gms-rules");
    expect(referenceSlug("Défense")).toBe("defense");
  });
  it("keeps a slug as it is", () => {
    expect(referenceSlug("time-requirements")).toBe("time-requirements");
  });
  it("gives an empty slug for nothing", () => {
    expect(referenceSlug("")).toBe("");
    expect(referenceSlug(undefined)).toBe("");
  });
});

describe("isPageUuid", () => {
  it("accepts world and compendium page UUIDs", () => {
    expect(isPageUuid(PAGE)).toBe(true);
    expect(isPageUuid("JournalEntry.abc.JournalEntryPage.def")).toBe(true);
  });
  it("rejects slugs and other documents", () => {
    expect(isPageUuid("time-requirements")).toBe(false);
    expect(isPageUuid("JournalEntry.abc")).toBe(false);
    expect(isPageUuid("Item.abc")).toBe(false);
  });
});

describe("parseReference", () => {
  it("trims the key and keeps an optional label", () => {
    expect(parseReference(" time-requirements ")).toEqual({ key: "time-requirements", label: null });
    expect(parseReference("x", " Times ")).toEqual({ key: "x", label: "Times" });
    expect(parseReference("x", "  ")).toEqual({ key: "x", label: null });
  });
});

describe("REFERENCE_PATTERN", () => {
  const all = text => [...text.matchAll(REFERENCE_PATTERN)].map(m => [m[1], m[2]]);
  it("matches with and without a label, any case", () => {
    expect(all("See &Reference[Time Requirements] and &reference[x]{the table}.")).toEqual([
      ["Time Requirements", undefined],
      ["x", "the table"]
    ]);
  });
});

describe("moduleReferences", () => {
  const mod = (references, active = true) => ({ active, flags: { cypher: { references } } });
  it("merges active modules, the first one winning a slug", () => {
    expect(
      moduleReferences([
        mod({ "Time Requirements": "A" }),
        mod({ "time-requirements": "B", vehicles: "C" }),
        mod({ other: "D" }, false),
        { active: true }
      ])
    ).toEqual({ "time-requirements": "A", vehicles: "C" });
  });
  it("skips empty and malformed entries", () => {
    expect(moduleReferences([mod({ "": "A", x: "", y: 3 }), mod("nope")])).toEqual({});
  });
});

describe("resolveReference", () => {
  const registry = { "time-requirements": "A", "Odd Key": "B" };
  it("takes a page UUID as it is", () => {
    expect(resolveReference(PAGE, registry)).toBe(PAGE);
  });
  it("looks a key or page name up by slug", () => {
    expect(resolveReference("Time Requirements", registry)).toBe("A");
    expect(resolveReference("time-requirements", registry)).toBe("A");
    expect(resolveReference("odd-key", registry)).toBe("B");
  });
  it("gives null when nothing matches", () => {
    expect(resolveReference("missing", registry)).toBeNull();
    expect(resolveReference("", registry)).toBeNull();
    expect(resolveReference("x")).toBeNull();
  });
});
