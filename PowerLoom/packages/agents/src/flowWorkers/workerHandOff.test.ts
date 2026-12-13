import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { assignableTypes, flowRunConfigOf, permissionForm, runConfigOf, type FlowDefinition } from "@powerloom/core";
import type { DuplicateGuard } from "../DuplicateGuard";
import { ReadLog } from "../evidence/ReadLog";
import { createHandOffTool } from "../handoff/handOffTool";
import { createdTaskOutputs } from "../taskCreation/commitCreatedTasks";
import type { CreatedTask } from "../taskCreation/models/CreatedTask";
import { taskCreateToolOf } from "../testing/taskCreateToolOf";
import { agentOf, coordinatorContext, flowTaskOf, nodeOf, orchestrated, orchestratedDb } from "./fakeOrchestratedFlow";
import { openFlowWorkers } from "./openFlowWorkers";

const LIMITS = { depth: 0, maxDepth: 3, maxPerRun: 5, maxPerPbi: 15, createdOnPbi: 0, agentId: "planning", optionNames: [] };
const NO_DUPLICATES = { check: () => null, remember: () => undefined } as unknown as DuplicateGuard;
const FIRST_MESSAGE = "PBI 12: orders past their expiry stay open";
const TWO_EDGES_AWAY = [{ to: "plan" }, { from: "plan", to: "review" }];

function inputFor(assignee: string, title: string) {
  return {
    assignee, title, goal: `${title}: the grid shows expired orders (S0).`, done_when: "The writer is named.", out_of_scope: null, effort: "trace", reason: "The fix depends on it.",
    evidence: [{ source: "S0", ref: "PBI description", note: "as reported" }], blocking: true, depends_on: [] as string[], doc_path: null,
  };
}

// The run of one node's task in an orchestrated flow, with the task creation tools bound as the toolset binds them: the task types are the ones
// the node's run config gives (its agent's Config creates none).
async function runOf(nodeId: string, edges: Record<string, unknown>[], approval: "ask" | "auto" = "auto", withAudit = false) {
  const base = orchestrated(edges, approval);
  const definition = (withAudit ? { ...base, nodes: [...base.nodes, nodeOf("audit", "auditor")] } : base) as unknown as FlowDefinition;
  const flow = (await openFlowWorkers(coordinatorContext(orchestratedDb(definition)), flowTaskOf(nodeId), 7))!;
  const node = definition.nodes.find((candidate) => candidate.id === nodeId)!;
  const assignable = assignableTypes(runConfigOf({ runConfig: flowRunConfigOf(definition, node) }), agentOf("coordinator").canAssign);
  const tasks: CreatedTask[] = [];
  const readLog = new ReadLog(FIRST_MESSAGE);
  const create = taskCreateToolOf(assignable, tasks, NO_DUPLICATES, readLog, LIMITS, undefined, flow);
  const handOff = createHandOffTool(assignable, tasks, NO_DUPLICATES, readLog, LIMITS, undefined, flow);

  return { definition, flow, tasks, assignable, create: (input: object) => create.handler(input as never), handOff: (input: object) => handOff.handler(input as never) };
}

// The creating task's key is its node's, as a node's own task has it; a task that only inherited the node has none.
function contextOf(nodeId: string, parentTaskId = "XT-12-002", flowKey: string | null = `FX-1:${nodeId}`) {
  return { pbiId: 12, vault: "docs", parentTaskId, agent: "planner", runId: 7, depth: 0, docsVault: "docs", flow: { flowExecutionId: "FX-1", flowNodeId: nodeId }, flowKey };
}

type Items = { items: Record<string, any>[] };

describe("what the Coordinator may call in an orchestrated flow", () => {
  it("includes a node two edges away, by a live session and by a task, and no node the entry's edge paths don't reach", async () => {
    const run = await runOf("lead", TWO_EDGES_AWAY, "auto", true);

    assert.deepEqual(run.flow.sessionRules.map((rule) => rule.workerId), ["planner", "reviewer"]);
    assert.deepEqual(run.assignable, ["planner", "reviewer"]);
    assert.equal((await run.create(inputFor("reviewer", "Review the fix"))).isError, undefined);
    assert.equal((await run.create(inputFor("auditor", "Audit the fix"))).isError, true);
  });

  it("is the Coordinator's run for the entry's own task, in either mode, and no other node's or inheriting task's", async () => {
    assert.equal((await runOf("lead", TWO_EDGES_AWAY, "ask")).flow.isCoordinator, true);
    assert.equal((await runOf("lead", TWO_EDGES_AWAY, "auto")).flow.isCoordinator, true);
    assert.equal((await runOf("plan", TWO_EDGES_AWAY)).flow.isCoordinator, false);
  });

  it("is not the Coordinator for a task that only inherited the entry's node: no live session, no worker rule, no kinds of the entry's", async () => {
    const definition = orchestrated(TWO_EDGES_AWAY, "ask") as unknown as FlowDefinition;
    const inherited = { ...(flowTaskOf("lead") as object), data: { flowNodeId: "lead" } } as never;
    const flow = (await openFlowWorkers(coordinatorContext(orchestratedDb(definition)), inherited, 7))!;

    assert.equal(flow.isCoordinator, false);
    assert.deepEqual(flow.sessionRules, []);
    assert.equal(flow.creatableKinds(), null);
    assert.equal(flow.callsWorker([{ assignee: "planner" } as CreatedTask]), false);
  });

  it("gives the Coordinator the kinds of every node its definition reaches, whatever its task's stored run config says", async () => {
    const run = await runOf("lead", TWO_EDGES_AWAY);

    assert.deepEqual(run.flow.creatableKinds(), ["planner", "reviewer"]);
  });

  it("gives a worker its own hand-offs only, and no live session", async () => {
    const run = await runOf("plan", TWO_EDGES_AWAY);

    assert.deepEqual(run.assignable, ["reviewer"]);
    assert.deepEqual(run.flow.sessionRules, []);
    assert.equal((await run.create(inputFor("planner", "Plan again"))).isError, true);
  });
});

describe("a worker's hand-off to another node of an orchestrated flow", () => {
  it("is held as a question for the Coordinator, in place of the next worker's task, with the task it would have written", async () => {
    const run = await runOf("plan", TWO_EDGES_AWAY);

    const handOff = { ...inputFor("reviewer", "Review the fix"), to: "reviewer", item: "task", intent: "continue", gate: "none", package: { body: "The plan is in RUN-7", results: [], items: [], notes: [] }, options: [], recommended: null, steps: [], form: null, blocked_by: [] };

    assert.equal((await run.handOff(handOff)).isError, undefined);

    const [output] = await createdTaskOutputs(orchestratedDb(run.definition), contextOf("plan"), run.tasks);
    const [hold, ...others] = (output.payload as Items).items;
    const mark = hold.data.workerHandOff;

    assert.equal(others.length, 0);
    assert.deepEqual([hold.kind, hold.assignee, hold.status, hold.prefix, hold.parentId, hold.flowExecutionId], ["question", "human", "open", "Q", "XT-12-002", "FX-1"]);
    assert.deepEqual(hold.data.form, permissionForm());
    assert.deepEqual(hold.data.options, ["Approve", "Reject"]);
    assert.equal(hold.data.recommended, undefined);
    assert.equal(hold.autoAnswer, null);
    assert.equal(hold.handoff, null);
    assert.deepEqual([mark.executionId, mark.fromTaskId, mark.fromNodeId, mark.toNodeId, mark.toAgent, mark.toKind, mark.runId], ["FX-1", "XT-12-002", "plan", "review", "reviewer", "reviewer", 7]);
    assert.equal(mark.item.alias, null);
    assert.equal(mark.item.assignee, "agent:*");
    assert.deepEqual([mark.item.flow.nodeKey, mark.item.flow.nodeAssignee], ["FX-1:review", "agent:reviewer"]);
    assert.deepEqual([mark.item.handoff.fromTaskId, mark.item.handoff.intent, mark.item.handoff.body], ["XT-12-002", "continue", "The plan is in RUN-7"]);
    assert.match(String(hold.data.handoffContext), /The plan is in RUN-7/);
  });

  // FX-304 / Q-39391-007: the node's title template "{kind} for {flow}" was shown as it was saved.
  it("fills the placeholders of the next node's title in the question's title and body, and leaves no template text", async () => {
    const base = orchestrated(TWO_EDGES_AWAY, "auto");
    const templated = { ...base, nodes: base.nodes.map((node) => (node.id === "review" ? { ...node, title: "{kind} for {flow}" } : node)) } as unknown as FlowDefinition;
    const task = { assignee: "reviewer", kind: "task", title: "Plan the new NJ Medicaid delta", goal: "Plan the delta.", doneWhen: "Done", outOfScope: null, effort: "trace", reason: "Needed.", evidence: [], blocking: true, dependsOn: [], options: [], steps: [], form: null, docPath: null, handoff: { intent: "continue", gate: "none", package: { body: "The refinement", refs: { results: [], items: [], notes: [] } } } } as unknown as CreatedTask;

    const [output] = await createdTaskOutputs(orchestratedDb(templated), contextOf("plan"), [task]);
    const [hold] = (output.payload as Items).items;

    assert.equal(hold.title, "Start reviewer for Delivery: Plan the new NJ Medicaid delta");
    assert.match(hold.body, /hands on to reviewer \(reviewer for Delivery\): Plan the delta\./);
    assert.doesNotMatch(`${hold.title} ${hold.body}`, /\{/);
  });

  it("asks the person nothing else in an Ask flow: the question is the approval, and the worker is not waiting for it", async () => {
    const run = await runOf("plan", TWO_EDGES_AWAY, "ask");

    assert.equal((await run.create(inputFor("reviewer", "Review the fix"))).isError, undefined);
    assert.deepEqual(run.flow.approvalWaits(), []);
    assert.equal(run.flow.callsWorker(run.tasks), false);
    assert.deepEqual(run.flow.workerTasksOf(run.tasks, ["XT-12-005"]), []);
    assert.equal(await run.flow.taskRefusalOf(run.tasks[0]), null);
  });

  it("holds the hand-off of a task that only inherited the entry's node too, and the entry's own call is the one with the entry's key", async () => {
    const run = await runOf("lead", TWO_EDGES_AWAY);

    await run.create(inputFor("reviewer", "Review the fix"));

    const itemsOf = async (context: ReturnType<typeof contextOf>) => ((await createdTaskOutputs(orchestratedDb(run.definition), context, run.tasks))[0].payload as Items).items;
    const [held] = await itemsOf(contextOf("lead", "XT-12-009", null));
    const [own] = await itemsOf(contextOf("lead", "XT-12-001"));

    assert.equal(held.kind, "question");
    assert.equal(held.data.workerHandOff.toNodeId, "review");
    assert.equal(own.kind, "reviewer");
    assert.equal(own.data.workerHandOff, undefined);
  });

  it("refuses a worker's hand-off that names what its own run creates, which doesn't exist when the hand-off is approved", async () => {
    const run = await runOf("plan", TWO_EDGES_AWAY);
    const named = { ...inputFor("reviewer", "Review the fix"), depends_on: ["new:1"] };

    await run.create(inputFor("reviewer", "Review first"));

    const refused = await run.create(named);

    assert.equal(refused.isError, true);
    assert.match(refused.text, /can't depend on or name what this run creates \(new:<n>\)/);
    assert.equal(run.tasks.length, 1);
  });

  it("starts the next node at once in a fixed flow, whose hand-offs are unchanged", async () => {
    const fixed = { ...orchestrated(TWO_EDGES_AWAY, "ask"), kind: "fixed" } as unknown as FlowDefinition;
    const task = { assignee: "reviewer", kind: "task", title: "Review the fix", goal: "Review it.", doneWhen: "Done", outOfScope: null, effort: "trace", reason: "Needed.", evidence: [], blocking: true, dependsOn: [], options: [], steps: [], form: null, docPath: null, handoff: { intent: "continue", gate: "none", package: { body: "The plan", refs: { results: [], items: [], notes: [] } } } } as unknown as CreatedTask;

    const [output] = await createdTaskOutputs(orchestratedDb(fixed), contextOf("plan"), [task]);
    const [item] = (output.payload as Items).items;

    assert.equal(item.kind, "reviewer");
    assert.equal(item.assignee, "agent:*");
    assert.equal(item.data.workerHandOff, undefined);
    assert.deepEqual([item.flow.nodeKey, item.flow.nodeAssignee], ["FX-1:review", "agent:reviewer"]);
  });

  it("is the entry's own call when the Coordinator makes the same task, which is no hold", async () => {
    const run = await runOf("lead", TWO_EDGES_AWAY);

    await run.create(inputFor("reviewer", "Review the fix"));

    const [output] = await createdTaskOutputs(orchestratedDb(run.definition), contextOf("lead", "XT-12-001"), run.tasks);
    const [item] = (output.payload as Items).items;

    assert.equal(item.kind, "reviewer");
    assert.equal(item.assignee, "agent:*");
    assert.equal(item.data.workerHandOff, undefined);
    assert.equal(item.flow.nodeAssignee, "agent:reviewer");
  });
});
