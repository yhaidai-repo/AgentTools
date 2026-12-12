import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { FlowExecution } from "../models/FlowExecution";
import type { RunRefRow } from "../models/RunRefRow";
import type { TaskRefRow } from "../models/TaskRefRow";
import { executionView } from "./readExecutionRef";
import { runView } from "./readRunRef";
import { taskView } from "./readTaskRef";

const STARTED = new Date("2026-11-10T09:00:00Z");
const ENDED = new Date("2026-11-10T09:30:00Z");

const RUN: RunRefRow = {
  runId: 812,
  agent: "planning",
  taskId: "PT-7-001",
  pbiId: 7,
  outcome: "success",
  error: null,
  startedAt: STARTED,
  endedAt: ENDED,
  resultStatus: "complete",
  resultBody: "# Plan written",
  resultData: { plans: 2 },
  resultEvidence: null,
  resultCreatedAt: ENDED,
};

const TASK: TaskRefRow = {
  id: "DT-7-002",
  kind: "implementation",
  status: "done",
  priority: null,
  title: "Archive expired orders",
  pbiId: 7,
  parentId: "PT-7-001",
  body: "Build the nightly job.",
  resolution: null,
  data: null,
  createdAt: STARTED,
  closedAt: ENDED,
  attachments: [{ id: 9, fileName: "spec.pdf" }],
  results: [{ id: 3, runId: 812 }, { id: 4, runId: null }],
};

const EXECUTION: FlowExecution = {
  id: "FX-001",
  flowId: "FL-002",
  flowVersion: 3,
  vault: "work",
  targetKind: "task",
  pbiId: null,
  pbiTitle: null,
  itemId: "TT-001",
  targetTitle: null,
  status: "running",
  error: null,
  startedAt: STARTED,
  finishedAt: null,
  definition: { nodes: [], edges: [] },
  steps: [
    { nodeId: "plan", itemId: "XT-001", status: "done", runs: 1, lastRunId: 41, agent: "planner", kind: "planning" },
    { nodeId: "build", itemId: null, status: "pending", runs: 0, lastRunId: null, agent: "builder", kind: "implementation" },
  ],
  warnings: [],
  startedOverFrom: null,
  startedOverAs: null,
  startedBy: null,
  loops: [],
  attention: { runInProgress: false, startable: true, waitingForItemId: null, heldReasons: [] },
  factsToConfirm: [],
  retiredFollowUps: [],
};

describe("runView", () => {
  it("shows the run's agent, task, PBI and outcome with the result it wrote", () => {
    assert.deepEqual(runView(RUN), {
      ref: "RUN-812",
      agent: "planning",
      task: "TASK-PT-7-001",
      pbi: "PBI-7",
      outcome: "success",
      error: null,
      startedAt: STARTED,
      endedAt: ENDED,
      result: { status: "complete", body: "# Plan written", data: { plans: 2 }, evidence: null, createdAt: ENDED },
    });
  });

  it("says so when the run wrote no result", () => {
    const view = runView({ ...RUN, outcome: "failed", error: "boom", resultStatus: null, resultBody: null, resultData: null, resultCreatedAt: null }) as Record<string, unknown>;

    assert.equal(view.result, null);
    assert.equal(view.note, "RUN-812 wrote no result (outcome: failed).");
    assert.equal(view.task, "TASK-PT-7-001");
    assert.equal(view.agent, "planning");
  });
});

describe("taskView", () => {
  it("shows the task's own priority, null when it has none", () => {
    const prioritized = taskView({ ...TASK, priority: 2 }) as Record<string, unknown>;
    const plain = taskView(TASK) as Record<string, unknown>;

    assert.deepEqual([prioritized.priority, plain.priority], [2, null]);
  });

  it("shows the task's action, PBI, parent, files and the refs of its results", () => {
    const view = taskView(TASK) as Record<string, unknown>;

    assert.equal(view.ref, "TASK-DT-7-002");
    assert.equal(view.action, "implementation");
    assert.equal(view.pbi, "PBI-7");
    assert.equal(view.parent, "TASK-PT-7-001");
    assert.deepEqual(view.attachments, ["ATT-9 spec.pdf"]);
    assert.deepEqual(view.results, ["RUN-812", "RESULT-4"]);
  });

  it("has no PBI or parent for a task on its own", () => {
    const view = taskView({ ...TASK, pbiId: null, parentId: null, attachments: [], results: [] }) as Record<string, unknown>;

    assert.deepEqual([view.pbi, view.parent, view.attachments, view.results], [null, null, [], []]);
  });
});

describe("executionView", () => {
  it("shows the flow, the target and each step with its node, agent, action, status, task and latest run", () => {
    const view = executionView(EXECUTION, "Plan and build") as Record<string, unknown>;

    assert.equal(view.ref, "FX-001");
    assert.deepEqual(view.flow, { id: "FL-002", name: "Plan and build", version: 3 });
    assert.equal(view.target, "TASK-TT-001");
    assert.equal(view.pbi, null);
    assert.deepEqual(view.steps, [
      { node: "plan", agent: "planner", action: "planning", status: "done", task: "TASK-XT-001", runs: 1, lastRun: "RUN-41" },
      { node: "build", agent: "builder", action: "implementation", status: "pending", task: null, runs: 0, lastRun: null },
    ]);
  });
});
