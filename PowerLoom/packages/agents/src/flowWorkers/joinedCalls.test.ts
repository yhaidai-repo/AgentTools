import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { assignableTypes, flowRunConfigOf, runConfigOf, type FlowDefinition } from "@powerloom/core";
import type { PowerLoomDb } from "@powerloom/db";
import { drizzle } from "drizzle-orm/pg-proxy";
import type { DuplicateGuard } from "../DuplicateGuard";
import { ReadLog } from "../evidence/ReadLog";
import { createHandOffTool } from "../handoff/handOffTool";
import { taskCreateToolOf } from "../testing/taskCreateToolOf";
import type { CreatedTask } from "../taskCreation/models/CreatedTask";
import { agentOf, coordinatorContext, flowTaskOf, orchestrated, orchestratedDb } from "./fakeOrchestratedFlow";
import { openFlowWorkers } from "./openFlowWorkers";
import { readNodeTaskSlot } from "./readNodeTaskSlot";

const LIMITS = { depth: 0, maxDepth: 3, maxPerRun: 5, maxPerPbi: 15, createdOnPbi: 0, agentId: "planning", optionNames: [] };
const NO_DUPLICATES = { check: () => null, remember: () => undefined } as unknown as DuplicateGuard;
const EDGES = [{ to: "plan", mode: "task" }];

function inputFor(title: string, dependsOn: string[] = []) {
  return {
    assignee: "planner", title, goal: `${title}: the grid shows expired orders (S0).`, done_when: "The writer is named.", out_of_scope: null, effort: "trace", reason: "The fix depends on it.",
    evidence: [{ source: "S0", ref: "PBI description", note: "as reported" }], blocking: true, depends_on: dependsOn, doc_path: null,
  };
}

function handOffInputFor(title: string, dependsOn: string[] = []) {
  return { ...inputFor(title, dependsOn), to: "planner", item: "task", intent: "continue", gate: "none", package: { body: "What I found", results: [], items: [], notes: [] }, options: [], recommended: null, steps: [], form: null, blocked_by: [] };
}

// The Coordinator's task_create and hand_off in one run, with the planner's node holding the given task, or none yet.
async function taskRun(nodeTasks: Record<string, unknown>[] = []) {
  const definition = orchestrated(EDGES) as unknown as FlowDefinition;
  const flow = (await openFlowWorkers(coordinatorContext(orchestratedDb(definition, [], nodeTasks)), flowTaskOf(), 7))!;
  const runConfig = flowRunConfigOf(definition, definition.nodes[0]);
  const assignable = assignableTypes(runConfigOf({ runConfig }), agentOf("coordinator").canAssign);
  const tasks: CreatedTask[] = [];
  const readLog = new ReadLog("PBI 12: orders past their expiry stay open");
  const create = taskCreateToolOf(assignable, tasks, NO_DUPLICATES, readLog, LIMITS, undefined, flow);
  const handOff = createHandOffTool(assignable, tasks, NO_DUPLICATES, readLog, LIMITS, undefined, flow);

  return { tasks, create: (input: object) => create.handler(input as never), handOff: (input: object) => handOff.handler(input as never) };
}

describe("a further call to a worker of an orchestrated flow", () => {
  it("says the run's first call makes the task, and a later task_create adds nothing to it", async () => {
    const run = await taskRun();

    const first = await run.create(inputFor("Plan the fix"));
    const second = await run.create(inputFor("Plan the tests"));

    assert.equal(first.text, "Noted as new:1 for planner; it is created when your run succeeds.");
    assert.equal(second.isError, undefined);
    assert.match(second.text, /^No second task: planner has one open task in this flow, new:1, and this call joins it/);
    assert.match(second.text, /new:2 then names new:1/);
    assert.match(second.text, /Your message is dropped: nothing of this call is added.*use hand_off/);
    assert.doesNotMatch(second.text, /^Noted/);
    assert.equal(run.tasks.length, 2);
  });

  it("names the open task the node already has, also for the run's first call", async () => {
    const run = await taskRun([{ id: "XT-12-004", status: "blocked" }]);

    const first = await run.create(inputFor("Plan the fix"));

    assert.match(first.text, /one open task in this flow, XT-12-004, and this call joins it if it is still open/);
    assert.match(first.text, /Your message is dropped/);
  });

  it("says a hand-off adds its package alone, and who doesn't see it", async () => {
    const run = await taskRun([{ id: "XT-12-004", status: "in-progress" }]);

    const joined = await run.handOff(handOffInputFor("Plan the fix"));

    assert.match(joined.text, /XT-12-004/);
    assert.match(joined.text, /Only your package is added, as a hand-off to XT-12-004.*a run already going doesn't see it.*the title, goal, done_when and the rest of this call are dropped\.$/);
  });

  it("names what the joined task then waits for", async () => {
    const run = await taskRun([{ id: "XT-12-004", status: "open" }]);

    const created = await run.create(inputFor("Plan the fix", ["Q-12-001"]));
    const handed = await run.handOff(handOffInputFor("Plan the tests", ["new:1"]));

    assert.match(created.text, /Only depends_on is added: XT-12-004 also waits for Q-12-001\. The rest of your message is dropped/);
    assert.match(handed.text, /XT-12-004 also waits for new:1\./);
  });

  it("reports a task of its own once the node's task is closed", async () => {
    const run = await taskRun([{ id: "XT-12-004", status: "done" }]);

    await run.create(inputFor("Plan the fix"));

    const second = await run.create(inputFor("Plan the tests"));

    assert.equal(second.text, "Noted as new:2 for planner; it is created when your run succeeds.");
  });
});

describe("reading a node's task", () => {
  async function queried(assignee: string, definition = orchestrated(EDGES)) {
    const queries: { sql: string; params: unknown[] }[] = [];
    const db = drizzle(async (sql, params) => {
      queries.push({ sql, params });

      return { rows: [] };
    });
    const caller = { taskId: "XT-12-001", markers: { flowExecutionId: "FX-1", flowNodeId: "lead" }, key: "FX-1:lead", definition: definition as unknown as FlowDefinition };
    const slot = await readNodeTaskSlot(db as unknown as PowerLoomDb, caller, assignee);

    return { slot, queries };
  }

  it("asks for the id and status of the task under the node's key, as the commit finds it", async () => {
    const { slot, queries } = await queried("planner");

    assert.deepEqual(slot, { openTaskId: null });
    assert.match(queries[0].sql, /^select "id", "status" from "local_item" where "local_item"\."data"->>'key' = \$1$/);
    assert.deepEqual(queries[0].params, ["FX-1:plan"]);
  });

  it("reads nothing for a person or a task type no call leads to", async () => {
    const person = await queried("user");
    const unknown = await queried("writer");

    assert.deepEqual([person.slot, unknown.slot, person.queries.length, unknown.queries.length], [null, null, 0, 0]);
  });
});
