import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { ALWAYS_MASKED, maskBoxesScript } from "./pageScripts";

const BOX = { x: 10, y: 20, width: 100, height: 30 };
const PASSWORD = "input[type=password]";

function field(value: string, selector = PASSWORD) {
  return { value, matches: (candidate: string) => candidate === selector, getBoundingClientRect: () => BOX };
}

// Runs the script as the page would, on a document holding only the given fields.
function boxesOf(script: string, fields: Record<string, ReturnType<typeof field>[]>): number[][] {
  const document = { querySelectorAll: (selector: string) => fields[selector] ?? [] };
  const page = new Function("document", "window", "location", `return (${script})();`);

  return page(document, { scrollX: 0, scrollY: 0 }, { origin: "https://app.example.test", pathname: "/form" }).boxes;
}

describe("mask boxes script", () => {
  it("masks every password field by default, an empty one too", () => {
    const boxes = boxesOf(maskBoxesScript(ALWAYS_MASKED), { [PASSWORD]: [field(""), field("hunter2")] });

    assert.equal(boxes.length, 2);
  });

  it("skips only the empty password fields when asked", () => {
    const boxes = boxesOf(maskBoxesScript(ALWAYS_MASKED, true), { [PASSWORD]: [field(""), field("hunter2")] });

    assert.equal(boxes.length, 1);
  });

  it("keeps a task's mask selector even on an empty element", () => {
    const selectors = [...ALWAYS_MASKED, ".patient-ssn"];
    const boxes = boxesOf(maskBoxesScript(selectors, true), { ".patient-ssn": [field("", ".patient-ssn")] });

    assert.equal(boxes.length, 1);
  });
});
