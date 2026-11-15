import { describe, expect, it } from "vitest";
import {
  flowchartLayout,
  flowchartStates,
  hasFlowchart,
  heldEntries
} from "../module/rules/focus-flowchart.mjs";

// A focus like Abides in Stone: three tier 1 boxes, three tier 2 boxes with their lines.
const chart = [
  { uuid: "ip", tier: 1, links: [] },
  { uuid: "body", tier: 1, links: [] },
  { uuid: "know", tier: 1, links: [] },
  { uuid: "bash", tier: 2, links: ["ip", "body"] },
  { uuid: "grip", tier: 2, links: ["body"] },
  { uuid: "field", tier: 2, links: ["body", "know"] },
  { uuid: "stomp", tier: 3, links: ["field", "grip"], requires: ["know"] }
];

describe("hasFlowchart", () => {
  it("is true when any entry has links", () => {
    expect(hasFlowchart(chart)).toBe(true);
    expect(
      hasFlowchart([
        { uuid: "a", tier: 1 },
        { uuid: "b", tier: 2, links: [] }
      ])
    ).toBe(false);
  });
});

describe("flowchartStates", () => {
  it("offers abilities linked to held ones, not the others (p. 315)", () => {
    const states = flowchartStates(chart, new Set(["ip", "know"]), 2);
    expect(states.get("bash")).toBe("available");
    expect(states.get("field")).toBe("available");
    expect(states.get("grip")).toBe("unlinked");
    expect(states.get("ip")).toBe("held");
  });

  it("always offers tier 1", () => {
    const states = flowchartStates(chart, new Set(), 1);
    expect(states.get("body")).toBe("available");
  });

  it("needs every required ability as well as a link", () => {
    expect(flowchartStates(chart, new Set(["field"]), 3).get("stomp")).toBe("unlinked");
    expect(flowchartStates(chart, new Set(["field", "know"]), 3).get("stomp")).toBe("available");
  });

  it("follows a same-tier line from a held ability", () => {
    const sameTier = [
      { uuid: "a", tier: 2, links: ["b"] },
      { uuid: "b", tier: 2, links: ["a"] }
    ];
    expect(flowchartStates(sameTier, new Set(["b"]), 2).get("a")).toBe("available");
  });

  it("does not open an ability whose required one is held but no line is", () => {
    expect(flowchartStates(chart, new Set(["know"]), 3).get("stomp")).toBe("unlinked");
  });

  it("locks abilities above the tier limit, even when linked", () => {
    expect(flowchartStates(chart, new Set(["field", "know"]), 2).get("stomp")).toBe("locked");
  });

  it("offers everything within the tier limit when the focus has no flowchart", () => {
    const plain = [
      { uuid: "a", tier: 1 },
      { uuid: "b", tier: 2 },
      { uuid: "c", tier: 3 }
    ];
    const states = flowchartStates(plain, new Set(["a"]), 2);
    expect([...states.values()]).toEqual(["held", "available", "locked"]);
  });

  it("leaves every tier 2+ ability unlinked when nothing is held", () => {
    const states = flowchartStates(chart, new Set(), 2);
    expect(states.get("bash")).toBe("unlinked");
    expect(states.get("ip")).toBe("available");
  });
});

describe("heldEntries", () => {
  const names = { ip: "Intimidating Presence", body: "Stone Body", know: "Stoneknowing" };
  it("matches by compendium source, else by name", () => {
    const held = heldEntries(
      chart,
      [
        { name: "Renamed", source: "ip" },
        { name: "Stoneknowing", source: null }
      ],
      uuid => names[uuid]
    );
    expect([...held]).toEqual(["ip", "know"]);
  });

  it("does not match an entry whose name is unknown", () => {
    expect(heldEntries(chart, [{ name: "Stone Bash" }], () => undefined).size).toBe(0);
  });
});

describe("flowchartLayout", () => {
  it("keeps stored columns and fills the rest left, centre, right", () => {
    const layout = flowchartLayout([
      { uuid: "a", tier: 1, column: 2 },
      { uuid: "b", tier: 1 },
      { uuid: "c", tier: 1 },
      { uuid: "d", tier: 2, column: 9 }
    ]);
    expect(layout.map(entry => entry.column)).toEqual([2, 0, 4, 4]);
    expect(layout.map(entry => [entry.track, entry.span])).toEqual([
      [4, 4],
      [0, 4],
      [8, 4],
      [8, 4]
    ]);
  });

  it("shares a row of four boxes out evenly, left to right (a tier with four abilities)", () => {
    const layout = flowchartLayout([
      { uuid: "senses", tier: 2, column: 2 },
      { uuid: "change", tier: 2, column: 0 },
      { uuid: "scales", tier: 2, column: 1 },
      { uuid: "talons", tier: 2, column: 4 },
      { uuid: "form", tier: 1, column: 2 }
    ]);
    expect(layout.map(entry => [entry.uuid, entry.track, entry.span])).toEqual([
      ["senses", 6, 3],
      ["change", 0, 3],
      ["scales", 3, 3],
      ["talons", 9, 3],
      ["form", 4, 4]
    ]);
  });

  it("keeps the entries' order when a full row shares a column", () => {
    const layout = flowchartLayout([
      { uuid: "a", tier: 1, column: 0 },
      { uuid: "b", tier: 1, column: 0 },
      { uuid: "c", tier: 1, column: 2 },
      { uuid: "d", tier: 1, column: 4 }
    ]);
    expect(layout.map(entry => entry.track)).toEqual([0, 3, 6, 9]);
  });
});
