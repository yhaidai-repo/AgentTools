import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { runWallMs } from "@powerloom/core/src/agentStats/runWallTime";
import type { FlowExecution } from "@powerloom/core/src/models/FlowExecution";
import type { FlowExecutionRun } from "@powerloom/core/src/models/FlowExecutionRun";
import { executionViewOf } from "./views";

const HOUR_MS = 3_600_000;
const START = new Date("2026-12-01T08:00:00Z");

const execution = {
  id: "FX-1", flowId: "f", flowVersion: 1, status: "running", error: null, startedAt: START, finishedAt: null, targetKind: "task", itemId: "CT-1", pbiId: null, definition: { nodes: [], edges: [] },
  steps: [], loops: [], startedBy: null, startedOverAs: null, startedOverFrom: null, attention: { runInProgress: false, startable: false, waitingForItemId: null, heldReasons: [] }, factsToConfirm: [], retiredFollowUps: [],
} as unknown as FlowExecution;

function runOf(runId: number, endedAt: Date | null): FlowExecutionRun {
  return { runId, agent: "plan", taskId: "CT-1", taskTitle: "Plan", flowNodeId: null, parentRunId: null, isLiveSession: false, outcome: endedAt ? "success" : "running", error: null, startedAt: START, endedAt, resultStatus: null, resultBody: null, resultItemsBody: null, outputs: [], estimate: null };
}

describe("a run's seconds on the execution page", () => {
  it("are the runs' own clock: start to end", () => {
    const ended = new Date(START.getTime() + 2 * HOUR_MS);
    const view = executionViewOf(execution, "Flow", { runs: 1, tokens: 0, costUsd: 0, durationMs: 0, workingMs: 0 }, [runOf(1, ended)]);

    assert.equal(view.runs[0].seconds, runWallMs({ startedAt: START, endedAt: ended }, new Date()) / 1000);
    assert.equal(view.runs[0].seconds, 2 * 3600);
  });

  it("run to now while the run goes", () => {
    const before = Date.now();
    const view = executionViewOf(execution, "Flow", { runs: 1, tokens: 0, costUsd: 0, durationMs: 0, workingMs: 0 }, [runOf(2, null)]);

    assert.ok(view.runs[0].seconds * 1000 >= before - START.getTime());
  });
});
