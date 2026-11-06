import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { estimateText, shownResultOf } from "./runResult";

const nothing = { resultBody: null, resultItemsBody: null, error: null, outputs: [] };

describe("shownResultOf", () => {
  it("prefers the result the run wrote over its result items", () => {
    assert.deepEqual(shownResultOf({ ...nothing, resultBody: "written", resultItemsBody: "item", error: "e", outputs: ["RT-1"] }), { kind: "result", text: "written" });
  });

  it("falls back to the result items' text when the run wrote no result (a research result, a test report)", () => {
    assert.deepEqual(shownResultOf({ ...nothing, resultItemsBody: "item", error: "e", outputs: ["RT-1"] }), { kind: "result", text: "item" });
  });

  it("then shows the error, then the names of the outputs", () => {
    assert.deepEqual(shownResultOf({ ...nothing, error: "boom", outputs: ["RT-1"] }), { kind: "error", text: "boom" });
    assert.deepEqual(shownResultOf({ ...nothing, outputs: ["PBI-1-refinement v3", "XT-9"] }), { kind: "outputs", text: "PBI-1-refinement v3, XT-9" });
  });

  it("shows nothing for a run that made nothing", () => {
    assert.deepEqual(shownResultOf(nothing), { kind: "none", text: "" });
  });

  it("treats an empty result body as no result", () => {
    assert.deepEqual(shownResultOf({ ...nothing, resultBody: "", resultItemsBody: "item" }), { kind: "result", text: "item" });
  });
});

describe("estimateText", () => {
  it("writes the human hours and the agent hours when there are some, at most one decimal", () => {
    assert.equal(estimateText({ of: "task", humanHours: 4, agentHours: 1.25 }), "Estimate 4 h, agent 1.3 h");
    assert.equal(estimateText({ of: "task", humanHours: 2.5, agentHours: null }), "Estimate 2.5 h");
  });

  it("says when it is the PBI's estimate", () => {
    assert.equal(estimateText({ of: "pbi", humanHours: 8, agentHours: 3 }), "PBI estimate 8 h, agent 3 h");
  });
});
