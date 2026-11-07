import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { VaultRules } from "./models/VaultRules";
import { NO_VAULT_RULES } from "./sensitiveRules";
import { sensitiveBoxesScript } from "./sensitiveScript";

const RECT = { x: 1, y: 2, width: 30, height: 10 };
const SHOWN = [RECT];

type TextNode = ReturnType<typeof textNode>;
type Element = ReturnType<typeof element>;

function owner(tagName: string, skipped = false, extra: Record<string, unknown> = {}) {
  return { tagName, getClientRects: () => SHOWN, closest: () => null, matches: () => skipped, nextElementSibling: null, ...extra };
}

function textNode(textContent: string, parentElement = owner("SPAN")) {
  return { textContent, parentElement };
}

function element(nodes: TextNode[] = []) {
  return { tagName: "DIV", nodes, getClientRects: () => SHOWN, getBoundingClientRect: () => RECT };
}

function runOn(document: object, rules: Partial<VaultRules>) {
  const script = sensitiveBoxesScript(["phi"], [], { ...NO_VAULT_RULES, ...rules });
  const run = new Function("document", "window", "NodeFilter", "getComputedStyle", `return (${script})();`);

  return run({ elementsFromPoint: () => [], ...document }, { scrollX: 0, scrollY: 0 }, { SHOW_TEXT: 4 }, () => ({ visibility: "visible" }));
}

// A page that answers only what the script asks: the selectors it queries, the text nodes under a root and the ranges it measures.
function runScript(rules: Partial<VaultRules>, matches: Record<string, Element[]> = {}, bodyNodes: TextNode[] = []) {
  const queries: string[] = [];
  const document = {
    body: element(bodyNodes),
    querySelectorAll: (selector: string) => {
      queries.push(selector);

      return matches[selector] ?? [];
    },
    createTreeWalker: (root: Element) => {
      const nodes = [...root.nodes];

      return { nextNode: () => nodes.shift() ?? null };
    },
    createRange: () => ({ setStart() {}, setEnd() {}, selectNodeContents() {}, getClientRects: () => SHOWN }),
  };

  return { result: runOn(document, rules), queries };
}

describe("labels in the page script", () => {
  const value = (textContent: string) => ({ ...element(), textContent });

  it("hides the value beside a label", () => {
    const label = textNode("Patient", owner("DT", false, { nextElementSibling: value("Testerson") }));
    const { result } = runScript({ labels: ["Patient"] }, {}, [label]);

    assert.equal(result.boxes.length, 1);
  });

  it("leaves the next header alone: a label in a header row has no value beside it", () => {
    const header = owner("DIV", false, { closest: (selector: string) => (selector.includes("columnheader") ? {} : null), nextElementSibling: value("Status") });
    const { result } = runScript({ labels: ["Patient"] }, {}, [textNode("Patient", header)]);

    assert.equal(result.boxes.length, 0);
  });

  it("still hides the value beside a label when only a layout class above it says header", () => {
    const row = owner("DIV", false, { closest: (selector: string) => (selector.includes("[class*=\"header\"]") ? {} : null), nextElementSibling: value("4/30/1955") });
    const { result } = runScript({ labels: ["Birth Date"] }, {}, [textNode("Birth Date:", row)]);

    assert.equal(result.boxes.length, 1);
  });

  it("treats a heading as a section name, not as the label of the next element", () => {
    const heading = owner("H4", false, { matches: (selector: string) => selector.includes("h4"), nextElementSibling: value("Patient Name: Zed Quorvan") });
    const { result } = runScript({ labels: ["Patient"] }, {}, [textNode("Patient", heading)]);

    assert.equal(result.boxes.length, 0);
  });

  it("leaves a label alone when another label follows it", () => {
    const label = textNode("Patient", owner("DIV", false, { nextElementSibling: value("DOB") }));
    const { result } = runScript({ labels: ["Patient", "DOB"] }, {}, [label]);

    assert.equal(result.boxes.length, 0);
  });
});

describe("vault selectors in the page script", () => {
  it("never queries an empty selector", () => {
    const { result, queries } = runScript({});

    assert.equal(result.error, undefined);
    assert.ok(!queries.includes(""));
  });

  it("hides the text of what a value selector matches", () => {
    const { result, queries } = runScript({ valueSelectors: [".mrn"] }, { ".mrn": [element()] });

    assert.ok(queries.includes(".mrn"));
    assert.equal(result.boxes.length, 1);
  });

  it("hides the text of a section except headings, labels and text ending with a colon", () => {
    const heading = textNode("Allergies", owner("H3", true));
    const section = element([heading, textNode("Name:"), textNode("   "), textNode("Penicillin")]);
    const { result } = runScript({ sectionSelectors: ["#chart"] }, { "#chart": [section] });

    assert.equal(result.boxes.length, 1);
  });

  it("keeps the whole box of what a whole selector matches", () => {
    const { result } = runScript({ wholeSelectors: ["canvas"] }, { canvas: [element(), element()] });

    assert.deepEqual(result.boxes, [[1, 2, 30, 10], [1, 2, 30, 10]]);
  });

  it("returns an error, not boxes, when a selector is invalid", () => {
    const document = { body: element(), querySelectorAll: () => { throw new Error("bad selector"); }, createTreeWalker: () => ({ nextNode: () => null }) };
    const result = runOn(document, { valueSelectors: ["[["] });

    assert.match(result.error, /detection failed: Error: bad selector/);
  });

  it("builds a valid label expression from labels with #, brackets, parentheses and $", () => {
    const labels = ["Patient #", "Room (A) [1]", "Cost $5 + tax"];
    const labelOwner = owner("SPAN", false, { nextElementSibling: element() });
    const { result } = runScript({ labels }, {}, [textNode("Patient #:", labelOwner)]);

    assert.equal(result.error, undefined);
    assert.equal(result.boxes.length, 1);
  });
});
