import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { nodeTitleNamesOf, nodeTitleOf } from "./flowNodeTitle";

const NAMES = { flow: "Delivery", pbiId: 39391, target: "PBI-39391" };

describe("nodeTitleOf", () => {
  it("fills the kind and the flow's name of the title the planning node of FX-304 was saved with", () => {
    assert.equal(nodeTitleOf({ id: "plan", title: "{kind} for {flow}", kind: "planning", agent: "planner" }, NAMES), "planning for Delivery");
  });

  it("fills every placeholder, whatever its case", () => {
    const title = nodeTitleOf({ id: "plan", title: "{AGENT} {Kind} {FLOW} {pbi} {Target}", kind: "planning", agent: "planner" }, NAMES);

    assert.equal(title, "planner planning Delivery PBI-39391 PBI-39391");
  });

  it("leaves {pbi} empty when the flow runs for no PBI", () => {
    assert.equal(nodeTitleOf({ id: "plan", title: "Plan {pbi} now", kind: "planning" }, { ...NAMES, pbiId: null }), "Plan  now");
  });

  it("reads a value that holds a replacement pattern as plain text", () => {
    assert.equal(nodeTitleOf({ id: "plan", title: "{flow}", kind: "planning" }, { ...NAMES, flow: "Cost $& $1" }), "Cost $& $1");
  });

  it("falls back to the kind, then to the id, when the node has no title", () => {
    assert.equal(nodeTitleOf({ id: "plan", kind: "planning" }, NAMES), "planning");
    assert.equal(nodeTitleOf({ id: "plan" }, NAMES), "plan");
  });

  it("trims the title and cuts it at 120 characters", () => {
    assert.equal(nodeTitleOf({ id: "plan", title: "  {kind}  ", kind: "planning" }, NAMES), "planning");
    assert.equal(nodeTitleOf({ id: "plan", title: "x".repeat(130) }, NAMES).length, 120);
  });
});

describe("nodeTitleNamesOf", () => {
  it("names the PBI the execution runs for as its target, else its target task, else the execution", () => {
    assert.deepEqual(nodeTitleNamesOf({ id: "FX-1", itemId: "XT-1", pbiId: 39391 }, "Delivery"), { flow: "Delivery", pbiId: 39391, target: "PBI-39391" });
    assert.deepEqual(nodeTitleNamesOf({ id: "FX-1", itemId: "XT-1", pbiId: null }, "Delivery"), { flow: "Delivery", pbiId: null, target: "XT-1" });
    assert.deepEqual(nodeTitleNamesOf({ id: "FX-1", itemId: null, pbiId: null }, "Delivery"), { flow: "Delivery", pbiId: null, target: "FX-1" });
  });
});
