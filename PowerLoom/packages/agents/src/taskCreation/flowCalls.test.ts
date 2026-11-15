import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { DEFAULT_RUN_CONFIG, assignableTypes, type FlowDefinition } from "@powerloom/core";
import type { DuplicateGuard } from "../DuplicateGuard";
import { ReadLog } from "../evidence/ReadLog";
import { createHandOffTool } from "../handoff/handOffTool";
import { decideSettlement } from "../generic/settleTask";
import { commitCreatedTasks } from "./commitCreatedTasks";
import { loopRefusalOf } from "./flowCalls";
import { fakeFlowDb } from "./fakeFlowDb";
import type { CreatedTask } from "./models/CreatedTask";
import type { TaskCommitContext } from "./models/TaskCommitContext";

const LIMITS = { depth: 1, maxDepth: 3, maxPerRun: 5, maxPerPbi: 15, createdOnPbi: 0 };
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
  it("is dropped, with every other task of the run, when the execution was cancelled", async () => {
    const { db, saved, handoffs, updated } = fakeFlowDb({ definition, executionStatus: "cancelled" });

    const ids = await commitCreatedTasks(db, contextOf("left", "AT-7-001"), [handOff("implement"), handOff("test")]);

    assert.deepEqual([ids, saved, handoffs, updated], [[], [], [], []]);
  });

  it("is written while the execution runs, done or failed (only a cancel ends what its runs may place)", async () => {
    for (const executionStatus of ["running", "failed", "done"]) {
      const { db, saved } = fakeFlowDb({ definition, executionStatus });

      await commitCreatedTasks(db, contextOf("left", "AT-7-001"), [handOff("implement")]);

      assert.equal(saved.length, 1, executionStatus);
    }
  });

  it("creates the called node's own task, pinned, keyed, marked and with the node's run config, waiting for the sender", async () => {
    const { db, saved, handoffs } = fakeFlowDb({ definition });

    await commitCreatedTasks(db, contextOf("left", "AT-7-001"), [handOff("implement")]);

    const task = saved[0];

    assert.equal(saved.length, 1);
    assert.deepEqual([task.kind, task.assignee, task.parentId], ["implement", "agent:merger", "AT-7-001"]);
    assert.deepEqual([task.data.flowExecutionId, task.data.flowNodeId, task.data.flowId, task.data.flowVersion, task.data.key, task.data.readsReview], ["FX-001", "merge", "FL-1", 2, "FX-001:merge", true]);
    assert.deepEqual(task.data.runConfig, { approval: "ask", createTasks: ["test", "research", "refinement"], mustHandOff: [] });
    assert.deepEqual(task.data.dependsOn, ["AT-7-001"]);
    assert.deepEqual([handoffs.length, handoffs[0].toItemId, handoffs[0].fromTaskId, handoffs[0].intent], [1, "AT-7-002", "AT-7-001", "continue"]);
  });

  it("makes the node's task wait for the tasks of its other required predecessors that exist (fan-in)", async () => {
    const { db, saved } = fakeFlowDb({ definition, predecessors: ["AT-7-005"] });

    await commitCreatedTasks(db, contextOf("left", "AT-7-001"), [handOff("implement")]);

    assert.deepEqual([...saved[0].data.dependsOn].sort(), ["AT-7-001", "AT-7-005"]);
  });

  it("refuses a hand-off to the sender's own step in the tool, and still takes a question that makes the step wait and run again", async () => {
    const { db } = fakeFlowDb({ definition });
    const noted: CreatedTask[] = [];
    const tool = createHandOffTool(["refinement", "research"], noted, noDuplicates, new ReadLog("n"), LIMITS, (kind, earlier, isHandOff) => loopRefusalOf(db, { flowExecutionId: "FX-001", flowNodeId: "right" }, kind, earlier, isHandOff));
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

  it("joins the node's open task when the other predecessor hands off to it: a second hand-off row and a dependency, no second task", async () => {
    const existing = { id: "XT-7-003", status: "open", data: { key: "FX-001:merge", dependsOn: ["AT-7-001"], goal: "Merge" } };
    const { db, saved, handoffs, updated } = fakeFlowDb({ definition, existing });

    const ids = await commitCreatedTasks(db, contextOf("right", "RT-7-002"), [handOff("implement")]);

    assert.deepEqual(ids, ["XT-7-003"]);
    assert.equal(saved.length, 0);
    assert.deepEqual([handoffs.length, handoffs[0].toItemId, handoffs[0].fromTaskId], [1, "XT-7-003", "RT-7-002"]);
    assert.deepEqual(updated[0].data.dependsOn, ["AT-7-001", "RT-7-002"]);
    assert.equal(updated[0].data.key, "FX-001:merge");
  });

  it("joins with the goal as the package when the run used create_task, which has no hand-off", async () => {
    const existing = { id: "XT-7-003", status: "blocked", data: { key: "FX-001:merge", dependsOn: [] } };
    const { db, handoffs, updated } = fakeFlowDb({ definition, existing });

    await commitCreatedTasks(db, contextOf("right", "RT-7-002"), [handOff("implement", { handoff: null })]);

    assert.deepEqual([handoffs[0].intent, handoffs[0].body], ["continue", "Continue with the result"]);
    assert.deepEqual(updated[0].data.dependsOn, []);
  });

  it("creates a plain task for the node's agent when the node's task is closed already (a hand-back loop)", async () => {
    const existing = { id: "XT-7-003", status: "done", data: { key: "FX-001:merge" } };
    const { db, saved } = fakeFlowDb({ definition, existing });

    await commitCreatedTasks(db, contextOf("right", "RT-7-002"), [handOff("implement")]);

    assert.equal(saved.length, 1);
    assert.equal(saved[0].assignee, "agent:merger");
    assert.equal(saved[0].data.key, undefined);
    assert.deepEqual([saved[0].data.flowNodeId, saved[0].data.runConfig], ["right", undefined]);
  });

  it("doesn't wait for a sender that only asks, which waits for the task itself", async () => {
    const asking = handOff("implement", { handoff: { ...continuing, intent: "ask" } });
    const { db, saved } = fakeFlowDb({ definition });

    await commitCreatedTasks(db, contextOf("left", "AT-7-001"), [asking]);

    assert.deepEqual(saved[0].data.dependsOn, []);
  });

  it("leaves a task for a kind the creating node doesn't call to any agent of the kind, as before", async () => {
    const { db, saved } = fakeFlowDb({ definition });

    await commitCreatedTasks(db, contextOf("left", "AT-7-001"), [handOff("planning")]);

    assert.deepEqual([saved[0].assignee, saved[0].data.flowNodeId, saved[0].data.key], ["agent:*", "left", undefined]);
  });

  it("writes no flow data for a hand-off outside an execution", async () => {
    const { db, saved } = fakeFlowDb({ definition });

    await commitCreatedTasks(db, { ...contextOf("left", "AT-7-001"), flow: null }, [handOff("implement")]);

    assert.deepEqual([saved[0].assignee, "flowExecutionId" in saved[0].data, saved[0].data.dependsOn], ["agent:*", false, []]);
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

  it("makes the node's task wait for the review the sender handed off, though the agent set no depends_on", async () => {
    const { db, saved } = fakeFlowDb({ definition: planThenBuild, reviews: ["HT-7-004"] });

    await commitCreatedTasks(db, contextOf("plan", "DT-7-001"), [handOff("implement")]);

    assert.deepEqual([...saved[0].data.dependsOn].sort(), ["DT-7-001", "HT-7-004"]);
  });

  it("waits for the latest review only", async () => {
    const { db, saved } = fakeFlowDb({ definition: planThenBuild, reviews: ["HT-7-002", "HT-7-004"] });

    await commitCreatedTasks(db, contextOf("plan", "DT-7-001"), [handOff("implement")]);

    assert.deepEqual([...saved[0].data.dependsOn].sort(), ["DT-7-001", "HT-7-004"]);
  });

  it("adds the review to a node task another predecessor made first", async () => {
    const existing = { id: "XT-7-003", status: "open", data: { key: "FX-001:build", dependsOn: ["AT-7-001"] } };
    const { db, updated } = fakeFlowDb({ definition: planThenBuild, existing, reviews: ["HT-7-004"] });

    await commitCreatedTasks(db, contextOf("plan", "DT-7-001"), [handOff("implement")]);

    assert.deepEqual(updated[0].data.dependsOn, ["AT-7-001", "DT-7-001", "HT-7-004"]);
  });

  it("waits for no review the sender never handed off", async () => {
    const { db, saved } = fakeFlowDb({ definition: planThenBuild });

    await commitCreatedTasks(db, contextOf("plan", "DT-7-001"), [handOff("implement")]);

    assert.deepEqual(saved[0].data.dependsOn, ["DT-7-001"]);
  });

  it("starts right away under auto, for the flow's mode and for the sender's own", async () => {
    const flowAuto = { ...planThenBuild, approval: "auto" as const };
    const nodeAuto = { ...planThenBuild, nodes: planThenBuild.nodes.map((node) => (node.id === "plan" ? { ...node, approval: "auto" as const } : node)) };

    for (const definition of [flowAuto, nodeAuto]) {
      const { db, saved } = fakeFlowDb({ definition, reviews: ["HT-7-004"] });

      await commitCreatedTasks(db, contextOf("plan", "DT-7-001"), [handOff("implement")]);

      assert.deepEqual(saved[0].data.dependsOn, ["DT-7-001"]);
    }
  });

  it("lets a rejected review reach the implementation task, which hands the changes back to planning", async () => {
    const { db, saved } = fakeFlowDb({ definition: planThenBuild, reviews: ["HT-7-004"] });

    await commitCreatedTasks(db, contextOf("plan", "DT-7-001"), [handOff("implement")]);

    const build = saved[0];

    assert.equal(build.data.readsReview, true);
    assert.deepEqual(build.data.runConfig.createTasks, ["planning"]);

    const handBack = fakeFlowDb({ definition: planThenBuild });

    await commitCreatedTasks(handBack.db, contextOf("build", "XT-7-003"), [handOff("planning")]);

    assert.deepEqual([handBack.saved[0].kind, handBack.saved[0].assignee, handBack.saved[0].data.flowNodeId], ["planning", "agent:*", "build"]);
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
