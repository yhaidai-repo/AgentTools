import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { CommandContext } from "../models/CommandContext";
import type { FlowDefinition } from "../models/FlowDefinition";
import { cancelFlowExecutionCommand } from "./cancelFlowExecutionCommand";
import { deleteFlowCommand } from "./deleteFlowCommand";
import { getFlowCommand } from "./getFlowCommand";
import { listRunsCommand } from "./listRunsCommand";
import { listTasksCommand } from "./listTasksCommand";
import { moveFlowCommand } from "./moveFlowCommand";
import { runCommand } from "./runCommand";
import { runFlowCommand } from "./runFlowCommand";
import { rerunFlowExecutionCommand } from "./rerunFlowExecutionCommand";
import { saveFlowCommand } from "./saveFlowCommand";
import { startOverFlowExecutionCommand } from "./startOverFlowExecutionCommand";

const definition = {
  nodes: [
    { id: "plan", type: "agent" as const, agent: "planner", kind: "planning", title: "Plan {flow}", position: { x: 300, y: 0 } },
  ],
  edges: [],
};

// Stage 3b: an orchestrated canvas with its entry last, a live and a task edge with their own call limits, a second task
// edge with the same limits (kept apart) and one edge that leaves every limit to its default.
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

// PowerLoom as these commands see it: a save stores the definition as JSON (FlowJson writes no null) as the flow's next version, and
// flow_get reads the stored row back (readFlow).
function storingPowerLoom() {
  const rows = new Map<string, Record<string, unknown> & { version: number }>();
  const sent: unknown[] = [];
  const saveFlow = async (input: { id: string | null; vault: string; name: string; definition: unknown }) => {
    const id = input.id ?? "FL-010";
    const row = { id, vault: input.vault, name: input.name, version: (rows.get(id)?.version ?? 0) + 1, definition: JSON.parse(JSON.stringify(input.definition)), trigger: null, approval: "ask", description: null, createdAt: new Date(0), updatedAt: new Date(0) };

    sent.push(input.definition);
    rows.set(id, row);

    return { ok: true, value: row };
  };
  const db = { select: () => ({ from: () => ({ where: async () => [...rows.values()] }) }) };

  return { context: { powerloom: { saveFlow }, db } as unknown as CommandContext, rows, sent };
}

// Flows are PowerLoom's own tables (user decision 2026-10-26): the commands hand every write to the API and pass its
// refusal on; the structural checks run before the call, so a broken canvas never reaches PowerLoom.
describe("the flow commands", () => {
  it("save a flow through PowerLoom after the schema's own checks", async () => {
    const sent: unknown[] = [];
    const flow = { id: "FL-001", vault: "work", name: "Plan", version: 1, definition, trigger: null, approval: "ask", createdAt: new Date(0), updatedAt: new Date(0) };
    const context = { powerloom: { saveFlow: async (input: unknown) => (sent.push(input), { ok: true, value: flow }) } } as unknown as CommandContext;
    const input = saveFlowCommand.input.parse({ id: null, vault: "work", name: "Plan", definition });

    const saved = await saveFlowCommand.run(context, input);
    const broken = saveFlowCommand.input.safeParse({ vault: "work", name: "Plan", definition: { ...definition, edges: [{ id: "e1", from: "plan", to: "gone", kind: "required" }] } });

    assert.deepEqual(saved, { ok: true, value: flow });
    assert.deepEqual(sent, [{ id: null, vault: "work", name: "Plan", definition, trigger: null, approval: null, description: null, triggerFilter: null }]);
    assert.equal(broken.success, false);
    assert.match(broken.success ? "" : broken.error.issues.map((issue) => issue.message).join("\n"), /no such node/);
  });

  it("save the sync event that starts a flow and refuse a word that is not one", async () => {
    const sent: unknown[] = [];
    const flow = { id: "FL-002", vault: "work", name: "Plan", version: 1, definition, trigger: "ado.newBug", approval: "ask", createdAt: new Date(0), updatedAt: new Date(0) };
    const context = { powerloom: { saveFlow: async (input: unknown) => (sent.push(input), { ok: true, value: flow }) } } as unknown as CommandContext;
    const input = saveFlowCommand.input.parse({ vault: "work", name: "Plan", definition, trigger: "ado.newBug" });

    await saveFlowCommand.run(context, input);

    assert.deepEqual(sent, [{ id: null, vault: "work", name: "Plan", definition, trigger: "ado.newBug", approval: null, description: null, triggerFilter: null }]);
    assert.equal(saveFlowCommand.input.parse({ vault: "work", name: "Plan", definition, approval: "auto" }).approval, "auto");
    assert.equal(saveFlowCommand.input.safeParse({ vault: "work", name: "Plan", definition, approval: "never" }).success, false);
    assert.equal(saveFlowCommand.input.parse({ vault: "work", name: "Plan", definition, description: "  Plans a task  " }).description, "Plans a task");
    assert.equal(saveFlowCommand.input.safeParse({ vault: "work", name: "Plan", definition, description: "x".repeat(201) }).success, false);
    assert.equal(saveFlowCommand.input.safeParse({ vault: "work", name: "Plan", definition, trigger: "ado.newPbi" }).success, true);
    assert.equal(saveFlowCommand.input.parse({ vault: "work", name: "Plan", definition, trigger: "none" }).trigger, "none");
    assert.equal(saveFlowCommand.input.parse({ vault: "work", name: "Plan", definition }).approval, null);
    assert.equal(saveFlowCommand.input.safeParse({ vault: "work", name: "Plan", definition, trigger: "bug.new" }).success, false);
    assert.equal(saveFlowCommand.input.parse({ vault: "work", name: "Plan", definition }).trigger, null);
  });

  it("save the New mail trigger with its sender and subject filter, which only that trigger takes along", async () => {
    const sent: unknown[] = [];
    const flow = { id: "FL-003", vault: "work", name: "Plan", version: 1, definition, trigger: "mail.new", triggerFilter: { sender: "vendor.test", subject: "invoice" }, approval: "ask", createdAt: new Date(0), updatedAt: new Date(0) };
    const context = { powerloom: { saveFlow: async (input: unknown) => (sent.push(input), { ok: true, value: flow }) } } as unknown as CommandContext;
    const input = saveFlowCommand.input.parse({ vault: "work", name: "Plan", definition, trigger: "mail.new", triggerFilter: { sender: " vendor.test ", subject: "invoice" } });

    await saveFlowCommand.run(context, input);

    assert.deepEqual(sent, [{ id: null, vault: "work", name: "Plan", definition, trigger: "mail.new", approval: null, description: null, triggerFilter: { sender: "vendor.test", subject: "invoice" } }]);
    assert.equal(saveFlowCommand.input.parse({ vault: "work", name: "Plan", definition }).triggerFilter, null);
  });

  it("delete, run and cancel through PowerLoom and pass its refusal on", async () => {
    const calls: unknown[] = [];
    const powerloom = {
      deleteFlow: async (id: string) => (calls.push(["delete", id]), { ok: true, value: "Plan" }),
      runFlow: async (id: string, vault: string, target: unknown) => (calls.push(["run", id, vault, target]), { ok: false, error: "Task GT-007 isn't open." }),
      cancelFlowExecution: async (id: string) => (calls.push(["cancel", id]), { ok: true, value: { id, status: "cancelled" } }),
    };
    const context = { powerloom } as unknown as CommandContext;

    const deleted = await deleteFlowCommand.run(context, { id: "FL-001" });
    const refused = await runFlowCommand.run(context, runFlowCommand.input.parse({ id: "FL-001", vault: "work", target: { kind: "task", itemId: "GT-007" } }));
    const cancelled = await cancelFlowExecutionCommand.run(context, { id: "FX-001" });

    assert.deepEqual(deleted, { ok: true, value: { id: "FL-001", name: "Plan" } });
    assert.deepEqual(refused, { ok: false, error: "Task GT-007 isn't open." });
    assert.deepEqual(cancelled, { ok: true, value: { id: "FX-001", status: "cancelled" } });
    assert.deepEqual(calls, [["delete", "FL-001"], ["run", "FL-001", "work", { kind: "task", itemId: "GT-007" }], ["cancel", "FX-001"]]);
    assert.equal(runFlowCommand.input.safeParse({ id: "FL-001", vault: "work", target: { kind: "task" } }).success, false);
    assert.equal(runFlowCommand.input.safeParse({ id: "FL-001", vault: "work", target: { kind: "pbi", pbiId: 7 } }).success, false);
    assert.equal(runFlowCommand.input.safeParse({ id: "FL-001", vault: "work", target: { kind: "new-task", title: "Fix it" } }).success, false);
    assert.deepEqual(runFlowCommand.input.parse({ id: "FL-001", vault: "work", target: { kind: "new-task", title: " Fix it ", description: "What to do", acceptanceCriteria: "Ignored" } }).target, { kind: "new-task", title: "Fix it", description: "What to do", repos: [], approval: "ask" });
    assert.deepEqual(runFlowCommand.input.parse({ id: "FL-001", vault: "work", target: { kind: "new-task", title: "Fix it", description: "What to do", pbiId: 7, repos: ["Sample Repo"], approval: "auto" } }).target, { kind: "new-task", title: "Fix it", description: "What to do", pbiId: 7, repos: ["Sample Repo"], approval: "auto" });
    assert.equal(runFlowCommand.input.safeParse({ id: "FL-001", vault: "work", target: { kind: "new-task", title: "Fix it", description: "What to do", approval: "maybe" } }).success, false);
  });

  it("re-run an execution through PowerLoom, with the steps and the start-over choice, and pass its refusal on", async () => {
    const calls: unknown[] = [];
    const powerloom = {
      rerunFlowExecution: async (id: string, vault: string, nodeIds: string[], startOver: boolean) => (calls.push(["rerun", id, vault, nodeIds, startOver]), nodeIds.length === 0 ? { ok: false, error: "Execution FX-002 is done: name the steps to re-run (nodeIds)." } : { ok: true, value: { id, status: "running" } }),
    };
    const context = { powerloom } as unknown as CommandContext;

    const failed = await rerunFlowExecutionCommand.run(context, rerunFlowExecutionCommand.input.parse({ id: "FX-001", vault: "work" }));
    const chosen = await rerunFlowExecutionCommand.run(context, rerunFlowExecutionCommand.input.parse({ id: " FX-002 ", vault: "work", nodeIds: ["plan", " build "], startOver: true }));

    assert.deepEqual(failed, { ok: false, error: "Execution FX-002 is done: name the steps to re-run (nodeIds)." });
    assert.deepEqual(chosen, { ok: true, value: { id: "FX-002", status: "running" } });
    assert.deepEqual(calls, [["rerun", "FX-001", "work", [], false], ["rerun", "FX-002", "work", ["plan", "build"], true]]);
    assert.equal(rerunFlowExecutionCommand.input.safeParse({ id: "FX-001", vault: "work", nodeIds: [""] }).success, false);
    assert.equal(rerunFlowExecutionCommand.input.safeParse({ id: "", vault: "work" }).success, false);
    assert.equal(rerunFlowExecutionCommand.input.safeParse({ id: "FX-001" }).success, false);
  });

  it("start an execution over through PowerLoom, and cancel a running one only when told to", async () => {
    const calls: unknown[] = [];
    const powerloom = { startOverFlowExecution: async (id: string, vault: string, cancelRunning: boolean) => (calls.push(["startOver", id, vault, cancelRunning]), { ok: true, value: { id: "FX-009", status: "running" } }) };
    const context = { powerloom } as unknown as CommandContext;

    const plain = await startOverFlowExecutionCommand.run(context, startOverFlowExecutionCommand.input.parse({ id: "FX-001", vault: "work" }));
    const cancelling = await startOverFlowExecutionCommand.run(context, startOverFlowExecutionCommand.input.parse({ id: "FX-002", vault: "work", cancelRunning: true }));

    assert.deepEqual(plain, { ok: true, value: { id: "FX-009", status: "running" } });
    assert.deepEqual(cancelling, { ok: true, value: { id: "FX-009", status: "running" } });
    assert.deepEqual(calls, [["startOver", "FX-001", "work", false], ["startOver", "FX-002", "work", true]]);
    assert.equal(startOverFlowExecutionCommand.input.safeParse({ id: "FX-001", vault: "work", cancelRunning: "yes" }).success, false);
  });

  it("save and read an orchestrated flow twice: each edge keeps its own limits, none is merged or filled in, and each save is the next version", async () => {
    const { context, sent } = storingPowerLoom();
    const first = await runCommand(saveFlowCommand, context, { vault: "work", name: "Coordinate", definition: orchestrated });
    const read = await runCommand(getFlowCommand, context, { id: "FL-010", vault: "work" });
    const second = await runCommand(saveFlowCommand, context, { id: "FL-010", vault: "work", name: "Coordinate", definition: read.ok ? read.value.definition : null });
    const reread = await runCommand(getFlowCommand, context, { id: "FL-010", vault: "work" });

    assert.deepEqual(sent, [orchestrated, orchestrated]);
    assert.deepEqual([first.ok && first.value.version, second.ok && second.value.version], [1, 2]);
    assert.deepEqual(read.ok ? read.value.definition : null, orchestrated);
    assert.deepEqual(reread.ok ? reread.value.definition : null, orchestrated);
  });

  it("refuse an orchestrated definition PowerLoom would refuse, in its words, before calling it, so the saved flow keeps its definition and version", async () => {
    const { context, rows, sent } = storingPowerLoom();

    await runCommand(saveFlowCommand, context, { vault: "work", name: "Coordinate", definition: orchestrated });

    const stored = structuredClone(rows.get("FL-010"));
    const twoEntries = { ...orchestrated, nodes: orchestrated.nodes.map((node) => ({ ...node, entry: true })) };
    const intoEntry = { ...orchestrated, edges: [...orchestrated.edges, { id: "e5", from: "build", to: "coordinate", kind: "optional" }] };
    const noCalls = { ...orchestrated, edges: [{ ...orchestrated.edges[0], maxCalls: 0 }] };
    const unknownMode = { ...orchestrated, edges: [{ ...orchestrated.edges[0], mode: "batch" }] };
    const refusals = await Promise.all([twoEntries, intoEntry, noCalls, unknownMode].map((definition) => runCommand(saveFlowCommand, context, { id: "FL-010", vault: "work", name: "Coordinate", definition })));

    assert.deepEqual(refusals.map((refusal) => refusal.ok), [false, false, false, false]);
    assert.match(refusals[0].ok ? "" : refusals[0].error, /An orchestrated flow has exactly one entry node, but 3 are marked: "build", "review", "coordinate"\./);
    assert.match(refusals[1].ok ? "" : refusals[1].error, /Edge "e5" leads into the entry node "coordinate"; nothing calls the entry of an orchestrated flow\./);
    assert.equal(sent.length, 1);
    assert.deepEqual(rows.get("FL-010"), stored);
  });

  it("say in flow_save and flow_get how an orchestrated flow's permissions differ from a fixed flow's order, with each edge's defaults, and keep the fixed guidance", () => {
    for (const command of [saveFlowCommand, getFlowCommand]) {
      assert.match(command.description, /orchestrated/, command.name);
      assert.match(command.description, /`entry: true`/, command.name);
      assert.match(command.description, /`maxCalls` \(messages[^)]*follow-ups[^)]*5 when (left out|absent)\)/, command.name);
      assert.match(command.description, /`mode` \(live/, command.name);
      assert.match(command.description, /calls to (a )?workers?/, command.name);
      assert.doesNotMatch(command.description, /either the flow or the edge/, command.name);
      assert.match(command.description, /required edge/, command.name);
      assert.match(command.description, /loops/, command.name);
      assert.match(command.description, /`trigger`/, command.name);
    }
  });

  it("say in both descriptions that they start paid agent runs and to ask the user first", () => {
    for (const command of [rerunFlowExecutionCommand, startOverFlowExecutionCommand]) {
      assert.match(command.description, /paid agent runs/, command.name);
      assert.match(command.description, /Ask the user first/, command.name);
      assert.notEqual(command.effect, "read", command.name);
    }
  });

  it("move a flow's group through PowerLoom, with a finite position and nothing else", async () => {
    const calls: unknown[] = [];
    const context = { powerloom: { moveFlow: async (id: string, position: unknown) => (calls.push([id, position]), { ok: true, value: { id, version: 3, position } }) } } as unknown as CommandContext;

    const moved = await moveFlowCommand.run(context, moveFlowCommand.input.parse({ id: "FL-001", position: { x: 120.5, y: -40 } }));

    assert.deepEqual(moved, { ok: true, value: { id: "FL-001", version: 3, position: { x: 120.5, y: -40 } } });
    assert.deepEqual(calls, [["FL-001", { x: 120.5, y: -40 }]]);
    assert.equal(moveFlowCommand.input.safeParse({ id: "FL-001", position: { x: Number.POSITIVE_INFINITY, y: 0 } }).success, false);
    assert.equal(moveFlowCommand.input.safeParse({ id: "FL-001", position: { x: 1 } }).success, false);
  });

  it("let the task and run lists narrow to a flow or an execution, both optional and never blank", () => {
    for (const command of [listTasksCommand, listRunsCommand]) {
      const plain = command.input.parse({ vault: "work" });
      const scoped = command.input.parse({ vault: "work", flowId: " FL-001 ", executionId: "FX-002" });

      assert.equal(plain.flowId, undefined);
      assert.equal(plain.executionId, undefined);
      assert.equal(scoped.flowId, "FL-001");
      assert.equal(scoped.executionId, "FX-002");
      assert.equal(command.input.safeParse({ vault: "work", flowId: "" }).success, false);
      assert.equal(command.input.safeParse({ vault: "work", executionId: " " }).success, false);
    }
  });
});
