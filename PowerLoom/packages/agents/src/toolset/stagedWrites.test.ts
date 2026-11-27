import assert from "node:assert/strict";
import { afterEach, describe, it, mock } from "node:test";
import type { ConversationStore, PastToolCall, ToolDefinition } from "@agenttools/runtime";
import { captureDraftAction, createTaskAction, runAction, type ActionContext } from "@powerloom/core";
import { vaultCapture } from "@powerloom/db";
import { actionOfTool, actionToolOf } from "../actionTool";
import { TOOLS_NOT_IN_SESSION } from "../agentSessions/sessionAgent";
import { replayDraft } from "../resume/replayDraft";
import { agentOf } from "../userActions/testing/grantedUserAction";
import { runToolsetOf } from "./catalog/everyTool";
import { dbAnswering, depsOf } from "./catalog/standIns";

// A8.4 (user decision 2026-11-27): task_create and vault_capture are the actions task.create and vault.capture. A run
// holds their writes until it succeeds; a chat's and a script's call of the same action writes at once.

const NEW_TASK = {
  assignee: "research",
  title: "Why do expired orders stay open?",
  goal: "The grid shows orders past their expiry date.",
  done_when: "The writer that should archive them is named, with evidence.",
  effort: "trace",
  reason: "The fix depends on the cause.",
  evidence: [{ source: "S0", ref: "task message", note: "the symptom as reported" }],
  blocking: true,
};

const DRAFT = { project: "shop", name: "shop-order-expiry", title: "Order expiry", target: "[[shop-orders]]", captured: ["OrderArchiver skips held orders"] };

const NOTED_TASK = "Noted as new:1 for research; it is created when your run succeeds.";
const NOTED_DRAFT = "Capture \"shop-order-expiry\" noted; saved to draft/ if the run succeeds.";

interface Written {
  steps: string[];
  rows: { table: unknown; values: unknown }[];
}

function nothing(): Written {
  return { steps: [], rows: [] };
}

// A database that knows nothing and notes what is inserted; PowerLoom's outputs endpoint notes each step it is sent.
function recordingDb(written: Written): unknown {
  const own: Record<string | symbol, unknown> = {
    execute: async () => ({ rows: [] }),
    insert: (table: unknown) => ({
      values: (values: unknown[] | object) => {
        written.rows.push({ table, values });

        return { returning: async () => [{ id: 1 }] };
      },
    }),
  };
  const db: any = new Proxy(dbAnswering([]), { get: (target, key) => (key === "transaction" ? async (action: (tx: unknown) => unknown) => action(db) : own[key] ?? target[key]) });

  return db;
}

function recordingPowerLoom(written: Written): void {
  mock.method(globalThis, "fetch", async (input: Request) => {
    const body = (await input.json()) as { stepKey: string };

    written.steps.push(body.stepKey);

    return new Response(JSON.stringify({ replayed: false, results: [{ ids: ["AT-7-001"], created: [true] }], lines: [] }), { status: 200, headers: { "content-type": "application/json" } });
  });
}

async function run(canAssign = ["research"]) {
  const written = nothing();
  const agent = { ...agentOf("planning"), canAssign };

  recordingPowerLoom(written);

  const toolset = await runToolsetOf(agent, "planning", { writers: [] }, depsOf({ db: recordingDb(written) }));
  const tools = toolset.tools("The task message");
  const toolNamed = (name: string) => tools.find((tool) => tool.name === name)!;

  return { toolset, tools, written, taskCreate: toolNamed("task_create"), capture: toolNamed("vault_capture") };
}

function conversationOf(calls: [string, object, boolean?][]): ConversationStore {
  const past: PastToolCall[] = calls.map(([name, input, isError = false], index) => ({ callId: `call-${index}`, name, input, isError, output: "ok" }));

  return { exists: async () => true, toolCalls: async () => past, remove: async () => undefined };
}

function replayInto(tools: ToolDefinition<any>[], withDrafts: boolean) {
  const calls = conversationOf([["task_create", NEW_TASK], ["vault_capture", DRAFT], ["task_create", { ...NEW_TASK, title: "Refused" }, true]]);

  return replayDraft(calls, "c-1", tools, { withDrafts });
}

describe("a run's task_create and vault_capture", () => {
  afterEach(() => mock.restoreAll());

  it("are the actions' own tools, with the run's fields, replayed by a continued run", async () => {
    const { taskCreate, capture } = await run();

    assert.deepEqual([actionOfTool(taskCreate), actionOfTool(capture)], [createTaskAction, captureDraftAction]);
    assert.deepEqual([taskCreate.replayOnResume, capture.replayOnResume], [true, true]);
    assert.deepEqual([taskCreate.annotations, capture.annotations], [{ readOnly: false }, { readOnly: false }]);
    assert.deepEqual(Object.keys(taskCreate.input), ["assignee", "title", "goal", "done_when", "out_of_scope", "effort", "reason", "evidence", "blocking", "depends_on", "model", "model_effort", "doc_path"]);
    assert.deepEqual(Object.keys(capture.input), ["project", "name", "title", "target", "captured", "assumptions", "toFill"]);
  });

  it("write nothing until the run commits, then the task and the draft", async () => {
    const { toolset, written, taskCreate, capture } = await run();

    const answers = [await taskCreate.handler(NEW_TASK), await capture.handler(DRAFT)];

    // Each answer ends with the run's use of its limits.
    assert.deepEqual(answers.map((answer) => answer.text.split("\n")[0]), [NOTED_TASK, NOTED_DRAFT]);
    assert.deepEqual(written, nothing());

    const committed = await toolset.commit(1);

    assert.deepEqual(committed, { taskIds: ["AT-7-001"], captureIds: ["CAP-1"] });
    assert.deepEqual(written.steps, ["tasks"]);
    assert.deepEqual(written.rows.filter((row) => row.table === vaultCapture).map((row) => row.values), [[{ runId: 1, pbiId: 7, itemId: "T-7-001", ...DRAFT, assumptions: [], toFill: [] }]]);
  });

  it("write nothing for a run that only keeps its checkpoint", async () => {
    const { toolset, written, taskCreate, capture } = await run();

    await taskCreate.handler(NEW_TASK);
    await capture.handler(DRAFT);
    await toolset.commitCheckpoint(1);

    assert.deepEqual(written, nothing());
  });

  it("answer a refused call as an error and note nothing", async () => {
    const { toolset, taskCreate, capture } = await run();

    const task = await taskCreate.handler({ ...NEW_TASK, evidence: [{ source: "S9", ref: "nowhere", note: "never read" }] });
    const draft = await capture.handler({ ...DRAFT, name: "orders" });

    assert.deepEqual([task.isError, draft.isError], [true, true]);
    assert.match(task.text, /^Not created, fix and retry: .*S9/);
    assert.match(draft.text, /^Not saved, fix and retry: .*name must start with the project key "shop-"/);
    assert.deepEqual([toolset.tasks, toolset.captures], [[], []]);
  });

  it("are noted again, once, by a run that continues one stopped before its commit", async () => {
    const { toolset, tools, written, taskCreate } = await run();

    const report = await replayInto(tools, true);
    const repeated = await taskCreate.handler(NEW_TASK);

    assert.deepEqual(report, { replayed: { task_create: 1, vault_capture: 1 }, restored: 0, failed: [] });
    assert.match(repeated.text, /^Not created: it repeats new:1/);
    assert.deepEqual([toolset.tasks.map((task) => task.title), toolset.captures.map((draft) => draft.name)], [[NEW_TASK.title], [DRAFT.name]]);
    assert.deepEqual(written, nothing());
  });

  it("are noted again from the calls a run made before they were the actions' tools", async () => {
    const { toolset, tools } = await run();
    const calls = conversationOf([["create_task", NEW_TASK], ["vault_capture", { ...DRAFT, to_fill: ["Which job runs it"] }]]);

    const report = await replayDraft(calls, "c-1", tools, { withDrafts: true });

    assert.deepEqual(report, { replayed: { task_create: 1, vault_capture: 1 }, restored: 0, failed: [] });
    assert.deepEqual([toolset.tasks.map((task) => task.title), toolset.captures.map((draft) => draft.toFill)], [[NEW_TASK.title], [["Which job runs it"]]]);
  });

  it("are left out by a continued run whose earlier run saved them", async () => {
    const { toolset, tools } = await run();

    await replayInto(tools, false);

    assert.deepEqual([toolset.tasks, toolset.captures], [[], []]);
  });

  it("offer no task_create to a run that may create no task type, and neither to an agent session", async () => {
    const { tools } = await run([]);

    assert.equal(tools.some((tool) => tool.name === "task_create"), false);
    assert.deepEqual(["task_create", "vault_capture"].filter((name) => !TOOLS_NOT_IN_SESSION.includes(name)), []);
  });
});

const CHAT_TASK = { vault: "work", type: "research", title: "Look", description: "Why?" };
const CHAT_DRAFT = { vault: "work", ...DRAFT };

function writingAtOnce(sent: string[], inRun?: ActionContext["run"]): ActionContext {
  const powerloom = {
    createTask: async () => {
      sent.push("task");

      return { ok: true, value: { id: "AT-7-002", pbiId: 7 } };
    },
    captureDraft: async () => {
      sent.push("draft");

      return { ok: true, value: { ok: true, path: "draft/shop-order-expiry.md", errors: [] } };
    },
  };

  return { actor: "chat:test", powerloom, ...(inRun ? { run: inRun } : {}) } as unknown as ActionContext;
}

describe("the same actions outside a run's own call", () => {
  it("write at once for a chat", async () => {
    const sent: string[] = [];
    const context = writingAtOnce(sent);

    await actionToolOf(createTaskAction, context).handler(CHAT_TASK);
    await actionToolOf(captureDraftAction, context).handler(CHAT_DRAFT);

    assert.deepEqual(sent, ["task", "draft"]);
  });

  it("write at once when the action itself is run with a run's context", async () => {
    const sent: string[] = [];
    const context = writingAtOnce(sent, { runId: 1 } as ActionContext["run"]);

    await runAction(createTaskAction, context, CHAT_TASK);
    await runAction(captureDraftAction, context, CHAT_DRAFT);

    assert.deepEqual(sent, ["task", "draft"]);
  });
});
