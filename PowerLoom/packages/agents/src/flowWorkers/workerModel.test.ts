import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { assignableTypes, flowRunConfigOf, runConfigOf, type FlowDefinition } from "@powerloom/core";
import type { DuplicateGuard } from "../DuplicateGuard";
import { ReadLog } from "../evidence/ReadLog";
import { createHandOffTool } from "../handoff/handOffTool";
import { followUpItem } from "../refinement/refinementFollowUp";
import { taskCreateToolOf } from "../testing/taskCreateToolOf";
import { fakeFlowDb, itemsOf } from "../taskCreation/fakeFlowDb";
import { joinedOpenTaskOf } from "../taskCreation/flowCalls";
import type { CreatedTask } from "../taskCreation/models/CreatedTask";
import type { TaskCommitContext } from "../taskCreation/models/TaskCommitContext";
import { agentOf, coordinatorContext, flowTaskOf, orchestrated, orchestratedDb } from "./fakeOrchestratedFlow";
import { fakeOutputsApi } from "./fakeOutputsApi";
import { openFlowWorkers } from "./openFlowWorkers";

const LIMITS = { depth: 0, maxDepth: 3, maxPerRun: 5, maxPerPbi: 15, createdOnPbi: 0, agentId: "planning", optionNames: [] };
const NO_DUPLICATES = { check: () => null, remember: () => undefined } as unknown as DuplicateGuard;
const EDGES = [{ to: "plan", mode: "task" }];
const COORDINATOR_MODEL = { model: "claude-opus-5-5", effort: "high" } as const;
const TARGET_MODEL = { model: "gpt-6.1-sol" } as const;
const CHEAP = "claude-haiku-5-5";

const context: TaskCommitContext = {
  pbiId: 12, vault: "docs", docsVault: "docs", parentTaskId: "XT-12-001", agent: "coordinator", runId: 7, depth: 0, approval: "auto", runModel: COORDINATOR_MODEL,
  flow: { flowExecutionId: "FX-1", flowNodeId: "lead" },
  flowKey: "FX-1:lead",
};

function inputFor(title: string, overrides: Record<string, unknown> = {}) {
  return {
    assignee: "planner", title, goal: `${title}: the grid shows expired orders (S0).`, done_when: "The writer is named.", out_of_scope: null, effort: "trace", reason: "The fix depends on it.",
    evidence: [{ source: "S0", ref: "PBI description", note: "as reported" }], blocking: true, depends_on: [] as string[], doc_path: null, ...overrides,
  };
}

function handOffInputFor(title: string, overrides: Record<string, unknown> = {}) {
  return { ...inputFor(title), to: "planner", item: "task", intent: "continue", gate: "none", package: { body: "What I found", results: [], items: [], notes: [] }, options: [], recommended: null, steps: [], form: null, blocked_by: [], ...overrides };
}

// The Coordinator's tools with both guards, bound as the toolset binds them.
async function taskRun(nodeTasks: Record<string, unknown>[] = [], approval: "ask" | "auto" = "auto") {
  const definition = orchestrated(EDGES, approval) as unknown as FlowDefinition;
  const db = orchestratedDb(definition, [], nodeTasks);
  const flow = (await openFlowWorkers(coordinatorContext(db), flowTaskOf(), 7))!;
  const runConfig = flowRunConfigOf(definition, definition.nodes[0]);
  const assignable = assignableTypes(runConfigOf({ runConfig }), agentOf("coordinator").canAssign);
  const tasks: CreatedTask[] = [];
  const readLog = new ReadLog("PBI 12: orders past their expiry stay open");
  const joins = (kind: string) => joinedOpenTaskOf(db, context.flow, kind);
  const create = taskCreateToolOf(assignable, tasks, NO_DUPLICATES, readLog, LIMITS, undefined, flow, joins);
  const handOff = createHandOffTool(assignable, tasks, NO_DUPLICATES, readLog, LIMITS, undefined, flow, joins);

  return { tasks, create: (input: object) => create.handler(input as never), handOff: (input: object) => handOff.handler(input as never) };
}

async function committedWorkerTask(overrides: Record<string, unknown>, targetData?: unknown) {
  const run = await taskRun();
  const { db } = fakeFlowDb({ definition: orchestrated(EDGES) as unknown as FlowDefinition, targetData });

  await run.handOff(handOffInputFor("Plan the fix", overrides));

  const [item] = await itemsOf(db, context, run.tasks);

  return item;
}

describe("a worker task of an orchestrated flow and its model", () => {
  it("runs on the target's model, and a follow-up on the Coordinator's, both as the worker's own task the entry never joins", async () => {
    const item = await committedWorkerTask({}, { runModel: TARGET_MODEL });

    assert.deepEqual(item.flow.nodeData.runModel, TARGET_MODEL);
    assert.deepEqual([item.flow.notNodeData.runModel, item.flow.notNodeData.flowNodeId], [COORDINATOR_MODEL, "plan"]);
    assert.equal("runModel" in item.data, false);
    assert.deepEqual(item.data.runConfig, { approval: "auto" });
    assert.deepEqual(item.waits, []);
  });

  it("keeps the model the Coordinator chose for it, wherever PowerLoom places it", async () => {
    const item = await committedWorkerTask({ model: CHEAP }, { runModel: TARGET_MODEL });

    assert.deepEqual(item.data.runModel, { model: CHEAP });
    assert.equal("runModel" in item.flow.nodeData, false);
    assert.equal("runModel" in item.flow.notNodeData, false);
  });
});

describe("a model chosen on a call that joins a worker's task", () => {
  it("is reported as not applied, once, after what the join keeps", async () => {
    const run = await taskRun([{ id: "XT-12-004", status: "open" }]);

    const joined = await run.create(inputFor("Plan the fix", { model: CHEAP }));

    assert.match(joined.text, new RegExp(`^No second task: .*XT-12-004.*Your model choice \\(${CHEAP}\\) is not applied: XT-12-004 keeps its own model\\.$`));
    assert.doesNotMatch(joined.text, /already open for that step/);
  });

  it("is reported for a second call of the same run, whose first call makes the task", async () => {
    const run = await taskRun();

    const first = await run.create(inputFor("Plan the fix", { model: CHEAP }));
    const second = await run.handOff(handOffInputFor("Plan the tests", { model: TARGET_MODEL.model }));

    assert.equal(first.text, "Noted as new:1 for planner; it is created when your run succeeds.");
    assert.match(second.text, /Only your package is added.*Your model choice \(gpt-6\.1-sol\) is not applied: new:1 keeps its own model\.$/);
  });

  it("says nothing about the model when the call chose none", async () => {
    const run = await taskRun([{ id: "XT-12-004", status: "open" }]);

    const joined = await run.create(inputFor("Plan the fix"));

    assert.doesNotMatch(joined.text, /model/);
  });
});

describe("a refused model in an Ask flow", () => {
  it("asks nobody to approve the worker and notes no call", async (test) => {
    const written = fakeOutputsApi(test);
    const run = await taskRun([], "ask");

    const refused = await run.create(inputFor("Plan the fix", { model: "claude-made-up" }));

    assert.equal(refused.isError, true);
    assert.match(refused.text, /isn't in the catalog/);
    assert.deepEqual([written.length, run.tasks.length], [0, 0]);
  });
});

describe("the refinement follow-up of an Auto run with a chosen model", () => {
  it("takes both the model and the approval", () => {
    const followUp = { pbiId: 12, runId: 7, taskId: "RT-12-001", userItemIds: ["Q-12-001"], agentItemIds: [], planningQueued: false, runModel: TARGET_MODEL };

    const item = followUpItem(followUp, "better-refinement", "auto") as Record<string, any>;

    assert.deepEqual([item.data.runModel, item.data.runConfig], [TARGET_MODEL, { approval: "auto" }]);
  });
});
