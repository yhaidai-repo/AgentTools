import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { DEFAULT_RUN_CONFIG, assignableTypes, type FlowDefinition } from "@powerloom/core";
import type { DuplicateGuard } from "../DuplicateGuard";
import { ReadLog } from "../evidence/ReadLog";
import { createHandOffTool } from "../handoff/handOffTool";
import { decideSettlement } from "../generic/settleTask";
import { createdTaskOutputs } from "./commitCreatedTasks";
import { taskCreateToolOf } from "../testing/taskCreateToolOf";
import { loopRefusalOf } from "./flowCalls";
import { fakeFlowDb, itemsOf } from "./fakeFlowDb";
import type { CreatedTask } from "./models/CreatedTask";
import type { TaskCommitContext } from "./models/TaskCommitContext";

const LIMITS = { depth: 1, maxDepth: 3, maxPerRun: 5, maxPerPbi: 15, createdOnPbi: 0, agentId: "planning", optionNames: [] };
const noDuplicates = { check: () => null, remember: () => undefined } as unknown as DuplicateGuard;
const at = { x: 0, y: 0 };

// start → left, start → right (required); left → merge, right → merge (required); merge → check (optional).
const definition: FlowDefinition = {
  nodes: [
    { id: "start", type: "agent", agent: "starter", kind: "planning", title: "Start", position: at },
    { id: "left", type: "agent", agent: "lefty", kind: "research", title: "Left", position: at },
    { id: "right", type: "agent", agent: "righty", kind: "refinement", title: "Right", position: at },
    { id: "merge", type: "agent", agent: "merger", kind: "implement", title: "Merge", position: at },
    { id: "check", type: "agent", agent: "checker", kind: "test", title: "Check", position: at },
  ],
  edges: [
    { id: "e1", from: "start", to: "left", kind: "required" },
    { id: "e2", from: "start", to: "right", kind: "required" },
    { id: "e3", from: "left", to: "merge", kind: "required" },
    { id: "e4", from: "right", to: "merge", kind: "required" },
    { id: "e5", from: "merge", to: "check", kind: "optional" },
  ],
};

const continuing = { intent: "continue", gate: "none", package: { body: "What I did", refs: { results: ["RUN-5"], items: [], notes: [] } } };

function handOff(to: string, overrides: Record<string, unknown> = {}): CreatedTask {
  return {
    assignee: to, kind: "task", title: `Hand off to ${to}`, goal: "Continue with the result", doneWhen: "The result is used", outOfScope: null, effort: "lookup", reason: "The flow needs it",
    evidence: [], blocking: false, dependsOn: [], options: [], steps: [], docPath: null, handoff: continuing, ...overrides,
  } as unknown as CreatedTask;
}

function contextOf(nodeId: string, taskId: string): TaskCommitContext {
  return { pbiId: 7, vault: "work", docsVault: "work", parentTaskId: taskId, agent: "agent", runId: 11, depth: 0, flow: { flowExecutionId: "FX-001", flowNodeId: nodeId } };
}

describe("a hand-off inside a flow execution", () => {
  it("is sent with the execution it belongs to, for PowerLoom to skip when it was cancelled", async () => {
    const { db } = fakeFlowDb({ definition });

    const outputs = await createdTaskOutputs(db, contextOf("left", "AT-7-001"), [handOff("implement"), handOff("test")]);

    assert.deepEqual([outputs.length, outputs[0].kind, (outputs[0].payload as { executionId: string }).executionId], [1, "items", "FX-001"]);
  });

  it("describes the called node's own task, keyed, marked and with the node's run config, waiting for the sender", async () => {
    const { db } = fakeFlowDb({ definition });

    const [item] = await itemsOf(db, contextOf("left", "AT-7-001"), [handOff("implement")]);

    assert.deepEqual([item.alias, item.kind, item.assignee, item.parentId, item.waits], ["new:1", "implement", "agent:*", "AT-7-001", ["AT-7-001"]]);
    assert.deepEqual([item.flow.joins, item.flow.nodeKey, item.flow.nodeAssignee], [true, "FX-001:merge", "agent:merger"]);

    const markers = item.flow.nodeData;

    assert.deepEqual([markers.flowNodeId, markers.flowId, markers.flowVersion, markers.key, markers.readsReview], ["merge", "FL-1", 2, "FX-001:merge", true]);
    assert.equal(item.flowExecutionId, "FX-001");
    assert.deepEqual(markers.runConfig, { approval: "ask", createTasks: ["test", "research", "refinement"], mustHandOff: [] });
    assert.deepEqual([item.handoff.fromTaskId, item.handoff.intent, item.handoff.toKind], ["AT-7-001", "continue", "agent"]);
  });

  it("names the keys of the node's other required predecessors, for it to wait for the tasks that exist (fan-in)", async () => {
    const { db } = fakeFlowDb({ definition });

    const [item] = await itemsOf(db, contextOf("left", "AT-7-001"), [handOff("implement")]);

    assert.deepEqual(item.flow.predecessorKeys, ["FX-001:right"]);
  });

  it("refuses a hand-off to the sender's own step in the tool, and still takes a question that makes the step wait and run again", async () => {
    const { db } = fakeFlowDb({ definition });
    const noted: CreatedTask[] = [];
    const tool = createHandOffTool(["refinement", "research"], noted, noDuplicates, new ReadLog("n"), LIMITS, (kind, earlier) => loopRefusalOf(db, { flowExecutionId: "FX-001", flowNodeId: "right" }, kind, earlier));
    const input = {
      to: "refinement", item: "task", intent: "continue", gate: "none", title: "Refine again", package: { body: "Answers", results: [], items: [], notes: [] }, goal: "Refine with the answers.",
      done_when: "The refinement is updated", out_of_scope: null, effort: "lookup", reason: "The answers came in.", evidence: [{ source: "S0", ref: "PBI", note: "n" }], blocking: false, depends_on: [], options: [], steps: [], doc_path: null,
    };

    const refused = await tool.handler(input);
    const other = await tool.handler({ ...input, to: "research" });
    const question = await tool.handler({ ...input, to: "person", item: "question", intent: "ask", goal: "Which payer?", reason: "It decides the rules.", options: ["A", "B"], recommended: "A" });

    assert.equal(refused.isError, true);
    assert.match(String(refused.text), /a hand-off to yourself is not allowed/);
    assert.deepEqual([other.isError, question.isError, noted.map((task) => task.assignee)], [undefined, undefined, ["research", "user"]]);
    assert.equal(decideSettlement({ outcome: "success", result: null, handoffs: [{ intent: "ask", toItemId: "Q-7-001" }] as never, openWaitingFor: [], writers: [] }).kind, "wait");
  });

  it("refuses a task_create of the step's own kind with the same message, and takes another kind", async () => {
    const { db } = fakeFlowDb({ definition });
    const guard = (kind: string) => loopRefusalOf(db, { flowExecutionId: "FX-001", flowNodeId: "right" }, kind, []);
    const tool = taskCreateToolOf(["refinement", "research"], [], noDuplicates, new ReadLog("n"), LIMITS, (kind, earlier) => loopRefusalOf(db, { flowExecutionId: "FX-001", flowNodeId: "right" }, kind, earlier));
    const input = { title: "Refine again", goal: "Refine with the answers.", done_when: "The refinement is updated", out_of_scope: null, effort: "lookup", reason: "The answers came in.", evidence: [{ source: "S0", ref: "PBI", note: "n" }], blocking: false, depends_on: [], doc_path: null };

    const refused = await tool.handler({ ...input, assignee: "refinement" });
    const other = await tool.handler({ ...input, assignee: "research" });

    assert.equal(refused.isError, true);
    assert.match(String(refused.text), /a hand-off to yourself is not allowed/);
    assert.equal(other.isError, undefined);
    assert.match(String(await guard("refinement")), /a hand-off to yourself is not allowed/);
    assert.equal(await guard("research"), null);
  });

  it("takes a task_create of the step's own kind outside a flow", async () => {
    const { db } = fakeFlowDb({ definition });

    assert.equal(await loopRefusalOf(db, null, "refinement", []), null);
  });

  it("sends no hand-off row for a run that used task_create, which has none (PowerLoom joins with the goal as the package)", async () => {
    const { db } = fakeFlowDb({ definition });

    const [item] = await itemsOf(db, contextOf("right", "RT-7-002"), [handOff("implement", { handoff: null })]);

    assert.deepEqual([item.handoff, item.waits, item.flow.nodeKey], [null, [], "FX-001:merge"]);
  });

  it("doesn't wait for a sender that only asks, which waits for the task itself", async () => {
    const asking = handOff("implement", { handoff: { ...continuing, intent: "ask" } });
    const { db } = fakeFlowDb({ definition });

    const [item] = await itemsOf(db, contextOf("left", "AT-7-001"), [asking]);

    assert.deepEqual(item.waits, []);
  });

  it("leaves a task for a kind the creating node doesn't call to any agent of the kind, with no placement", async () => {
    const { db } = fakeFlowDb({ definition });

    const [item] = await itemsOf(db, contextOf("left", "AT-7-001"), [handOff("planning")]);

    assert.deepEqual([item.assignee, item.data.flowNodeId, item.data.key, item.flow, item.waits], ["agent:*", "left", undefined, null, null]);
    assert.deepEqual(item.data.dependsOn, []);
  });

  it("writes no flow data for a hand-off outside an execution", async () => {
    const { db } = fakeFlowDb({ definition });

    const [item] = await itemsOf(db, { ...contextOf("left", "AT-7-001"), flow: null }, [handOff("implement")]);

    assert.deepEqual([item.assignee, "flowExecutionId" in item.data, item.data.dependsOn, item.flow], ["agent:*", false, [], null]);
  });
});

// Approval is the user's setting (decision 2026-11-07), so the code holds the next task behind the review, not the agent's
// depends_on: with ask, the task a required hand-off creates (or joins) waits for the review the sender handed to a person.
describe("a hand-off from a node whose approval is ask", () => {
  const planThenBuild: FlowDefinition = {
    nodes: [
      { id: "plan", type: "agent", agent: "planner", kind: "planning", title: "Plan", position: at },
      { id: "build", type: "agent", agent: "builder", kind: "implement", title: "Build", position: at },
    ],
    edges: [{ id: "e1", from: "plan", to: "build", kind: "required" }],
  };

  it("names the sender's task for PowerLoom to find the review it handed off, though the agent set no depends_on", async () => {
    const { db } = fakeFlowDb({ definition: planThenBuild });

    const [item] = await itemsOf(db, contextOf("plan", "DT-7-001"), [handOff("implement")]);

    assert.deepEqual([item.flow.approvalFromTaskId, item.waits], ["DT-7-001", ["DT-7-001"]]);
  });

  it("names no review under auto, for the flow's mode and for the sender's own", async () => {
    const flowAuto = { ...planThenBuild, approval: "auto" as const };
    const nodeAuto = { ...planThenBuild, nodes: planThenBuild.nodes.map((node) => (node.id === "plan" ? { ...node, approval: "auto" as const } : node)) };

    for (const definition of [flowAuto, nodeAuto]) {
      const { db } = fakeFlowDb({ definition });

      const [item] = await itemsOf(db, contextOf("plan", "DT-7-001"), [handOff("implement")]);

      assert.deepEqual([item.flow.approvalFromTaskId, item.waits], [null, ["DT-7-001"]]);
    }
  });

  it("lets a rejected review reach the implementation task, which hands the changes back to planning", async () => {
    const { db } = fakeFlowDb({ definition: planThenBuild });

    const [build] = await itemsOf(db, contextOf("plan", "DT-7-001"), [handOff("implement")]);

    assert.equal(build.flow.nodeData.readsReview, true);
    assert.deepEqual(build.flow.nodeData.runConfig.createTasks, ["planning"]);

    const [handBack] = await itemsOf(db, contextOf("build", "XT-7-003"), [handOff("planning")]);

    assert.deepEqual([handBack.kind, handBack.assignee, handBack.data.flowNodeId, handBack.flow], ["planning", "agent:*", "build", null]);
  });
});

describe("what a run may hand off to", () => {
  const input = {
    to: "implement", item: "task", intent: "continue", gate: "none", title: "Build it", package: { body: "Plan done", results: [], items: [], notes: [] }, goal: "Build the plan.",
    done_when: "The plan is built", out_of_scope: null, effort: "lookup", reason: "The plan is approved.", evidence: [{ source: "S0", ref: "PBI", note: "n" }], blocking: false, depends_on: [], options: [], steps: [], doc_path: null,
  };

  it("takes the flow node's calls in place of the agent's canAssign, beyond it", async () => {
    const config = { ...DEFAULT_RUN_CONFIG, createTasks: ["implement"], mustHandOff: ["implement"] };
    const tool = createHandOffTool(assignableTypes(config, ["research"]), [], noDuplicates, new ReadLog("n"), LIMITS);

    const result = await tool.handler(input);

    assert.equal(result.isError, undefined);
  });

  it("falls back to the agent's canAssign with no run config, and refuses what that leaves out", async () => {
    const tool = createHandOffTool(assignableTypes(DEFAULT_RUN_CONFIG, ["research"]), [], noDuplicates, new ReadLog("n"), LIMITS);

    const result = await tool.handler(input);

    assert.equal(result.isError, true);
    assert.match(String(result.text), /"implement" isn't a task type this run may create \(allowed: research\)/);
  });
});
