import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { FlowWorkerTask, OpenWorkerApproval, RunAgentSessionView } from "@powerloom/core";
import type { FlowDefinition } from "@powerloom/core/src/models/FlowDefinition";
import type { PowerLoomDb } from "@powerloom/db";
import type { ExecutionCoordinationGroup } from "@/models/ExecutionCoordinationGroup";
import { loadExecutionWorkers } from "./executionWorkers";

const at = { x: 0, y: 0 };

const orchestrated: FlowDefinition = {
  kind: "orchestrated",
  nodes: [
    { id: "coordinate", type: "agent", agent: "coordinator", kind: "coordination", title: "Coordinate", position: at, entry: true },
    { id: "build", type: "agent", agent: "builder", kind: "implement", title: "Build", position: at },
  ],
  edges: [{ id: "e1", from: "coordinate", to: "build", kind: "optional", mode: "task" }],
};

const fixedFlow: FlowDefinition = { ...orchestrated, kind: "fixed" };

// The reads in the order the loader makes them: the worker tasks, then the open approval questions.
function dbAnswering(tasks: FlowWorkerTask[], approvals: OpenWorkerApproval[]) {
  const answers: unknown[][] = [tasks, approvals];
  const asked = { selects: 0 };
  const builder = {
    select: () => { asked.selects += 1; return builder; },
    from: () => builder,
    where: () => {
      const rows = answers.shift() ?? [];

      return { orderBy: async () => rows };
    },
  };

  return { db: builder as unknown as PowerLoomDb, asked };
}

function turn(runId: number, worker: string, overrides: Partial<RunAgentSessionView> = {}): RunAgentSessionView {
  return { runId, parentRunId: 5, worker, model: null, modelLabel: null, startedAt: new Date(0), endedAt: null, isFollowUp: false, continuesRunId: null, threadRootRunId: runId, message: "m", answer: null, fullAnswer: null, status: null, outcome: "running", error: null, costUsd: null, ...overrides };
}

function groupsOf(...agentSessions: RunAgentSessionView[]): ExecutionCoordinationGroup[] {
  return [{ caller: {} as ExecutionCoordinationGroup["caller"], agentSessions }];
}

function task(taskId: string, status: FlowWorkerTask["status"], latestOutcome: string | null): FlowWorkerTask {
  return { taskId, nodeId: "build", status, latestOutcome };
}

describe("loadExecutionWorkers", () => {
  it("shows each session where its latest message stands, with Cancel only while it runs", async () => {
    const sessions = [
      turn(11, "reviewer", { outcome: "success", fullAnswer: "yes" }),
      turn(12, "planner"),
      turn(13, "reviewer", { threadRootRunId: 11, continuesRunId: 11, outcome: "aborted", fullAnswer: "so far" }),
      turn(14, "scout", { outcome: "failed" }),
      turn(15, "tester", { outcome: "max-turns", fullAnswer: "partial" }),
    ];
    const workers = await loadExecutionWorkers(dbAnswering([], []).db, "FX-1", fixedFlow, groupsOf(...sessions));

    assert.deepEqual(workers.map((worker) => [worker.agent, worker.label, worker.status, worker.cancel]), [
      ["reviewer", "RUN-13", "stopped", null],
      ["planner", "RUN-12", "running", { kind: "session", runId: 12 }],
      ["scout", "RUN-14", "failed", null],
      ["tester", "RUN-15", "answered", null],
    ]);
  });

  it("shows each worker task of an orchestrated execution under its node's agent, with Cancel while it isn't closed", async () => {
    const tasks = [
      task("XT-1", "in-progress", "running"),
      task("XT-2", "done", "success"),
      task("XT-3", "blocked", "aborted"),
      task("XT-4", "open", "failed"),
      task("XT-5", "open", null),
      task("XT-6", "blocked", "success"),
      task("XT-7", "cancelled", null),
    ];
    const workers = await loadExecutionWorkers(dbAnswering(tasks, []).db, "FX-1", orchestrated, []);

    assert.deepEqual(workers.map((worker) => [worker.label, worker.status]), [["XT-1", "running"], ["XT-2", "done"], ["XT-3", "stopped"], ["XT-4", "failed"], ["XT-5", "queued"], ["XT-6", "blocked"], ["XT-7", "stopped"]]);
    assert.deepEqual(workers.map((worker) => worker.cancel?.kind === "task" ? worker.cancel.taskId : null), ["XT-1", null, "XT-3", "XT-4", "XT-5", "XT-6", null]);
    assert.deepEqual([...new Set(workers.map((worker) => worker.agent))], ["builder"]);
    assert.equal(workers[0].href, "/tasks/XT-1");
  });

  it("lists a worker waiting for approval while its question is open, linking to it", async () => {
    const workers = await loadExecutionWorkers(dbAnswering([], [{ questionId: "Q-1", workerId: "builder" }]).db, "FX-1", orchestrated, []);

    assert.deepEqual(workers, [{ key: "approval-Q-1", agent: "builder", status: "waiting for approval", href: "/tasks/Q-1", label: "Q-1", cancel: null }]);
  });

  it("reads no tasks or approvals for a fixed flow, whose tasks are its steps", async () => {
    const { db, asked } = dbAnswering([task("XT-1", "in-progress", "running")], []);

    assert.deepEqual(await loadExecutionWorkers(db, "FX-1", fixedFlow, []), []);
    assert.equal(asked.selects, 0);
  });
});
