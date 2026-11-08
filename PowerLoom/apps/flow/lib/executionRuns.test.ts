import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { runsByTask, runsSignature } from "./executionRuns";
import type { RunView } from "./views";

function run(runId: number, taskId: string, outcome: RunView["outcome"] = "success"): RunView {
  return { runId, agent: "a", taskId, taskTitle: taskId, nodeId: null, outcome, error: null, startedAt: "", endedAt: null, resultStatus: null, resultBody: null, resultItemsBody: null, outputs: [], estimate: null, seconds: 0, taskUrl: "", runUrl: "" };
}

describe("runsByTask", () => {
  it("groups the runs by their task, the tasks in the order they first ran", () => {
    const grouped = runsByTask([run(1, "T-1"), run(2, "T-2"), run(3, "T-1")]);

    assert.deepEqual([...grouped.keys()], ["T-1", "T-2"]);
    assert.deepEqual(grouped.get("T-1")?.map((entry) => entry.runId), [1, 3]);
  });

  it("is empty without runs", () => {
    assert.equal(runsByTask([]).size, 0);
  });
});

describe("runsSignature", () => {
  it("changes when a run starts or ends", () => {
    const running = runsSignature([run(1, "T-1", "running")]);

    assert.notEqual(running, runsSignature([run(1, "T-1", "success")]));
    assert.notEqual(running, runsSignature([run(1, "T-1", "running"), run(2, "T-2", "running")]));
  });

  it("stays the same while nothing changed", () => {
    assert.equal(runsSignature([run(1, "T-1")]), runsSignature([run(1, "T-1")]));
  });
});
