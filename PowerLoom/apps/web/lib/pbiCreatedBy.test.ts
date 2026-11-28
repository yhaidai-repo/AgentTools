import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { pbiStarterOf } from "./pbiCreatedBy";

describe("pbiStarterOf", () => {
  it("names the ADO sync, without a link to its job run", () => {
    assert.deepEqual(pbiStarterOf("sync", 7), { label: "Sync from ADO", runId: null });
  });

  it("names the person as you", () => {
    assert.deepEqual(pbiStarterOf("human", null), { label: "You", runId: null });
  });

  it("names an agent by its stage, with its run", () => {
    assert.deepEqual(pbiStarterOf("agent:refinement", 41), { label: "refinement", runId: 41 });
  });

  it("names an agent without a run, with nothing to link to", () => {
    assert.deepEqual(pbiStarterOf("agent:refinement", null), { label: "refinement", runId: null });
  });

  it("says nothing for any other actor", () => {
    assert.equal(pbiStarterOf("flow", null), null);
  });
});
