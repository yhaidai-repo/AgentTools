import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { groupCountsOf, outcomesOfGroup } from "./runOutcomeCounts";

const BY_OUTCOME = new Map([["success", 5], ["no-op", 1], ["running", 2], ["aborted", 1], ["budget-exceeded", 2], ["error", 3]]);

describe("groupCountsOf", () => {
  it("counts every run and each outcome group", () => {
    assert.deepEqual(groupCountsOf(BY_OUTCOME), { all: 14, running: 2, failed: 3, stopped: 3, succeeded: 6 });
  });

  it("counts nothing for no runs", () => {
    assert.deepEqual(groupCountsOf(new Map()), { all: 0, running: 0, failed: 0, stopped: 0, succeeded: 0 });
  });
});

describe("outcomesOfGroup", () => {
  it("lists the outcomes of a group that the runs have", () => {
    assert.deepEqual(outcomesOfGroup(BY_OUTCOME, "stopped"), ["aborted", "budget-exceeded"]);
    assert.deepEqual(outcomesOfGroup(BY_OUTCOME, "succeeded"), ["success", "no-op"]);
  });

  it("filters nothing for every outcome", () => {
    assert.equal(outcomesOfGroup(BY_OUTCOME, ""), null);
  });

  it("lists none for a group no run is in", () => {
    assert.deepEqual(outcomesOfGroup(new Map([["success", 1]]), "failed"), []);
  });
});
