import { describe, expect, it } from "vitest";
import { controlAddress, findControl } from "../module/helpers/a11y.mjs";

/** Only what the addresses read of an element. */
const element = (tagName, dataset = {}, children = []) => {
  const node = { tagName, dataset, children, parentElement: null };
  for (const child of children) child.parentElement = node;
  const all = () => children.flatMap(child => [child, ...child.querySelectorAll()]);
  node.querySelectorAll = all;
  return node;
};

const step = delta => element("BUTTON", { action: "step", delta });
const pool = (key, value) => element("DIV", { pool: key, value }, [step("-1"), step("1")]);
const part = (...values) =>
  element("SECTION", { applicationPart: "top" }, [pool("might", values[0]), pool("speed", values[1])]);

describe("controlAddress", () => {
  it("finds the same control after its part was rendered again with other values", () => {
    const [before, after] = [part("9", "12"), part("8", "12")];
    const pressed = before.children[1].children[0];
    expect(findControl(after, controlAddress(pressed, before))).toBe(after.children[1].children[0]);
  });

  it("finds nothing when the control is gone", () => {
    const before = part("9", "12");
    const address = controlAddress(before.children[0].children[0], before);
    expect(findControl(element("SECTION", {}, [pool("speed", "12")]), address)).toBeUndefined();
  });
});
