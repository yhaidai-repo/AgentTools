import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { executionLabelOf } from "./executionLabel";

describe("executionLabelOf", () => {
  it("names the PBI and its title when the execution has a PBI", () => {
    assert.equal(executionLabelOf({ pbiId: 38736, pbiTitle: "Refine the invoice export", taskLabel: "Refine the PBI" }), "PBI-38736 · Refine the invoice export");
  });

  it("names the PBI alone when its title is not in PowerLoom", () => {
    assert.equal(executionLabelOf({ pbiId: 38736, pbiTitle: null, taskLabel: "Refine the PBI" }), "PBI-38736");
  });

  it("names the task without a PBI", () => {
    assert.equal(executionLabelOf({ pbiId: null, pbiTitle: null, taskLabel: "Refine the PBI" }), "Refine the PBI");
  });
});
