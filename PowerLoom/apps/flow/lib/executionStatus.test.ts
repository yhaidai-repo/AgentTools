import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { executionStatusBadge } from "./executionStatus";
import type { ExecutionView } from "./views";

const run = (outcome: ExecutionView["runs"][number]["outcome"]) => ({ runId: 1, outcome }) as ExecutionView["runs"][number];

describe("executionStatusBadge", () => {
  it("says waits for you while it runs, no agent works and a person's task is open", () => {
    assert.deepEqual(executionStatusBadge({ status: "running", runs: [run("success")], waitsOnYou: true }), { tone: "waits", label: "waits for you" });
  });

  it("says running while an agent works, even with a person's task open", () => {
    assert.deepEqual(executionStatusBadge({ status: "running", runs: [run("running")], waitsOnYou: true }), { tone: "running", label: "running" });
  });

  it("says running while nothing waits on a person", () => {
    assert.deepEqual(executionStatusBadge({ status: "running", runs: [], waitsOnYou: false }), { tone: "running", label: "running" });
  });

  it("keeps the status of an execution that is over, whatever is left open", () => {
    const badges = (["done", "failed", "cancelled"] as const).map((status) => executionStatusBadge({ status, runs: [], waitsOnYou: true }));

    assert.deepEqual(badges, [{ tone: "done", label: "done" }, { tone: "failed", label: "failed" }, { tone: "cancelled", label: "cancelled" }]);
  });
});
