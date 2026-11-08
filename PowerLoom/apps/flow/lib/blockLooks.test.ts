import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { executionBadge, isOpenByDefault, stepsSummary } from "./blockLooks";

describe("isOpenByDefault", () => {
  it("opens a running execution, which includes one that waits on you", () => {
    assert.equal(isOpenByDefault("running", null), true);
  });

  it("folds a done, cancelled or failed execution", () => {
    assert.deepEqual((["done", "cancelled", "failed"] as const).map((status) => isOpenByDefault(status, null)), [false, false, false]);
  });

  it("opens the one execution the address asks for, finished or not", () => {
    assert.equal(isOpenByDefault("done", { kind: "execution", id: "FX-1", label: "FX-1" }), true);
  });

  it("keeps a flow scope's finished executions folded", () => {
    assert.equal(isOpenByDefault("done", { kind: "flow", id: "FL-1", label: "Plan and build" }), false);
  });
});

describe("stepsSummary", () => {
  it("counts the steps of a run that did them all", () => {
    assert.equal(stepsSummary({ done: 2, total: 2 }), "2 steps");
  });

  it("says how far a run got", () => {
    assert.equal(stepsSummary({ done: 1, total: 2 }), "1 of 2 steps");
  });

  it("says step for one", () => {
    assert.equal(stepsSummary({ done: 1, total: 1 }), "1 step");
  });
});

describe("executionBadge", () => {
  it("says waits for you in amber while a human task is open", () => {
    assert.deepEqual(executionBadge("running", true), { tone: "waits", label: "waits for you" });
  });

  it("shows the status otherwise", () => {
    assert.deepEqual(executionBadge("failed", false), { tone: "failed", label: "failed" });
  });
});
