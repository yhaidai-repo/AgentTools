import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { runCountsOf, runsByTask, runsSignature } from "./executionRuns";
import type { RunView } from "./views";

function run(runId: number, taskId: string, outcome: RunView["outcome"] = "success", parentRunId: number | null = null): RunView {
  return { runId, parentRunId, askedByRunId: parentRunId, isLiveSession: parentRunId !== null, agent: "a", taskId, taskTitle: taskId, nodeId: null, outcome, error: null, startedAt: "", endedAt: null, resultStatus: null, resultBody: null, resultItemsBody: null, outputs: [], estimate: null, seconds: 0, taskUrl: "", runUrl: "" };
}

describe("runsByTask", () => {
  it("groups the runs by their task, the tasks in the order they first ran", () => {
    const grouped = runsByTask([run(1, "T-1"), run(2, "T-2"), run(3, "T-1")]);

    assert.deepEqual([...grouped.keys()], ["T-1", "T-2"]);
    assert.deepEqual(grouped.get("T-1")?.map((entry) => entry.runId), [1, 3]);
  });

  it("leaves a worker's agent session out: it wrote no result of the task", () => {
    const grouped = runsByTask([run(1, "T-1"), run(2, "T-1", "success", 1)]);

    assert.deepEqual(grouped.get("T-1")?.map((entry) => entry.runId), [1]);
  });

  it("is empty without runs", () => {
    assert.equal(runsByTask([]).size, 0);
  });
});

describe("runCountsOf", () => {
  it("counts the runs a person stopped as cancelled, not failed", () => {
    const runs = [run(1, "T-1", "success"), run(2, "T-1", "aborted"), run(3, "T-2", "failed"), run(4, "T-2", "timeout")];

    assert.deepEqual(runCountsOf(runs), { failed: 2, cancelled: 1 });
  });

  it("counts nothing for runs that went well or are still going", () => {
    assert.deepEqual(runCountsOf([run(1, "T-1", "success"), run(2, "T-1", "running")]), { failed: 0, cancelled: 0 });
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
