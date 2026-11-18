import assert from "node:assert/strict";
import { describe, it, mock } from "node:test";
import type { localItem, PowerLoomDb } from "@powerloom/db";
import { PgDialect } from "drizzle-orm/pg-core";
import { ReadLog } from "../evidence/ReadLog";
import type { TaskContext } from "../models/TaskContext";
import { createReportBugTools, REPORT_BUG_TOOL, REPORT_BUGS_INTEGRATION } from "./reportBugTool";

type ItemRow = typeof localItem.$inferSelect;

const pbiTask = { id: "TT-7-001", kind: "test", vault: "personal", pbiId: 7, data: {} } as unknown as ItemRow;
const plainTask = { id: "TT-001", kind: "test", vault: "personal", pbiId: null, flowExecutionId: "FX-001", data: { flowNodeId: "test" } } as unknown as ItemRow;
const evidence = [{ source: "S0", ref: "the export task", note: "AC 1 expects a header row" }];
const input = { title: "Header row missing", description_md: "1. Open Orders\n2. Click Export\n**Expected:** a header row\n**Actual:** none", priority: 2, evidence };
const log = () => new ReadLog("AC 1 expects a header row");

function contextOn(db: PowerLoomDb, granted = true): TaskContext {
  return { agent: { id: "autotest", capabilities: { integrations: { [REPORT_BUGS_INTEGRATION]: granted } } }, deps: { db, powerloomUrl: "http://powerloom:8080" } } as unknown as TaskContext;
}

function toolOn(db: PowerLoomDb, task: ItemRow = pbiTask, runId = 5, granted = true) {
  return createReportBugTools(contextOn(db, granted), task, runId, log())[0];
}

function fakeDb(existing: { id: string }[] = []) {
  const dialect = new PgDialect();
  const saved: (typeof localItem.$inferInsert)[] = [];
  const db = {
    select: () => ({ from: () => ({ where: async () => existing }) }),
    execute: async (query: Parameters<PgDialect["sqlToQuery"]>[0]) => ({ rows: [{ id: `${dialect.sqlToQuery(query).params[0]}001` }] }),
    insert: () => ({ values: async (value: never) => { saved.push(value); } }),
  } as unknown as PowerLoomDb;

  return { db, saved };
}

function bugEndpoint(sent: Record<string, unknown>[]) {
  return mock.method(globalThis, "fetch", async (_url: string, options: RequestInit) => {
    sent.push(JSON.parse(options.body as string));

    return new Response(JSON.stringify({ adoId: 40001 + sent.length - 1, parentId: 7 }));
  });
}

describe("report_bug", () => {
  it("is offered only where the Config grants it", () => {
    assert.deepEqual(createReportBugTools(contextOn(fakeDb().db, false), pbiTask, 5, log()), []);
    assert.deepEqual(createReportBugTools(contextOn(fakeDb().db), pbiTask, 5, log()).map((tool) => tool.name), [REPORT_BUG_TOOL]);
  });

  it("posts the bug to PowerLoom's bug endpoint under the task's PBI with the task and the run, and answers with its id", async () => {
    const sent: Record<string, unknown>[] = [];
    const fetcher = bugEndpoint(sent);

    try {
      const result = await toolOn(fakeDb().db).handler(input);
      const again = await toolOn(fakeDb().db, pbiTask, 6).handler(input);

      assert.match(result.text, /^Reported as PBI-40001\./);
      assert.deepEqual([sent[0].parent, sent[0].title, sent[0].actor, sent[0].reportingTaskId, sent[0].reportingRunId, sent[0].priority], ["7", "Header row missing", "agent:autotest", "TT-7-001", 5, 2]);
      assert.match(String(sent[0].descriptionMd), /\*\*Actual:\*\* none/);
      assert.match(String(sent[0].descriptionMd), /\*\*Evidence\*\*\n- the export task: AC 1 expects a header row/);
      // The same report from a retried run is the same request identity, so PowerLoom returns the bug it made.
      assert.equal(sent[1].clientRequestId, sent[0].clientRequestId);
      assert.match(again.text, /PBI-4000/);
    } finally {
      fetcher.mock.restore();
    }
  });

  it("refuses evidence the run never read and reports nothing", async () => {
    const sent: Record<string, unknown>[] = [];
    const fetcher = bugEndpoint(sent);

    try {
      const result = await toolOn(fakeDb().db).handler({ ...input, evidence: [{ ...evidence[0], source: "S5" }] });

      assert.equal(result.isError, true);
      assert.deepEqual(sent, []);
    } finally {
      fetcher.mock.restore();
    }
  });

  it("makes another request identity when the priority changes", async () => {
    const sent: Record<string, unknown>[] = [];
    const fetcher = bugEndpoint(sent);

    try {
      await toolOn(fakeDb().db).handler(input);
      await toolOn(fakeDb().db).handler({ ...input, priority: 1 });

      assert.notEqual(sent[1].clientRequestId, sent[0].clientRequestId);
    } finally {
      fetcher.mock.restore();
    }
  });

  it("takes a parent given by the agent over the task's PBI", async () => {
    const sent: Record<string, unknown>[] = [];
    const fetcher = bugEndpoint(sent);

    try {
      await toolOn(fakeDb().db).handler({ ...input, parent: "12" });

      assert.equal(sent[0].parent, "12");
    } finally {
      fetcher.mock.restore();
    }
  });

  it("stops at ten bugs a run", async () => {
    const fetcher = bugEndpoint([]);

    try {
      const tool = toolOn(fakeDb().db);

      for (let n = 1; n <= 10; n++) {
        assert.equal((await tool.handler({ ...input, title: `Bug ${n}` })).isError, undefined);
      }

      assert.equal((await tool.handler({ ...input, title: "Bug 11" })).isError, true);
    } finally {
      fetcher.mock.restore();
    }
  });

  it("fails the call when PowerLoom refuses the bug", async () => {
    const fetcher = mock.method(globalThis, "fetch", async () => new Response("A title of 1 to 240 characters is required.", { status: 400 }));

    try {
      await assert.rejects(() => toolOn(fakeDb().db).handler(input), /refused the bug/);
    } finally {
      fetcher.mock.restore();
    }
  });

  it("is a task for a person titled [BUG] under the task, inside its flow execution, when the task has no PBI, and never twice", async () => {
    const sentItems: { title: string; kind: string; assignee: string; parentId: string; flowExecutionId: string | null; pbiId: number | null; vault: string | null; data: Record<string, unknown> }[] = [];
    const fetcher = mock.method(globalThis, "fetch", async (request: Request) => {
      const body = (await request.json()) as { outputs: { kind: string; payload: { items: typeof sentItems } }[] };

      assert.match(new URL(request.url).pathname, /^\/api\/runs\/\d+\/outputs$/, "the bug endpoint must not be called");
      sentItems.push(...body.outputs[0].payload.items);

      return new Response(JSON.stringify({ replayed: false, results: [{ ids: ["HT-001"], created: [true] }], lines: ["HT-001"] }), { status: 200, headers: { "content-type": "application/json" } });
    });

    try {
      const { db } = fakeDb();
      const result = await toolOn(db, plainTask).handler(input);
      const replay = await toolOn(fakeDb([{ id: "HT-001" }]).db, plainTask).handler(input);

      assert.match(result.text, /^Reported as HT-001\./);
      assert.deepEqual([sentItems[0].kind, sentItems[0].assignee, sentItems[0].title, sentItems[0].parentId, sentItems[0].pbiId, sentItems[0].vault], ["human", "human", "[BUG] Header row missing", "TT-001", null, "personal"]);
      assert.deepEqual([sentItems[0].flowExecutionId, sentItems[0].data.flowNodeId], ["FX-001", "test"]);
      assert.equal(sentItems.length, 1);
      assert.match(replay.text, /^Reported as HT-001\./);
    } finally {
      fetcher.mock.restore();
    }
  });
});
