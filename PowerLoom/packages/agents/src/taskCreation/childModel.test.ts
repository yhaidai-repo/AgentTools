import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { FlowDefinition } from "@powerloom/core";
import { z } from "zod";
import type { DuplicateGuard } from "../DuplicateGuard";
import { ReadLog } from "../evidence/ReadLog";
import { createHandOffTool } from "../handoff/handOffTool";
import { fakeFlowDb, itemsOf } from "./fakeFlowDb";
import { taskCreateToolOf } from "../testing/taskCreateToolOf";
import type { CreatedTask } from "./models/CreatedTask";
import type { TaskCommitContext } from "./models/TaskCommitContext";
import type { TaskCreationLimits } from "./models/TaskCreationLimits";

const LIMITS: TaskCreationLimits = { depth: 1, maxDepth: 3, maxPerRun: 5, maxPerPbi: 15, createdOnPbi: 0, agentId: "planning", optionNames: ["maxTasksPerPbi", "Agent tasks per PBI"] };
const EVIDENCE = [{ source: "S0", ref: "PBI description", note: "the symptom as reported" }];
const noDuplicates = { check: () => null, remember: () => undefined } as unknown as DuplicateGuard;
const PARENT_MODEL = { model: "claude-opus-5-5", effort: "high" } as const;

const task: CreatedTask = {
  assignee: "research", kind: "task", title: "Check the record", goal: "Inspect the record", doneWhen: "A checked result is saved", outOfScope: null, effort: "trace", reason: "A decision depends on it",
  evidence: [], blocking: false, dependsOn: [], options: [], steps: [], form: null, docPath: null, handoff: null,
};

const context: TaskCommitContext = { pbiId: 7, vault: "work", docsVault: "work", parentTaskId: "XT-7-001", agent: "planner", runId: 11, depth: 0 };

const definition: FlowDefinition = {
  nodes: [
    { id: "plan", type: "agent", agent: "planner", kind: "planning", title: "Plan", position: { x: 1, y: 0 } },
    { id: "scout", type: "agent", agent: "scout", kind: "research", title: "Research", position: { x: 2, y: 0 } },
  ],
  edges: [{ id: "e1", from: "plan", to: "scout", kind: "optional" }],
};

function create(overrides: Record<string, unknown> = {}) {
  return {
    assignee: "research", title: "Why do expired orders stay open?", goal: "The grid shows orders past their expiry.", done_when: "The writer is named, with evidence.", out_of_scope: null, effort: "trace",
    reason: "The fix depends on the cause.", evidence: EVIDENCE, blocking: true, depends_on: [], doc_path: null, ...overrides,
  };
}

function handOff(overrides: Record<string, unknown> = {}) {
  return {
    to: "research", item: "task", intent: "continue", gate: "none", title: "Trace the writer", package: { body: "What I found.", results: [], items: [], notes: [] }, goal: "Find the writer.", done_when: "Named, with evidence.",
    out_of_scope: null, effort: "trace", reason: "The fix depends on it.", evidence: EVIDENCE, blocking: true, depends_on: [], options: [], steps: [], doc_path: null, ...overrides,
  };
}

function createTool() {
  const tasks: CreatedTask[] = [];

  return { tasks, tool: taskCreateToolOf(["research", "docs"], tasks, noDuplicates, new ReadLog("PBI 34881: expired orders stay open"), LIMITS) };
}

function handOffTool() {
  const tasks: CreatedTask[] = [];

  return { tasks, tool: createHandOffTool(["research", "implement"], tasks, noDuplicates, new ReadLog("PBI 34881: expired orders stay open"), LIMITS) };
}

const parsed = (tool: { input: z.ZodRawShape }, input: Record<string, unknown>) => z.object(tool.input).parse(input);

describe("a child task's model, as the items it is committed as", () => {
  it("inherits the creating task's model and effort when its creator chose none", async () => {
    const { db } = fakeFlowDb({ definition });

    const [item] = await itemsOf(db, { ...context, runModel: PARENT_MODEL }, [task]);

    assert.deepEqual(item.data.runModel, PARENT_MODEL);
  });

  it("takes what its creator chose over the creating task's, effort included", async () => {
    const { db } = fakeFlowDb({ definition });

    const items = await itemsOf(db, { ...context, runModel: PARENT_MODEL }, [{ ...task, runModel: { model: "claude-haiku-5-5" } }, { ...task, runModel: { model: "gpt-6.1-sol", effort: "low" } }]);

    assert.deepEqual(items.map((item) => item.data.runModel), [{ model: "claude-haiku-5-5" }, { model: "gpt-6.1-sol", effort: "low" }]);
  });

  it("has none when neither its creator nor the creating task chose one, so its agent's model applies", async () => {
    const { db } = fakeFlowDb({ definition });

    const [item] = await itemsOf(db, context, [task]);

    assert.equal("runModel" in item.data, false);
  });

  it("is the execution's target task's model, not the sender's, for the task a flow node's call makes, beside the node's own markers", async () => {
    const { db } = fakeFlowDb({ definition, targetData: { runModel: { model: "gpt-6.1-sol" } } });

    const [item] = await itemsOf(db, { ...context, runModel: PARENT_MODEL, flow: { flowExecutionId: "FX-001", flowNodeId: "plan" } }, [task]);

    assert.deepEqual(item.flow.nodeData.runModel, { model: "gpt-6.1-sol" });
    assert.equal(item.flow.nodeData.flowNodeId, "scout");
    assert.equal("runModel" in item.data, false);
  });

  it("doesn't pass a model chosen for one step on to the next: a node's task takes the target's, so a cheap choice stays with its child", async () => {
    const { db } = fakeFlowDb({ definition });
    const cheapSender = { ...context, runModel: { model: "claude-haiku-5-5" }, flow: { flowExecutionId: "FX-001", flowNodeId: "plan" } } as TaskCommitContext;

    const [item] = await itemsOf(db, cheapSender, [task]);

    assert.equal("runModel" in item.flow.nodeData, false);
    assert.equal("runModel" in item.data, false);
  });

  it("keeps a model its creator chose for a node's task on that task alone, ahead of the target's", async () => {
    const { db } = fakeFlowDb({ definition, targetData: { runModel: { model: "gpt-6.1-sol" } } });

    const [item] = await itemsOf(db, { ...context, flow: { flowExecutionId: "FX-001", flowNodeId: "plan" } }, [{ ...task, runModel: { model: "claude-haiku-5-5" } }]);

    assert.deepEqual(item.data.runModel, { model: "claude-haiku-5-5" });
    assert.equal("runModel" in item.flow.nodeData, false);
  });

  it("inherits the creating task's model for a task inside a flow that is no node's, and for a node's task that isn't the node's own", async () => {
    const { db } = fakeFlowDb({ definition, targetData: { runModel: { model: "gpt-6.1-sol" } } });
    const flowContext = { ...context, runModel: PARENT_MODEL, flow: { flowExecutionId: "FX-001", flowNodeId: "plan" } } as TaskCommitContext;

    const [free, placed] = await itemsOf(db, flowContext, [{ ...task, assignee: "implement", title: "Not a call of the node" }, task]);

    assert.deepEqual(free.data.runModel, PARENT_MODEL);
    assert.deepEqual(placed.flow.notNodeData.runModel, PARENT_MODEL);
  });

  it("is given to a docs task too, and never to a question for a person", async () => {
    const { db } = fakeFlowDb({ definition });
    const docs = { ...task, assignee: "docs", docPath: "shop/orders/note.md" };

    const items = await itemsOf(db, { ...context, runModel: PARENT_MODEL }, [docs, { ...task, assignee: "user", kind: "question", title: "Which tenant?" }]);

    assert.deepEqual(items[0].data.runModel, PARENT_MODEL);
    assert.equal("runModel" in items[1].data, false);
  });
});

describe("task_create and hand_off with a model", () => {
  it("note the model and effort a coordinator chose on the child, and none when it leaves them out", async () => {
    const created = createTool();
    const handed = handOffTool();

    await created.tool.handler(parsed(created.tool, create({ model: "claude-haiku-5-5", model_effort: "low" })));
    await created.tool.handler(parsed(created.tool, create({ title: "Another" })));
    await handed.tool.handler(parsed(handed.tool, handOff({ model: "gpt-6.1-sol" })));
    await handed.tool.handler(parsed(handed.tool, handOff({ title: "Another hand-off" })));

    assert.deepEqual(created.tasks.map((child) => child.runModel ?? null), [{ model: "claude-haiku-5-5", effort: "low" }, null]);
    assert.deepEqual(handed.tasks.map((child) => child.runModel ?? null), [{ model: "gpt-6.1-sol" }, null]);
  });

  it("refuse a model the catalog doesn't list with the valid ids, and create nothing", async () => {
    const created = createTool();
    const handed = handOffTool();

    const refusedCreate = await created.tool.handler(parsed(created.tool, create({ model: "claude-made-up" })));
    const refusedHandOff = await handed.tool.handler(parsed(handed.tool, handOff({ model: "claude-made-up" })));

    for (const refused of [refusedCreate, refusedHandOff]) {
      assert.equal(refused.isError, true);
      assert.match(refused.text, /model "claude-made-up" isn't in the catalog: .*claude-haiku-5-5.*gpt-6\.1-sol/);
    }

    assert.deepEqual([created.tasks.length, handed.tasks.length], [0, 0]);
  });

  it("refuse an effort without a model", async () => {
    const created = createTool();

    const refused = await created.tool.handler(parsed(created.tool, create({ model_effort: "low" })));

    assert.equal(refused.isError, true);
    assert.match(refused.text, /model_effort belongs to a model/);
  });

  it("give a hand-off to a person no model, whatever is passed", async () => {
    const handed = handOffTool();

    await handed.tool.handler(parsed(handed.tool, handOff({ to: "person", item: "question", intent: "ask", gate: "answer", options: ["a", "b"], recommended: "a", model: "claude-haiku-5-5" })));

    assert.equal(handed.tasks[0]?.runModel ?? null, null);
  });

  it("tell the agent to pick the model from the work's complexity and to leave it out to inherit", () => {
    assert.match(createTool().tool.description, /Pick it from how complex the child's work is/);
    assert.match(handOffTool().tool.description, /leave it out to inherit/);
  });
});
