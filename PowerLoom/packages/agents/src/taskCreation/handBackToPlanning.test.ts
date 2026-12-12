import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { DEFAULT_RUN_CONFIG, assignableTypes, runConfigOf, type FlowDefinition } from "@powerloom/core";
import type { DuplicateGuard } from "../DuplicateGuard";
import { ReadLog } from "../evidence/ReadLog";
import { createHandOffTool } from "../handoff/handOffTool";
import { fakeFlowDb, itemsOf } from "./fakeFlowDb";
import type { CreatedTask } from "./models/CreatedTask";

const LIMITS = { depth: 1, maxDepth: 3, maxPerRun: 5, maxPerPbi: 15, createdOnPbi: 0, agentId: "planning", optionNames: [] };
const noDuplicates = { check: () => null, remember: () => undefined } as unknown as DuplicateGuard;

// plan → build (required): the flow gives build the kinds of its required predecessors to create, so it may
// hand work back to planning.
const definition: FlowDefinition = {
  nodes: [
    { id: "plan", type: "agent", agent: "planner", kind: "planning", title: "Plan", position: { x: 1, y: 0 } },
    { id: "build", type: "agent", agent: "builder", kind: "implement", title: "Build", position: { x: 2, y: 0 } },
  ],
  edges: [{ id: "e2", from: "plan", to: "build", kind: "required" }],
};

const changes = {
  to: "planning", item: "task", intent: "continue", gate: "none", title: "Plan again with the review's changes",
  package: { body: "The review asked for changes: archive after 30 days.", results: [], items: ["HT-1-003"], notes: [] },
  goal: "Plan again with the changes.", done_when: "A new plan covers the changes", out_of_scope: null, effort: "lookup",
  reason: "The review asked for changes.", evidence: [{ source: "S0", ref: "PBI description", note: "orders past their expiry stay open" }],
  blocking: true, depends_on: [], options: [], steps: [], doc_path: null,
};

// What the engine's run config gives the implementation node of that flow (FlowRunConfig).
const implementationConfig = { ...DEFAULT_RUN_CONFIG, createTasks: ["planning"] };

describe("an implementation run in a flow that hands the review's changes back to planning", () => {
  it("is allowed the hand-off, and the new planning task follows today's chain inside the execution", async () => {
    const tasks: CreatedTask[] = [];
    const tool = createHandOffTool(assignableTypes(implementationConfig, ["planning"]), tasks, noDuplicates, new ReadLog("orders past their expiry stay open"), LIMITS);
    const { db } = fakeFlowDb({ definition });

    const result = await tool.handler(changes);

    const [item] = await itemsOf(db, { pbiId: 7, vault: "work", docsVault: "work", parentTaskId: "XT-7-002", agent: "builder", runId: 12, depth: 0, flow: { flowExecutionId: "FX-001", flowNodeId: "build" } }, tasks);

    assert.equal(result.isError, undefined);
    assert.equal(item.kind, "planning");
    assert.deepEqual([item.flowExecutionId, item.data.flowNodeId, item.parentId], ["FX-001", "build", "XT-7-002"]);
    assert.equal(item.flow, null);
    assert.equal("runConfig" in item.data, false);
    assert.deepEqual(runConfigOf(item.data), DEFAULT_RUN_CONFIG);
  });

  it("is refused a hand-off to a task type the flow doesn't list for the node", async () => {
    const tasks: CreatedTask[] = [];
    const tool = createHandOffTool(assignableTypes(implementationConfig, ["planning", "research"]), tasks, noDuplicates, new ReadLog("orders past their expiry stay open"), LIMITS);

    const refused = await tool.handler({ ...changes, to: "research" });

    assert.match(refused.text, /"research" isn't a task type this run may create \(allowed: planning\)/);
    assert.equal(tasks.length, 0);
  });
});
