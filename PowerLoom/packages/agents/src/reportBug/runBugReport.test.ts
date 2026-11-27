import assert from "node:assert/strict";
import { describe, it, mock } from "node:test";
import { reportBugAction } from "@powerloom/core";
import type { localItem } from "@powerloom/db";
import type { ConversationStore } from "@agenttools/runtime";
import { PgDialect } from "drizzle-orm/pg-core";
import { ReadLog } from "../evidence/ReadLog";
import type { ItemRow } from "../models/ItemRow";
import { replayDraft } from "../resume/replayDraft";
import { runToolOf } from "../testing/runToolOf";
import type { RunToolSetup } from "../testing/models/RunToolSetup";
import { runToolsOf } from "../toolset/catalog/everyTool";
import { depsOf } from "../toolset/catalog/standIns";
import { agentOf } from "../userActions/testing/grantedUserAction";
import { REPORT_BUGS_INTEGRATION } from "./reportBugsIntegration";

const plainTask = { id: "TT-001", kind: "test", vault: "work", pbiId: null, flowExecutionId: "FX-001", data: { flowNodeId: "test" } } as unknown as ItemRow;
const evidence = [{ source: "S0", ref: "the export task", note: "AC 1 expects a header row" }];
const input = { title: "Header row missing", descriptionMd: "1. Open Orders\n2. Click Export\n**Expected:** a header row\n**Actual:** none", priority: 2, evidence };

// Made when a tool is: the PowerLoom client takes the global fetch then, so a test mocks it first.
function toolOn(setup: RunToolSetup = {}, db = fakeDb().db) {
  return runToolOf(reportBugAction, { deps: depsOf({ db, powerloomUrl: "http://powerloom:8080" }), log: new ReadLog("AC 1 expects a header row"), ...setup });
}

function fakeDb(existing: { id: string }[] = []) {
  const dialect = new PgDialect();
  const saved: (typeof localItem.$inferInsert)[] = [];
  const db = {
    select: () => ({ from: () => ({ where: async () => existing }) }),
    execute: async (query: Parameters<PgDialect["sqlToQuery"]>[0]) => ({ rows: [{ id: `${dialect.sqlToQuery(query).params[0]}001` }] }),
    insert: () => ({ values: async (value: never) => { saved.push(value); } }),
  };

  return { db: db as never, saved };
}

function bugEndpoint(sent: Record<string, unknown>[]) {
  return mock.method(globalThis, "fetch", async (request: Request) => {
    assert.equal(new URL(request.url).pathname, "/api/bugs");
    sent.push((await request.json()) as Record<string, unknown>);

    return new Response(JSON.stringify({ adoId: 40001 + sent.length - 1, parentId: 7 }), { headers: { "content-type": "application/json" } });
  });
}

describe("bug_report in a run", () => {
  it("is offered only where the Config grants it", async () => {
    const granted = agentOf("autotest");
    const without = { ...granted, capabilities: { ...granted.capabilities, integrations: { ...granted.capabilities.integrations, [REPORT_BUGS_INTEGRATION]: false } } };
    const names = async (agent: typeof granted) => (await runToolsOf(agent, "test")).map((tool) => tool.name);

    assert.equal((await names(granted)).includes("bug_report"), true);
    assert.equal((await names(without)).includes("bug_report"), false);
  });

  it("takes the run's input: evidence required, the parent left to the task, no task to name", () => {
    const tool = toolOn();

    assert.deepEqual(Object.keys(tool.input), ["title", "descriptionMd", "evidence", "priority", "parent"]);
    assert.match(tool.description, /^Report a bug you found/);
    assert.deepEqual(tool.annotations, { readOnly: false });
  });

  it("posts the bug under the task's PBI with the task and the run, and answers with its id", async (test) => {
    const sent: Record<string, unknown>[] = [];

    test.after(() => mock.restoreAll());
    bugEndpoint(sent);

    const result = await toolOn().handler(input);
    const again = await toolOn({ runId: 6 }).handler(input);

    assert.equal(result.text, "Reported as PBI-40001. Cite it in your result.");
    assert.deepEqual([sent[0].parent, sent[0].title, sent[0].actor, sent[0].reportingTaskId, sent[0].reportingRunId, sent[0].priority], ["7", "Header row missing", "agent:autotest", "TT-7-001", 5, 2]);
    assert.match(String(sent[0].descriptionMd), /\*\*Actual:\*\* none/);
    assert.match(String(sent[0].descriptionMd), /\*\*Evidence\*\*\n- the export task: AC 1 expects a header row/);
    // The same report from a retried run is the same request identity, so PowerLoom returns the bug it made.
    assert.equal(sent[1].clientRequestId, sent[0].clientRequestId);
    assert.match(String(sent[0].clientRequestId), /^autotest:[0-9a-f]{64}$/);
    assert.match(again.text, /PBI-40002/);
  });

  it("refuses evidence the run never read and reports nothing", async (test) => {
    const sent: Record<string, unknown>[] = [];

    test.after(() => mock.restoreAll());
    bugEndpoint(sent);

    const result = await toolOn().handler({ ...input, evidence: [{ ...evidence[0], source: "S5" }] });

    assert.equal(result.isError, true);
    assert.match(result.text, /^Not reported, fix and retry: /);
    assert.deepEqual(sent, []);
  });

  it("makes another request identity when the priority changes, and sends none as null", async (test) => {
    const sent: Record<string, unknown>[] = [];

    test.after(() => mock.restoreAll());
    bugEndpoint(sent);

    const tool = toolOn();

    await tool.handler(input);
    await tool.handler({ ...input, priority: undefined });

    assert.notEqual(sent[1].clientRequestId, sent[0].clientRequestId);
    assert.equal(sent[1].priority, null);
  });

  it("takes a parent given by the agent over the task's PBI", async (test) => {
    const sent: Record<string, unknown>[] = [];

    test.after(() => mock.restoreAll());
    bugEndpoint(sent);

    await toolOn().handler({ ...input, parent: "12" });

    assert.equal(sent[0].parent, "12");
  });

  it("stops at ten bugs a run", async (test) => {
    test.after(() => mock.restoreAll());
    bugEndpoint([]);

    const tool = toolOn();

    for (let n = 1; n <= 10; n++) {
      assert.equal((await tool.handler({ ...input, title: `Bug ${n}` })).isError, undefined);
    }

    const refused = await tool.handler({ ...input, title: "Bug 11" });

    assert.equal(refused.isError, true);
    assert.match(refused.text, /at most 10 bugs per run/);
  });

  it("counts the reports a continued run takes again, whose draft wasn't saved", async (test) => {
    const sent: Record<string, unknown>[] = [];

    test.after(() => mock.restoreAll());
    bugEndpoint(sent);

    const tool = toolOn();
    const past = Array.from({ length: 10 }, (_entry, n) => ({ callId: `c${n}`, name: "bug_report", input: { ...input, title: `Bug ${n}` }, output: "Reported", isError: false }));

    await replayDraft({ toolCalls: async () => past } as unknown as ConversationStore, "conversation-1", [tool], { withDrafts: true });

    assert.equal(sent.length, 10);
    assert.match((await tool.handler({ ...input, title: "Bug 11" })).text, /at most 10 bugs per run/);
  });

  it("answers with an error when PowerLoom refuses the bug", async (test) => {
    test.after(() => mock.restoreAll());
    mock.method(globalThis, "fetch", async () => new Response(JSON.stringify({ detail: "A title of 1 to 240 characters is required." }), { status: 400, headers: { "content-type": "application/problem+json" } }));

    const result = await toolOn().handler(input);

    assert.equal(result.isError, true);
    assert.match(result.text, /refused the bug "Header row missing": A title of 1 to 240/);
  });

  it("is a task for a person titled [BUG] under the task, inside its flow execution, when the task has no PBI, and never twice", async (test) => {
    const sentItems: { title: string; kind: string; assignee: string; parentId: string; flowExecutionId: string | null; pbiId: number | null; vault: string | null; data: Record<string, unknown> }[] = [];

    test.after(() => mock.restoreAll());
    mock.method(globalThis, "fetch", async (request: Request) => {
      const body = (await request.json()) as { outputs: { payload: { items: typeof sentItems } }[] };

      assert.match(new URL(request.url).pathname, /^\/api\/runs\/5\/outputs$/, "the bug endpoint must not be called");
      sentItems.push(...body.outputs[0].payload.items);

      return new Response(JSON.stringify({ replayed: false, results: [{ ids: ["HT-001"], created: [true] }], lines: ["HT-001"] }), { status: 200, headers: { "content-type": "application/json" } });
    });

    const result = await toolOn({ task: plainTask }).handler(input);
    const replay = await toolOn({ task: plainTask }, fakeDb([{ id: "HT-001" }]).db).handler(input);

    assert.equal(result.text, "Reported as HT-001. Cite it in your result.");
    assert.deepEqual([sentItems[0].kind, sentItems[0].assignee, sentItems[0].title, sentItems[0].parentId, sentItems[0].pbiId, sentItems[0].vault], ["human", "human", "[BUG] Header row missing", "TT-001", null, "work"]);
    assert.deepEqual([sentItems[0].flowExecutionId, sentItems[0].data.flowNodeId], ["FX-001", "test"]);
    assert.equal(sentItems.length, 1);
    assert.equal(replay.text, "Reported as HT-001. Cite it in your result.");
  });
});
