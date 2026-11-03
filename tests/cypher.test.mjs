import { describe, expect, it } from "vitest";
import { cypherSpace, cypherLevel } from "../module/rules/cypher.mjs";

describe("cypherSpace", () => {
  it("counts free space under the limit", () => {
    expect(cypherSpace(1, 2)).toEqual({ count: 1, limit: 2, space: 1, over: false });
  });

  it("flags a character over the limit", () => {
    expect(cypherSpace(3, 2)).toEqual({ count: 3, limit: 2, space: 0, over: true });
  });
});

describe("cypherLevel", () => {
  it("is fixed by kind: nonphysical 4, manifest 6", () => {
    expect(cypherLevel("subtle")).toBe(4);
    expect(cypherLevel("manifest")).toBe(6);
  });

  it("falls back to 4 for an unknown kind", () => {
    expect(cypherLevel("other")).toBe(4);
  });
});
