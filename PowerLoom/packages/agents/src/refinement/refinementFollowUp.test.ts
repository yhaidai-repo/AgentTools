import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { flowMarkersOf, type FlowDefinition } from "@powerloom/core";
import { followUpOf } from "../betterRefinement/commitBetterRefinement";
import { fakeFlowDb, itemsOf } from "../taskCreation/fakeFlowDb";
import type { CreatedTask } from "../taskCreation/models/CreatedTask";
import type { TaskCommitContext } from "../taskCreation/models/TaskCommitContext";
import { followUpDependsOn, followUpItem } from "./refinementFollowUp";

const RUN = { pbiId: 30474, runId: 1438, taskId: "RT-30474-001" };

describe("refinement follow-up's model", () => {
  const open = { ...RUN, userItemIds: ["Q-30474-001"], agentItemIds: [], planningQueued: false };

  it("takes the model chosen for the run's own task, and none when it has none", () => {
    const withModel = followUpItem({ ...open, runModel: { model: "gpt-6.1-sol", effort: "low" } }, "better-refinement") as Record<string, any>;
    const without = followUpItem(open, "better-refinement") as Record<string, any>;

    assert.deepEqual(withModel.data.runModel, { model: "gpt-6.1-sol", effort: "low" });
    assert.equal("runModel" in without.data, false);
  });

  it("reads the model off the run's task data, and none off data that can't be read", () => {
    const tasks = [{ assignee: "user" }] as CreatedTask[];

    assert.deepEqual(followUpOf({ id: RUN.taskId, pbiId: RUN.pbiId, data: { runModel: { model: "claude-haiku-5-5" } } }, RUN.runId, tasks, ["Q-1"]).runModel, { model: "claude-haiku-5-5" });
    assert.equal(followUpOf({ id: RUN.taskId, pbiId: RUN.pbiId, data: { runModel: { model: "" } } }, RUN.runId, tasks, ["Q-1"]).runModel, null);
    assert.equal(followUpOf({ id: RUN.taskId, pbiId: RUN.pbiId }, RUN.runId, tasks, ["Q-1"]).runModel, null);
  });
});

describe("refinement follow-up", () => {
  it("waits for the user's items and the run's research when the run handed work to the user", () => {
    const dependsOn = followUpDependsOn({ ...RUN, userItemIds: ["Q-30474-001", "HT-30474-002"], agentItemIds: ["AT-30474-001"], planningQueued: false });

    assert.deepEqual(dependsOn, ["Q-30474-001", "HT-30474-002", "AT-30474-001"]);
  });

  it("is not needed without user items or when the run queued planning", () => {
    assert.deepEqual(followUpDependsOn({ ...RUN, userItemIds: [], agentItemIds: ["AT-30474-001"], planningQueued: false }), []);
    assert.deepEqual(followUpDependsOn({ ...RUN, userItemIds: ["Q-30474-001"], agentItemIds: [], planningQueued: true }), []);
  });

  it("takes Refinement's created tasks by assignee, in their committed order", () => {
    const tasks = [{ assignee: "user" }, { assignee: "research" }, { assignee: "user" }, { assignee: "docs" }] as CreatedTask[];

    const followUp = followUpOf({ id: RUN.taskId, pbiId: RUN.pbiId }, RUN.runId, tasks, ["Q-30474-001", "AT-30474-001", "HT-30474-002", "WT-007"]);

    assert.deepEqual({ users: followUp.userItemIds, agents: followUp.agentItemIds, planning: followUp.planningQueued }, { users: ["Q-30474-001", "HT-30474-002"], agents: ["AT-30474-001"], planning: false });
  });

  it("hands the work on with a continue hand-off that PowerLoom attaches to the refinement already open or a new one", () => {
    const item = followUpItem({ ...RUN, userItemIds: ["Q-30474-001"], agentItemIds: [], planningQueued: false }, "better-refinement") as Record<string, any>;

    assert.deepEqual(item.attach, { kind: "refinement", excludeTaskId: "RT-30474-001" });
    assert.deepEqual([item.prefix, item.pbiId, item.kind, item.data.dependsOn], ["RT", 30474, "refinement", ["Q-30474-001"]]);
    assert.deepEqual([item.handoff.fromTaskId, item.handoff.fromAgent, item.handoff.toKind, item.handoff.intent, item.handoff.refs.items], ["RT-30474-001", "better-refinement", "agent", "continue", ["Q-30474-001"]]);
    assert.match(item.handoff.body, /Refinement v@item.refinementVersion handed questions/);
  });

  it("hands nothing on when no follow-up is needed", () => {
    assert.equal(followUpItem({ ...RUN, userItemIds: [], agentItemIds: [], planningQueued: false }, "better-refinement"), null);
  });
});

// Bug 9000019: the follow-up of a flow's refinement step was made outside the execution, so its hand-off made a second planning task.
describe("refinement follow-up of a flow's step", () => {
  const open = { ...RUN, userItemIds: ["Q-30474-004"], agentItemIds: [], planningQueued: false };
  const definition: FlowDefinition = {
    nodes: [
      { id: "refine", type: "agent", agent: "better-refinement", kind: "refinement", title: "Refine", position: { x: 0, y: 0 } },
      { id: "plan", type: "agent", agent: "planning", kind: "planning", title: "Plan", position: { x: 0, y: 0 } },
    ],
    edges: [{ id: "e1", from: "refine", to: "plan", kind: "required" }],
  };
  const handOffToPlanning = {
    assignee: "planning", kind: "task", title: "Plan it", goal: "Plan", doneWhen: "Planned", outOfScope: null, effort: "lookup", reason: "Refined", evidence: [], blocking: false, dependsOn: [], options: [], steps: [], docPath: null,
    handoff: { intent: "continue", gate: "none", package: { body: "Refined", refs: { results: [], items: [], notes: [] } } },
  } as unknown as CreatedTask;

  it("stays under the run's task and in its execution and node, without the node's key", () => {
    const item = followUpItem({ ...open, flow: { flowExecutionId: "FX-007", flowNodeId: "refine" } }, "better-refinement") as Record<string, any>;

    assert.deepEqual([item.parentId, item.flowExecutionId, item.data.flowNodeId], ["RT-30474-001", "FX-007", "refine"]);
    assert.deepEqual(["key" in item.data, "flowRound" in item.data, "flowExecutionId" in item.data], [false, false, false]);
  });

  it("keeps the round of a loop's step", () => {
    const item = followUpItem({ ...open, flow: { flowExecutionId: "FX-007", flowNodeId: "refine", flowRound: 2 } }, "better-refinement") as Record<string, any>;

    assert.equal(item.data.flowRound, 2);
  });

  it("outside a flow stays under the run's task and in no execution", () => {
    const item = followUpItem(open, "better-refinement") as Record<string, any>;

    assert.deepEqual([item.parentId, item.flowExecutionId, "flowNodeId" in item.data], ["RT-30474-001", null, false]);
  });

  it("takes the flow of the run's task", () => {
    const tasks = [{ assignee: "user" }] as CreatedTask[];
    const flow = { flowExecutionId: "FX-007", flowNodeId: "refine" };

    assert.deepEqual(followUpOf({ id: RUN.taskId, pbiId: RUN.pbiId, flow }, RUN.runId, tasks, ["Q-1"]).flow, flow);
    assert.equal(followUpOf({ id: RUN.taskId, pbiId: RUN.pbiId }, RUN.runId, tasks, ["Q-1"]).flow, null);
  });

  it("hands on to the flow's planning step, which PowerLoom joins, instead of a planning task outside the flow", async () => {
    const { db } = fakeFlowDb({ definition });
    const item = followUpItem({ ...open, flow: { flowExecutionId: "FX-007", flowNodeId: "refine" } }, "better-refinement") as Record<string, any>;
    const followUpTask = { flowExecutionId: item.flowExecutionId, data: item.data };
    const context: TaskCommitContext = { pbiId: RUN.pbiId, vault: "work", docsVault: "work", parentTaskId: "RT-30474-002", agent: "better-refinement", runId: 1440, depth: 0, flow: flowMarkersOf(followUpTask) };

    const [handOff] = await itemsOf(db, context, [handOffToPlanning]);

    assert.deepEqual([handOff.flowExecutionId, handOff.flow.joins, handOff.flow.nodeKey], ["FX-007", true, "FX-007:plan"]);
  });
});
