import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { ActionContext } from "../models/ActionContext";
import type { FlowDefinition } from "../models/FlowDefinition";
import { cancelFlowExecutionAction } from "./cancelFlowExecutionAction";
import { deleteFlowAction } from "./deleteFlowAction";
import { getFlowAction } from "./getFlowAction";
import { listRunsAction } from "./listRunsAction";
import { listTasksAction } from "./listTasksAction";
import { moveFlowAction } from "./moveFlowAction";
import { runAction } from "./runAction";
import { runFlowAction } from "./runFlowAction";
import { rerunFlowExecutionAction } from "./rerunFlowExecutionAction";
import { saveFlowAction } from "./saveFlowAction";
import { startOverFlowExecutionAction } from "./startOverFlowExecutionAction";

const definition = {
  nodes: [
    { id: "plan", type: "agent" as const, agent: "planner", kind: "planning", title: "Plan {flow}", position: { x: 300, y: 0 } },
  ],
  edges: [],
};

// Stage 3b: an orchestrated canvas saved by an earlier version: its entry last, two edges with their own call settings, a third with
// the same settings as one of them (kept apart) and one without any.
const orchestrated: FlowDefinition = {
  kind: "orchestrated",
  nodes: [
    { id: "build", type: "agent", agent: "builder", kind: "implementation", title: "Build {flow}", position: { x: 0, y: 0 } },
    { id: "review", type: "agent", agent: "reviewer", kind: "review", title: "Review {flow}", position: { x: 300, y: 0 } },
    { id: "coordinate", type: "agent", agent: "coordinator", kind: "coordination", title: "Coordinate {flow}", entry: true, position: { x: 600, y: 0 } },
  ],
  edges: [
    { id: "e1", from: "coordinate", to: "build", kind: "optional", maxCalls: 1, mode: "live" },
    { id: "e2", from: "coordinate", to: "review", kind: "optional", maxCalls: 7, mode: "task" },
    { id: "e3", from: "coordinate", to: "build", kind: "optional", maxCalls: 7, mode: "task" },
    { id: "e4", from: "coordinate", to: "review", kind: "required" },
  ],
};

// PowerLoom as these actions see it: a save stores the definition as JSON (FlowJson writes no null) as the flow's next version, and
// flow_get reads the stored row back (readFlow).
function storingPowerLoom() {
  const rows = new Map<string, Record<string, unknown> & { version: number }>();
  const sent: unknown[] = [];
  const saveFlow = async (input: { id: string | null; vault: string; name: string; definition: unknown }) => {
    const id = input.id ?? "FL-010";
    const row = { id, vault: input.vault, name: input.name, version: (rows.get(id)?.version ?? 0) + 1, definition: JSON.parse(JSON.stringify(input.definition)), trigger: null, approval: "ask", createdAt: new Date(0), updatedAt: new Date(0) };

    sent.push(input.definition);
    rows.set(id, row);

    return { ok: true, value: row };
  };
  const db = { select: () => ({ from: () => ({ where: async () => [...rows.values()] }) }) };

  return { context: { powerloom: { saveFlow }, db } as unknown as ActionContext, rows, sent };
}

// Flows are PowerLoom's own tables (user decision 2026-10-26): the actions hand every write to the API and pass its
// refusal on; the structural checks run before the call, so a broken canvas never reaches PowerLoom.
describe("the flow actions", () => {
  it("save a flow through PowerLoom after the schema's own checks", async () => {
    const sent: unknown[] = [];
    const flow = { id: "FL-001", vault: "work", name: "Plan", version: 1, definition, trigger: null, approval: "ask", createdAt: new Date(0), updatedAt: new Date(0) };
    const context = { powerloom: { saveFlow: async (input: unknown) => (sent.push(input), { ok: true, value: flow }) } } as unknown as ActionContext;
    const input = saveFlowAction.input.parse({ id: null, vault: "work", name: "Plan", definition });

    const saved = await saveFlowAction.run(context, input);
    const broken = saveFlowAction.input.safeParse({ vault: "work", name: "Plan", definition: { ...definition, edges: [{ id: "e1", from: "plan", to: "gone", kind: "required" }] } });

    assert.deepEqual(saved, { ok: true, value: flow });
    assert.deepEqual(sent, [{ id: null, vault: "work", name: "Plan", definition, trigger: null, approval: null, triggerFilter: null, schedule: null }]);
    assert.equal(broken.success, false);
    assert.match(broken.success ? "" : broken.error.issues.map((issue) => issue.message).join("\n"), /no such node/);
  });

  it("save the sync event that starts a flow and refuse a word that is not one", async () => {
    const sent: unknown[] = [];
    const flow = { id: "FL-002", vault: "work", name: "Plan", version: 1, definition, trigger: "ado.newBug", approval: "ask", createdAt: new Date(0), updatedAt: new Date(0) };
    const context = { powerloom: { saveFlow: async (input: unknown) => (sent.push(input), { ok: true, value: flow }) } } as unknown as ActionContext;
    const input = saveFlowAction.input.parse({ vault: "work", name: "Plan", definition, trigger: "ado.newBug" });

    await saveFlowAction.run(context, input);

    assert.deepEqual(sent, [{ id: null, vault: "work", name: "Plan", definition, trigger: "ado.newBug", approval: null, triggerFilter: null, schedule: null }]);
    assert.equal(saveFlowAction.input.parse({ vault: "work", name: "Plan", definition, approval: "auto" }).approval, "auto");
    assert.equal(saveFlowAction.input.safeParse({ vault: "work", name: "Plan", definition, approval: "never" }).success, false);
    assert.equal(saveFlowAction.input.safeParse({ vault: "work", name: "Plan", definition, trigger: "ado.newPbi" }).success, true);
    assert.equal(saveFlowAction.input.parse({ vault: "work", name: "Plan", definition, trigger: "none" }).trigger, "none");
    assert.equal(saveFlowAction.input.parse({ vault: "work", name: "Plan", definition }).approval, null);
    assert.equal(saveFlowAction.input.safeParse({ vault: "work", name: "Plan", definition, trigger: "bug.new" }).success, false);
    assert.equal(saveFlowAction.input.parse({ vault: "work", name: "Plan", definition }).trigger, null);
  });

  it("save the New mail trigger with its sender and subject filter, which only that trigger takes along", async () => {
    const sent: unknown[] = [];
    const flow = { id: "FL-003", vault: "work", name: "Plan", version: 1, definition, trigger: "mail.new", triggerFilter: { sender: "vendor.test", subject: "invoice" }, approval: "ask", createdAt: new Date(0), updatedAt: new Date(0) };
    const context = { powerloom: { saveFlow: async (input: unknown) => (sent.push(input), { ok: true, value: flow }) } } as unknown as ActionContext;
    const input = saveFlowAction.input.parse({ vault: "work", name: "Plan", definition, trigger: "mail.new", triggerFilter: { sender: " vendor.test ", subject: "invoice" } });

    await saveFlowAction.run(context, input);

    assert.deepEqual(sent, [{ id: null, vault: "work", name: "Plan", definition, trigger: "mail.new", approval: null, triggerFilter: { sender: "vendor.test", subject: "invoice" }, schedule: null }]);
    assert.equal(saveFlowAction.input.parse({ vault: "work", name: "Plan", definition }).triggerFilter, null);
  });

  it("save the Schedule trigger with its cron alone (a zone sent is ignored), and read it back from flow_get's shape", async () => {
    const sent: unknown[] = [];
    const flow = { id: "FL-004", vault: "work", name: "Plan", version: 1, definition, trigger: "schedule", schedule: { cron: "0 9 * * 1-5" }, approval: "ask", createdAt: new Date(0), updatedAt: new Date(0) };
    const context = { powerloom: { saveFlow: async (input: unknown) => (sent.push(input), { ok: true, value: flow }) } } as unknown as ActionContext;
    const input = saveFlowAction.input.parse({ vault: "work", name: "Plan", definition, trigger: "schedule", schedule: { cron: " 0 9 * * 1-5 ", timeZone: " Europe/Kyiv " } });

    const saved = await saveFlowAction.run(context, input);

    assert.deepEqual(sent, [{ id: null, vault: "work", name: "Plan", definition, trigger: "schedule", approval: null, triggerFilter: null, schedule: { cron: "0 9 * * 1-5" } }]);
    assert.deepEqual(saved, { ok: true, value: flow });
    assert.equal(saveFlowAction.input.parse({ vault: "work", name: "Plan", definition }).schedule, null);
    assert.equal(saveFlowAction.input.safeParse({ vault: "work", name: "Plan", definition, trigger: "schedule", schedule: { cron: "" } }).success, false);
    assert.equal(saveFlowAction.input.safeParse({ vault: "work", name: "Plan", definition, trigger: "schedule", schedule: { cron: "0 9 * * *" } }).success, true);
  });

  it("delete, run and cancel through PowerLoom and pass its refusal on", async () => {
    const calls: unknown[] = [];
    const powerloom = {
      deleteFlow: async (id: string, vault: string) => (calls.push(["delete", id, vault]), { ok: true, value: "Plan" }),
      runFlow: async (id: string, vault: string, target: unknown) => (calls.push(["run", id, vault, target]), { ok: false, error: "Task GT-007 isn't open." }),
      cancelFlowExecution: async (id: string, vault: string) => (calls.push(["cancel", id, vault]), { ok: true, value: { id, status: "cancelled" } }),
    };
    const context = { powerloom } as unknown as ActionContext;

    const deleted = await deleteFlowAction.run(context, { id: "FL-001", vault: "work" });
    const refused = await runFlowAction.run(context, runFlowAction.input.parse({ id: "FL-001", vault: "work", target: { kind: "task", itemId: "GT-007" } }));
    const cancelled = await cancelFlowExecutionAction.run(context, { id: "FX-001", vault: "work" });

    assert.deepEqual(deleted, { ok: true, value: { id: "FL-001", name: "Plan" } });
    assert.deepEqual(refused, { ok: false, error: "Task GT-007 isn't open." });
    assert.deepEqual(cancelled, { ok: true, value: { id: "FX-001", status: "cancelled" } });
    assert.deepEqual(calls, [["delete", "FL-001", "work"], ["run", "FL-001", "work", { kind: "task", itemId: "GT-007" }], ["cancel", "FX-001", "work"]]);
    assert.equal(runFlowAction.input.safeParse({ id: "FL-001", vault: "work", target: { kind: "task" } }).success, false);
    assert.equal(runFlowAction.input.safeParse({ id: "FL-001", vault: "work", target: { kind: "pbi", pbiId: 7 } }).success, false);
    assert.equal(runFlowAction.input.safeParse({ id: "FL-001", vault: "work", target: { kind: "new-task", title: "Fix it" } }).success, false);
    assert.deepEqual(runFlowAction.input.parse({ id: "FL-001", vault: "work", target: { kind: "new-task", title: " Fix it ", description: "What to do", acceptanceCriteria: "Ignored" } }).target, { kind: "new-task", title: "Fix it", description: "What to do", repos: [], approval: "ask" });
    assert.deepEqual(runFlowAction.input.parse({ id: "FL-001", vault: "work", target: { kind: "new-task", title: "Fix it", description: "What to do", pbiId: 7, repos: ["Sample Repo"], approval: "auto" } }).target, { kind: "new-task", title: "Fix it", description: "What to do", pbiId: 7, repos: ["Sample Repo"], approval: "auto" });
    assert.equal(runFlowAction.input.safeParse({ id: "FL-001", vault: "work", target: { kind: "new-task", title: "Fix it", description: "What to do", approval: "maybe" } }).success, false);
  });

  it("re-run an execution through PowerLoom, with the steps and the start-over choice, and pass its refusal on", async () => {
    const calls: unknown[] = [];
    const powerloom = {
      rerunFlowExecution: async (id: string, vault: string, nodeIds: string[], startOver: boolean) => (calls.push(["rerun", id, vault, nodeIds, startOver]), nodeIds.length === 0 ? { ok: false, error: "Execution FX-002 is done: name the steps to continue (nodeIds)." } : { ok: true, value: { id, status: "running" } }),
    };
    const context = { powerloom } as unknown as ActionContext;

    const failed = await rerunFlowExecutionAction.run(context, rerunFlowExecutionAction.input.parse({ id: "FX-001", vault: "work" }));
    const chosen = await rerunFlowExecutionAction.run(context, rerunFlowExecutionAction.input.parse({ id: " FX-002 ", vault: "work", nodeIds: ["plan", " build "], startOver: true }));

    assert.deepEqual(failed, { ok: false, error: "Execution FX-002 is done: name the steps to continue (nodeIds)." });
    assert.deepEqual(chosen, { ok: true, value: { id: "FX-002", status: "running" } });
    assert.deepEqual(calls, [["rerun", "FX-001", "work", [], false], ["rerun", "FX-002", "work", ["plan", "build"], true]]);
    assert.equal(rerunFlowExecutionAction.input.safeParse({ id: "FX-001", vault: "work", nodeIds: [""] }).success, false);
    assert.equal(rerunFlowExecutionAction.input.safeParse({ id: "", vault: "work" }).success, false);
    assert.equal(rerunFlowExecutionAction.input.safeParse({ id: "FX-001" }).success, false);
  });

  it("start an execution over through PowerLoom, and cancel a running one only when told to", async () => {
    const calls: unknown[] = [];
    const powerloom = { startOverFlowExecution: async (id: string, vault: string, cancelRunning: boolean) => (calls.push(["startOver", id, vault, cancelRunning]), { ok: true, value: { id: "FX-009", status: "running" } }) };
    const context = { powerloom } as unknown as ActionContext;

    const plain = await startOverFlowExecutionAction.run(context, startOverFlowExecutionAction.input.parse({ id: "FX-001", vault: "work" }));
    const cancelling = await startOverFlowExecutionAction.run(context, startOverFlowExecutionAction.input.parse({ id: "FX-002", vault: "work", cancelRunning: true }));

    assert.deepEqual(plain, { ok: true, value: { id: "FX-009", status: "running" } });
    assert.deepEqual(cancelling, { ok: true, value: { id: "FX-009", status: "running" } });
    assert.deepEqual(calls, [["startOver", "FX-001", "work", false], ["startOver", "FX-002", "work", true]]);
    assert.equal(startOverFlowExecutionAction.input.safeParse({ id: "FX-001", vault: "work", cancelRunning: "yes" }).success, false);
  });

  it("return the mail trigger's filter from flow_get, so a chat can verify it", async () => {
    const { context, rows } = storingPowerLoom();

    await runAction(saveFlowAction, context, { vault: "work", name: "Mail", definition: orchestrated });
    rows.set("FL-010", { ...rows.get("FL-010")!, trigger: "mail.new", triggerFilter: { mailbox: "mb-1", sender: "vendor.test", subject: "invoice" } });

    const read = await runAction(getFlowAction, context, { id: "FL-010", vault: "work" });

    assert.deepEqual(read.ok ? read.value.triggerFilter : null, { mailbox: "mb-1", sender: "vendor.test", subject: "invoice" });
  });

  it("save and read an orchestrated flow with call settings twice: each edge keeps them, none is merged or filled in, and each save is the next version", async () => {
    const { context, sent } = storingPowerLoom();
    const first = await runAction(saveFlowAction, context, { vault: "work", name: "Coordinate", definition: orchestrated });
    const read = await runAction(getFlowAction, context, { id: "FL-010", vault: "work" });
    const second = await runAction(saveFlowAction, context, { id: "FL-010", vault: "work", name: "Coordinate", definition: read.ok ? read.value.definition : null });
    const reread = await runAction(getFlowAction, context, { id: "FL-010", vault: "work" });

    assert.deepEqual(sent, [orchestrated, orchestrated]);
    assert.deepEqual([first.ok && first.value.version, second.ok && second.value.version], [1, 2]);
    assert.deepEqual(read.ok ? read.value.definition : null, orchestrated);
    assert.deepEqual(reread.ok ? reread.value.definition : null, orchestrated);
  });

  it("refuse an orchestrated definition PowerLoom would refuse, in its words, before calling it, so the saved flow keeps its definition and version", async () => {
    const { context, rows, sent } = storingPowerLoom();

    await runAction(saveFlowAction, context, { vault: "work", name: "Coordinate", definition: orchestrated });

    const stored = structuredClone(rows.get("FL-010"));
    const twoEntries = { ...orchestrated, nodes: orchestrated.nodes.map((node) => ({ ...node, entry: true })) };
    const intoEntry = { ...orchestrated, edges: [...orchestrated.edges, { id: "e5", from: "build", to: "coordinate", kind: "optional" }] };
    const refusals = await Promise.all([twoEntries, intoEntry].map((definition) => runAction(saveFlowAction, context, { id: "FL-010", vault: "work", name: "Coordinate", definition })));

    assert.deepEqual(refusals.map((refusal) => refusal.ok), [false, false]);
    assert.match(refusals[0].ok ? "" : refusals[0].error, /An orchestrated flow has exactly one entry node, but 3 are marked: "build", "review", "coordinate"\./);
    assert.match(refusals[1].ok ? "" : refusals[1].error, /Edge "e5" leads into the entry node "coordinate"; nothing calls the entry of an orchestrated flow\./);
    assert.equal(sent.length, 1);
    assert.deepEqual(rows.get("FL-010"), stored);
  });

  it("say in flow_save and flow_get how an orchestrated flow's permissions differ from a fixed flow's order, with no call settings, and keep the fixed guidance", () => {
    for (const action of [saveFlowAction, getFlowAction]) {
      assert.match(action.description, /orchestrated/, action.name);
      assert.match(action.description, /`entry: true`/, action.name);
      assert.match(action.description, /chooses per call between a live agent session and a task/i, action.name);
      assert.match(action.description, /`maxCalls` and `mode` on an edge are ignored/, action.name);
      assert.match(action.description, /calls to (a )?workers?/, action.name);
      assert.doesNotMatch(action.description, /either the flow or the edge/, action.name);
      assert.match(action.description, /required edge/, action.name);
      assert.match(action.description, /loops/, action.name);
      assert.match(action.description, /`trigger`/, action.name);
    }
  });

  it("say in both descriptions that they start paid agent runs and to ask the user first", () => {
    for (const action of [rerunFlowExecutionAction, startOverFlowExecutionAction]) {
      assert.match(action.description, /paid agent runs/, action.name);
      assert.match(action.description, /Ask the user first/, action.name);
      assert.notEqual(action.effect, "read", action.name);
    }
  });

  it("move a flow's group through PowerLoom, with a finite position and nothing else", async () => {
    const calls: unknown[] = [];
    const context = { powerloom: { moveFlow: async (id: string, vault: string, position: unknown) => (calls.push([id, vault, position]), { ok: true, value: { id, version: 3, position } }) } } as unknown as ActionContext;

    const moved = await moveFlowAction.run(context, moveFlowAction.input.parse({ id: "FL-001", vault: "work", position: { x: 120.5, y: -40 } }));

    assert.deepEqual(moved, { ok: true, value: { id: "FL-001", version: 3, position: { x: 120.5, y: -40 } } });
    assert.deepEqual(calls, [["FL-001", "work", { x: 120.5, y: -40 }]]);
    assert.equal(moveFlowAction.input.safeParse({ id: "FL-001", vault: "work", position: { x: Number.POSITIVE_INFINITY, y: 0 } }).success, false);
    assert.equal(moveFlowAction.input.safeParse({ id: "FL-001", vault: "work", position: { x: 1 } }).success, false);
  });

  it("let the task and run lists narrow to a flow or an execution, both optional and never blank", () => {
    for (const action of [listTasksAction, listRunsAction]) {
      const plain = action.input.parse({ vault: "work" });
      const scoped = action.input.parse({ vault: "work", flowId: " FL-001 ", executionId: "FX-002" });

      assert.equal(plain.flowId, undefined);
      assert.equal(plain.executionId, undefined);
      assert.equal(scoped.flowId, "FL-001");
      assert.equal(scoped.executionId, "FX-002");
      assert.equal(action.input.safeParse({ vault: "work", flowId: "" }).success, false);
      assert.equal(action.input.safeParse({ vault: "work", executionId: " " }).success, false);
    }
  });
});
