import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { FlowDefinition } from "@powerloom/core";
import type { PowerLoomDb } from "@powerloom/db";
import { z } from "zod";
import type { DuplicateGuard } from "../DuplicateGuard";
import { ReadLog } from "../evidence/ReadLog";
import { createHandOffTool } from "../handoff/handOffTool";
import { taskCreateToolOf } from "../testing/taskCreateToolOf";
import { joinedOpenTaskOf } from "./flowCalls";
import { joinNote } from "./joinNote";
import type { CreatedTask } from "./models/CreatedTask";
import type { TaskCreationLimits } from "./models/TaskCreationLimits";

const LIMITS: TaskCreationLimits = { depth: 1, maxDepth: 3, maxPerRun: 5, maxPerPbi: 15, createdOnPbi: 0, agentId: "planning", optionNames: ["maxTasksPerPbi", "Agent tasks per PBI"] };
const EVIDENCE = [{ source: "S0", ref: "PBI description", note: "the symptom as reported" }];
const noDuplicates = { check: () => null, remember: () => undefined } as unknown as DuplicateGuard;
const FLOW = { flowExecutionId: "FX-001", flowNodeId: "plan" };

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

// A database that holds the execution's snapshot for the reader and answers the key lookup, which asks for a status, with `existing`.
function dbWith(existing: { id: string; status: string } | null): PowerLoomDb {
  const snapshot = [{ flowId: "FL-1", flowVersion: 2, definition }];
  const task = existing ? [existing] : [];

  return { select: (fields: object) => ({ from: () => ({ where: async () => ("status" in fields ? task : snapshot) }) }) } as unknown as PowerLoomDb;
}

describe("joinNote", () => {
  const task = { assignee: "research", runModel: { model: "claude-haiku-5-5" } } as CreatedTask;

  it("names the open task the call joins and says it keeps its own model", async () => {
    assert.match((await joinNote(task, async () => "XT-9")) ?? "", /XT-9 is already open for that step, so this joins it and it keeps its own model, not claude-haiku-5-5/);
  });

  it("says nothing when the call makes a new task, chose no model, goes to a person or has no flow to join", async () => {
    assert.equal(await joinNote(task, async () => null), null);
    assert.equal(await joinNote({ ...task, runModel: null }, async () => "XT-9"), null);
    assert.equal(await joinNote({ ...task, assignee: "user" }, async () => "XT-9"), null);
    assert.equal(await joinNote(task, undefined), null);
  });
});

describe("the tools' answers when a model can't apply", () => {
  it("add the note to a noted task_create and hand_off that chose a model, and to none that didn't", async () => {
    const created: CreatedTask[] = [];
    const handed: CreatedTask[] = [];
    const joinGuard = async () => "XT-9";
    const createTool = taskCreateToolOf(["research"], created, noDuplicates, new ReadLog("PBI 1"), LIMITS, undefined, undefined, joinGuard);
    const handOffTool = createHandOffTool(["research"], handed, noDuplicates, new ReadLog("PBI 1"), LIMITS, undefined, undefined, joinGuard);

    const withModel = await createTool.handler(z.object(createTool.input).parse(create({ model: "claude-haiku-5-5" })));
    const plain = await createTool.handler(z.object(createTool.input).parse(create({ title: "Another" })));
    const handedWithModel = await handOffTool.handler(z.object(handOffTool.input).parse(handOff({ model: "gpt-6.1-sol" })));

    assert.match(withModel.text, /Noted as new:1 for research; it is created when your run succeeds\. XT-9 is already open for that step/);
    assert.doesNotMatch(plain.text, /already open/);
    assert.match(handedWithModel.text, /XT-9 is already open for that step.*not gpt-6\.1-sol/);
    assert.equal(created.length + handed.length, 3);
  });
});

describe("joinedOpenTaskOf", () => {
  it("is the open task of the node a call from the creating node would join", async () => {
    assert.equal(await joinedOpenTaskOf(dbWith({ id: "XT-9", status: "open" }), FLOW, "research"), "XT-9");
    assert.equal(await joinedOpenTaskOf(dbWith({ id: "XT-9", status: "blocked" }), FLOW, "research"), "XT-9");
  });

  it("is null for a closed task, no task, a kind no node takes and a run outside a flow", async () => {
    assert.equal(await joinedOpenTaskOf(dbWith({ id: "XT-9", status: "done" }), FLOW, "research"), null);
    assert.equal(await joinedOpenTaskOf(dbWith(null), FLOW, "research"), null);
    assert.equal(await joinedOpenTaskOf(dbWith({ id: "XT-9", status: "open" }), FLOW, "test"), null);
    assert.equal(await joinedOpenTaskOf(dbWith({ id: "XT-9", status: "open" }), null, "research"), null);
  });
});
