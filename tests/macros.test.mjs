import { describe, expect, it } from "vitest";
import { CYPHER } from "../module/config.mjs";
import {
  findReusableMacro,
  itemMacroCommand,
  macroAction,
  POOL_DRAG_TYPE,
  POOL_MACRO_ICONS,
  poolDragData,
  poolMacroCommand
} from "../module/helpers/macros.mjs";

const owned = { actorType: "character", isToken: false, isOwner: true };

describe("macroAction", () => {
  it("rolls skills, weapons and usable abilities", () => {
    expect(macroAction({ ...owned, itemType: "skill" })).toBe("roll");
    expect(macroAction({ ...owned, itemType: "weapon" })).toBe("roll");
    expect(macroAction({ ...owned, itemType: "ability", usable: true })).toBe("roll");
  });

  it("leaves an ability that can't be used to core", () => {
    expect(macroAction({ ...owned, itemType: "ability", usable: false })).toBeNull();
  });

  it("uses cyphers with confirmation and artifacts without", () => {
    expect(macroAction({ ...owned, itemType: "cypher" })).toBe("useConfirm");
    expect(macroAction({ ...owned, itemType: "artifact" })).toBe("use");
  });

  it("leaves other item types to core", () => {
    for (const itemType of ["equipment", "armor", "type", "descriptor", "focus", "species"]) {
      expect(macroAction({ ...owned, itemType })).toBeNull();
    }
  });

  it("only takes items on a character the user owns, not on a token actor", () => {
    expect(macroAction({ ...owned, itemType: "skill", actorType: "npc" })).toBeNull();
    expect(macroAction({ ...owned, itemType: "skill", actorType: undefined })).toBeNull();
    expect(macroAction({ ...owned, itemType: "skill", isToken: true })).toBeNull();
    expect(macroAction({ ...owned, itemType: "skill", isOwner: false })).toBeNull();
  });
});

describe("macro commands", () => {
  it("builds the item command", () => {
    expect(itemMacroCommand("Actor.a.Item.b")).toBe('await cypher.macros.rollItem("Actor.a.Item.b");');
  });

  it("builds the Pool command", () => {
    expect(poolMacroCommand("Actor.a", "speed")).toBe('await cypher.macros.rollPool("Actor.a", "speed");');
  });

  it("builds the Pool drag data", () => {
    expect(POOL_DRAG_TYPE).toBe("CypherPool");
    expect(poolDragData("Actor.a", "might")).toEqual({
      type: "CypherPool",
      actorUuid: "Actor.a",
      stat: "might"
    });
  });
});

describe("findReusableMacro", () => {
  const command = itemMacroCommand("Actor.a.Item.b");

  it("finds the user's own script macro with the same command", () => {
    const mine = { command, type: "script", author: { id: "u1" } };
    expect(
      findReusableMacro([{ command, type: "script", author: { id: "u2" } }, mine], {
        command,
        authorId: "u1"
      })
    ).toBe(mine);
  });

  it("accepts an author id string", () => {
    const mine = { command, type: "script", author: "u1" };
    expect(findReusableMacro([mine], { command, authorId: "u1" })).toBe(mine);
  });

  it("ignores another author's macro and a chat macro", () => {
    const macros = [
      { command, type: "script", author: { id: "u2" } },
      { command, type: "chat", author: { id: "u1" } }
    ];
    expect(findReusableMacro(macros, { command, authorId: "u1" })).toBeUndefined();
    expect(findReusableMacro([], { command, authorId: "u1" })).toBeUndefined();
  });
});

describe("POOL_MACRO_ICONS", () => {
  it("has one icon per stat", () => {
    expect(Object.keys(POOL_MACRO_ICONS).sort()).toEqual(Object.keys(CYPHER.stats).sort());
  });
});
