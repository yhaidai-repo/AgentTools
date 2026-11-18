import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { FlowDefinition } from "@powerloom/core";
import { fakeFlowDb, itemsOf } from "./fakeFlowDb";
import type { CreatedTask } from "./models/CreatedTask";
import type { TaskCommitContext } from "./models/TaskCommitContext";

// A task created inside a flow execution (PowerLoom Flow phase 2) carries the creating task's execution; for a node the
// creating node calls it is that node's own task (flowCalls.test.ts), otherwise it inherits the creating task's node. A
// task created outside an execution carries neither.
describe("createdTaskOutputs and flow executions", () => {
  const task: CreatedTask = {
    assignee: "research", kind: "task", title: "Check the record", goal: "Inspect the record", doneWhen: "A checked result is saved", outOfScope: null, effort: "trace", reason: "A decision depends on it",
    evidence: [], blocking: false, dependsOn: [], options: [], steps: [], docPath: null, handoff: null,
  } as unknown as CreatedTask;

  // plan → research (optional, scout); plan → test (optional, tester).
  const definition: FlowDefinition = {
    nodes: [
      { id: "plan", type: "agent", agent: "planner", kind: "planning", title: "Plan", position: { x: 1, y: 0 } },
      { id: "scout", type: "agent", agent: "scout", kind: "research", title: "Research", position: { x: 2, y: 0 } },
      { id: "tester", type: "agent", agent: "tester", kind: "test", title: "Test", position: { x: 2, y: 1 } },
    ],
    edges: [
      { id: "e2", from: "plan", to: "scout", kind: "optional" },
      { id: "e3", from: "plan", to: "tester", kind: "optional" },
    ],
  };

  const context: TaskCommitContext = { pbiId: 7, vault: "work", docsVault: "work", parentTaskId: "XT-7-001", agent: "planner", runId: 11, depth: 0 };

  it("writes the execution on what the run created, the called node on its task and the parent's node on a question", async () => {
    const { db } = fakeFlowDb({ definition });

    const items = await itemsOf(db, { ...context, flow: { flowExecutionId: "FX-001", flowNodeId: "plan" } }, [task, { ...task, assignee: "user", kind: "question", title: "Which tenant?" }]);

    assert.equal(items.length, 2);
    assert.equal(items[0].parentId, "XT-7-001");
    assert.equal(items[0].data.flowExecutionId, "FX-001");
    assert.equal(items[0].data.flowNodeId, "plan");
    assert.equal(items[0].flow.nodeData.flowNodeId, "scout");
    assert.equal(items[0].flow.nodeKey, "FX-001:scout");
    assert.equal(items[1].kind, "question");
    assert.equal(items[1].data.flowExecutionId, "FX-001");
    assert.equal(items[1].data.flowNodeId, "plan");
  });

  it("pins what a run created inside an execution to the agent the flow sets for its kind", async () => {
    const { db } = fakeFlowDb({ definition });
    const test = { ...task, assignee: "test", title: "Test it" } as CreatedTask;
    const refinement = { ...task, assignee: "refinement", title: "Refine it" } as CreatedTask;

    const items = await itemsOf(db, { ...context, flow: { flowExecutionId: "FX-001", flowNodeId: "plan" } }, [task, test, refinement]);

    assert.deepEqual(items.map((item) => [item.kind, item.flow?.nodeAssignee ?? item.assignee]), [["research", "agent:scout"], ["test", "agent:tester"], ["refinement", "agent:*"]]);
  });

  it("leaves the task for any agent when the creating node calls no node of its kind", async () => {
    const { db } = fakeFlowDb({ definition });

    const [item] = await itemsOf(db, { ...context, flow: { flowExecutionId: "FX-001", flowNodeId: "scout" } }, [task]);

    assert.deepEqual([item.assignee, item.flow], ["agent:*", null]);
  });

  it("writes no markers outside an execution", async () => {
    const { db } = fakeFlowDb({ definition });

    const [item] = await itemsOf(db, context, [task]);

    assert.equal("flowExecutionId" in item.data, false);
    assert.equal("flowNodeId" in item.data, false);
    assert.deepEqual([item.assignee, item.flow], ["agent:*", null]);
  });
});
