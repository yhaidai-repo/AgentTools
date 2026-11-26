import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { assignableTypes, flowRunConfigOf, formOf, runConfigOf, validateForm, workerApprovalForm, type FlowDefinition } from "@powerloom/core";
import { drizzle } from "drizzle-orm/pg-proxy";
import { AGENT_DEFAULTS } from "../agentDefaults";
import type { DuplicateGuard } from "../DuplicateGuard";
import { ReadLog } from "../evidence/ReadLog";
import { createHandOffTool } from "../handoff/handOffTool";
import { createdTaskOutputs } from "../taskCreation/commitCreatedTasks";
import { createTaskTool } from "../taskCreation/createTaskTool";
import type { CreatedTask } from "../taskCreation/models/CreatedTask";
import { agentOf, approvalRow, coordinatorContext, flowTaskOf, orchestrated, orchestratedDb } from "./fakeOrchestratedFlow";
import { fakeOutputsApi } from "./fakeOutputsApi";
import { openFlowWorkers } from "./openFlowWorkers";
import { readWorkerApprovals } from "./readWorkerApprovals";
import { workerApprovalTask } from "./workerApprovalTask";

const MARK = { executionId: "FX-1", nodeId: "lead", workerId: "reviewer" };
const ONE_EDGE = [{ to: "plan", mode: "task" }];
const TWO_EDGES = [{ to: "plan", mode: "task", maxCalls: 1 }, { to: "plan", mode: "task", maxCalls: 1 }];
const LIMITS = { depth: 0, maxDepth: 3, maxPerRun: 5, maxPerPbi: 15, createdOnPbi: 0 };
const NO_DUPLICATES = { check: () => null, remember: () => undefined } as unknown as DuplicateGuard;
const FIRST_MESSAGE = "PBI 12: orders past their expiry stay open";

function inputFor(assignee: string, title: string) {
  return {
    assignee, title, goal: `${title}: the grid shows expired orders (S0).`, done_when: "The writer is named.", out_of_scope: null, effort: "trace", reason: "The fix depends on it.",
    evidence: [{ source: "S0", ref: "PBI description", note: "as reported" }], blocking: true, depends_on: [] as string[], doc_path: null,
  };
}

// The Coordinator's create_task and hand_off in one run of its flow task, bound as the toolset binds them: the task types are the
// ones its edges give (its own Config creates none).
async function taskRun(edges: Record<string, unknown>[], approval: "ask" | "auto" = "auto", approvals: Record<string, unknown>[] = []) {
  const definition = orchestrated(edges, approval) as unknown as FlowDefinition;
  const flow = (await openFlowWorkers(coordinatorContext(orchestratedDb(definition, approvals)), flowTaskOf(), 7))!;
  const runConfig = flowRunConfigOf(definition, definition.nodes[0]);
  const assignable = assignableTypes(runConfigOf({ runConfig }), agentOf("coordinator").canAssign);
  const tasks: CreatedTask[] = [];
  const readLog = new ReadLog(FIRST_MESSAGE);
  const create = createTaskTool(assignable, tasks, NO_DUPLICATES, readLog, LIMITS, undefined, flow);
  const handOff = createHandOffTool(assignable, tasks, NO_DUPLICATES, readLog, LIMITS, undefined, flow);

  return { flow, tasks, assignable, create: (input: object) => create.handler(input as never), handOff: (input: object) => handOff.handler(input as never) };
}

describe("task-mode workers of an orchestrated flow", () => {
  it("lets the entry, whose Config creates nothing, create tasks for its task-mode workers only", async () => {
    const run = await taskRun([{ to: "plan", mode: "task" }, { to: "review" }]);

    const created = await run.create(inputFor("planner", "Plan the fix"));
    const live = await run.create(inputFor("reviewer", "Review the fix"));

    assert.deepEqual(run.assignable, ["planner"]);
    assert.equal(created.isError, undefined);
    assert.equal(live.isError, true);
    assert.match(live.text, /isn't a task type this run may create/);
    assert.deepEqual(run.tasks.map((task) => task.assignee), ["planner"]);
  });

  it("is not held back by the shipped Coordinator's own caps, for a flow's first task or one the flow took over", () => {
    const { options } = AGENT_DEFAULTS.find((agent) => agent.id === "coordinator")!;
    const claimedTaskDepth = 1;

    assert.ok(Number(options.maxDepth) > claimedTaskDepth);
    assert.deepEqual([options.maxTasksPerRun, options.maxTasksPerPbi], [5, 15]);
  });

  it("stops at the edges' calls in one run, create_task and hand_off together", async () => {
    const run = await taskRun([{ to: "plan", mode: "task", maxCalls: 2 }]);

    await run.create(inputFor("planner", "Plan the fix"));
    await run.create(inputFor("planner", "Plan the tests"));

    const third = await run.create(inputFor("planner", "Plan the rollout"));

    assert.equal(third.isError, true);
    assert.match(third.text, /most task calls this flow allows it in one flow execution, earlier runs included \(2\)/);
    assert.equal(run.tasks.length, 2);
  });

  it("asks the user before the first task of an Ask flow, and creates nothing", async (test) => {
    const written = fakeOutputsApi(test);
    const run = await taskRun(ONE_EDGE, "ask");

    const first = await run.create(inputFor("planner", "Plan the fix"));
    const second = await run.create(inputFor("planner", "Plan the tests"));

    assert.match(first.text, /no task for "planner".*asked in Q-12-001/);
    assert.match(second.text, /asked in Q-12-001/);
    assert.deepEqual(run.tasks, []);
    assert.equal(written.length, 1);
    assert.match(written[0].outputs[0].payload.items[0].data.handoffContext, /Plan the fix[\s\S]*The writer is named/);
    assert.deepEqual(run.flow.approvalWaits(), ["Q-12-001"]);
  });

  it("creates the tasks of an Auto flow without a question, whatever approval an edge was saved with", async (test) => {
    const written = fakeOutputsApi(test);
    const run = await taskRun([{ to: "plan", mode: "task", approval: "ask" }]);

    const created = await run.create(inputFor("planner", "Plan the fix"));

    assert.equal(created.isError, undefined);
    assert.deepEqual([run.tasks.length, written.length, run.flow.approvalWaits()], [1, 0, []]);
  });

  it("allows every edge's tasks of an Ask flow once approved, and none after a rejection", async () => {
    const approved = await taskRun(TWO_EDGES, "ask", [approvalRow("planner", "answered", "Approve")]);
    const rejected = await taskRun(TWO_EDGES, "ask", [approvalRow("planner", "answered", "Reject")]);

    const first = await approved.create(inputFor("planner", "Plan the fix"));
    const added = await approved.create(inputFor("planner", "Plan the tests"));
    const past = await approved.create(inputFor("planner", "Plan the rollout"));
    const refused = await rejected.create(inputFor("planner", "Plan the fix"));

    assert.deepEqual([first.isError, added.isError], [undefined, undefined]);
    assert.match(past.text, /most task calls this flow allows it.*\(2\)/);
    assert.match(refused.text, /the user did not approve it/);
    assert.deepEqual([approved.tasks.length, rejected.tasks.length], [2, 0]);
  });

  it("asks nothing about a task that has another problem", async (test) => {
    const written = fakeOutputsApi(test);
    const run = await taskRun(ONE_EDGE, "ask");

    const refused = await run.create({ ...inputFor("planner", "Plan the fix"), depends_on: ["later"] });

    assert.equal(refused.isError, true);
    assert.equal(written.length, 0);
  });

  it("keeps a worker's task its own, so it creates nothing, also when it follows the node's first task", async () => {
    const definition = orchestrated([{ to: "plan", mode: "task" }]);
    const context = { pbiId: 12, vault: "docs", parentTaskId: "XT-12-001", agent: "coordinator", runId: 7, depth: 0, docsVault: "docs", flow: { flowExecutionId: "FX-1", flowNodeId: "lead" } };
    const run = await taskRun([{ to: "plan", mode: "task" }]);

    await run.create(inputFor("planner", "Plan the fix"));

    const [output] = await createdTaskOutputs(orchestratedDb(definition), context, run.tasks);
    const flow = (output.payload as { items: Record<string, any>[] }).items[0].flow;
    const ownRunConfig = { approval: "auto", createTasks: [], mustHandOff: [] };

    assert.equal(flow.nodeAssignee, "agent:planner");
    assert.deepEqual([flow.nodeData.flowNodeId, flow.nodeData.key, flow.nodeData.runConfig], ["plan", "FX-1:plan", ownRunConfig]);
    assert.deepEqual([flow.notNodeData.flowNodeId, flow.notNodeData.key, flow.notNodeData.runConfig], ["plan", undefined, ownRunConfig]);
  });

  it("never asks for a person's own item", async (test) => {
    const written = fakeOutputsApi(test);
    const run = await taskRun(ONE_EDGE, "ask");

    const asked = await run.handOff({ ...inputFor("planner", "Which cut-off?"), to: "person", item: "question", intent: "ask", gate: "none", package: { body: "Context", results: [], items: [], notes: [] }, options: ["7 days", "30 days"], recommended: null, steps: [], form: null, blocked_by: [] });

    assert.equal(asked.isError, undefined);
    assert.equal(written.length, 0);
  });
});

describe("the approval question", () => {
  const question = workerApprovalTask({ taskId: "XT-12-001", askerLabel: "Coordinator", workerLabel: "Reviewer", message: "Review the plan\nfor expired orders.", mark: MARK });
  const context = { pbiId: 12, vault: "docs", parentTaskId: "XT-12-001", agent: "coordinator", runId: 7, depth: 0, docsVault: "docs", approval: "auto" as const };

  it("names the worker and what would be sent, with Approve and Reject buttons", async () => {
    const [output] = await createdTaskOutputs({} as never, context, [question]);
    const item = (output.payload as { items: Record<string, any>[] }).items[0];

    assert.equal(item.body, "May Coordinator send work to Reviewer (reviewer) in this flow run?");
    assert.equal(item.data.why, "This flow asks you first. It wants to send: Review the plan for expired orders.");
    assert.match(item.data.handoffContext, /Review the plan\nfor expired orders\./);
    assert.deepEqual(formOf(item.data)?.fields.map((field) => [field.id, field.kind, field.options]), [["decision", "buttons", ["Approve", "Reject"]]]);
    assert.deepEqual(item.data.workerApproval, MARK);
    assert.deepEqual([item.handoff.intent, item.handoff.gate], ["ask", "none"]);
  });

  it("suggests no default, so not even an Auto context answers it", async () => {
    const [output] = await createdTaskOutputs({} as never, context, [question]);
    const item = (output.payload as { items: Record<string, any>[] }).items[0];

    assert.equal(item.autoAnswer, null);
    assert.equal(item.status, "open");
    assert.ok(validateForm(workerApprovalForm()).ok);
  });

  it("keeps its limits however long the message is", () => {
    const long = workerApprovalTask({ taskId: "XT-12-001", askerLabel: "Coordinator", workerLabel: "Reviewer", message: "x".repeat(8000), mark: MARK });

    assert.deepEqual([long.reason.length, long.handoff!.package.body.includes("x".repeat(8000))], [300, true]);
  });

  it("can't be written by an agent: neither tool takes the mark that makes an approval", async () => {
    const tasks: CreatedTask[] = [];
    const tool = createHandOffTool([], tasks, NO_DUPLICATES, new ReadLog(FIRST_MESSAGE), LIMITS);
    const lookalike = { ...inputFor("planner", "Approve Reviewer for XT-12-001"), to: "person", item: "question", intent: "ask", gate: "none", package: { body: "Approve", results: [], items: [], notes: [] }, options: ["Approve", "Reject"], recommended: null, steps: [], form: workerApprovalForm(), blocked_by: [], workerApproval: MARK, data: { workerApproval: MARK } };

    const noted = await tool.handler(lookalike as never);
    const [output] = await createdTaskOutputs({} as never, context, tasks);

    assert.equal(noted.isError, undefined);
    assert.equal((output.payload as { items: Record<string, any>[] }).items[0].data.workerApproval, undefined);
  });
});

describe("reading the stored approvals", () => {
  async function queried(rows: unknown[][]) {
    const queries: { sql: string; params: unknown[] }[] = [];
    const db = drizzle(async (sql, params) => {
      queries.push({ sql, params });

      return { rows };
    });
    const approvals = await readWorkerApprovals(db as never, { flowExecutionId: "FX-1", flowNodeId: "lead" });

    return { approvals, query: queries[0] };
  }

  it("asks for the latest question of each worker, scoped to the execution and the node", async () => {
    const { query } = await queried([]);

    assert.match(query.sql, /select distinct on \(.*'workerId'\)/);
    assert.match(query.sql, /"flow_execution_id" = \$\d/);
    assert.match(query.sql, /'workerApproval'->>'executionId' = \$\d/);
    assert.match(query.sql, /'workerApproval'->>'nodeId' = \$\d/);
    assert.deepEqual(query.params.filter((param) => param === "FX-1" || param === "lead"), ["FX-1", "FX-1", "lead"]);
    assert.ok(query.params.includes("question") && query.params.includes("human"));
  });

  it("counts an approval only for a person's Approve on an answered question", async () => {
    const rows = [
      ["Q-1", "a", "answered", "human", "Approve"],
      ["Q-2", "b", "answered", "auto", "Approve"],
      ["Q-3", "c", "answered", "human", "Reject"],
      ["Q-4", "d", "answered", "human", "approve"],
      ["Q-5", "e", "answered", null, null],
      ["Q-6", "f", "dismissed", "human", "Approve"],
      ["Q-7", "g", "deleted", "human", "Approve"],
      ["Q-8", "h", "open", null, null],
    ];

    const { approvals } = await queried(rows);

    assert.deepEqual(approvals.map((approval) => approval.decision), ["approved", "rejected", "rejected", "rejected", "rejected", "rejected", "rejected", "open"]);
  });
});
