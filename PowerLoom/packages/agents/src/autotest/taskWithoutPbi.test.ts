import assert from "node:assert/strict";
import { describe, it, mock } from "node:test";
import { localItem, workItem, type PowerLoomDb } from "@powerloom/db";
import { PgDialect } from "drizzle-orm/pg-core";
import { ReadLog } from "../evidence/ReadLog";
import { fakePowerLoom } from "../outputs/fakePowerLoom";
import type { TaskContext } from "../models/TaskContext";
import { noRepos } from "../repos/openRepos";
import { AutotestWriter } from "./AutotestWriter";
import { commitTestReport } from "./commitTestReport";
import type { TestReport } from "./models/TestReport";

type ItemRow = typeof localItem.$inferSelect;

const task = { id: "TT-001", kind: "test", title: "Test the export", body: "Export the orders as CSV", vault: "personal", pbiId: null, data: { goal: "A CSV with one row per order", createdBy: "user", doneWhen: "A CSV with one row per order", flowExecutionId: "FX-001", flowNodeId: "test" } } as unknown as ItemRow;

const report: TestReport = {
  goal: "Prove the export", status: "complete", summary: "AC 1 failed, see HT-001.",
  analysis: [], cases: [], services: [], results: [], adoEdits: [], nextReason: "Done.",
};

function fixture() {
  const dialect = new PgDialect();
  const saved: (typeof localItem.$inferInsert)[] = [];
  const stems: unknown[] = [];
  const db = {
    execute: async (query: Parameters<PgDialect["sqlToQuery"]>[0]) => {
      const stem = dialect.sqlToQuery(query).params[0];

      stems.push(stem);

      return { rows: [{ id: `${stem}001` }] };
    },
    insert: () => ({ values: async (value: never) => { saved.push(value); } }),
    update: () => ({ set: () => ({ where: async () => undefined }) }),
  } as unknown as PowerLoomDb;

  return { db, saved, stems };
}

function writerOn(db: PowerLoomDb): AutotestWriter {
  const select = (table: unknown) => ({ where: () => (table === workItem ? [] : { orderBy: () => ({ limit: async () => [] }) }) });
  const reading = { ...db, select: () => ({ from: select }) } as unknown as PowerLoomDb;

  return new AutotestWriter({ deps: { db: reading, vaultRoot: "unused", docsRoot: "unused", docsVaultName: "personal" }, agent: { options: {}, capabilities: {} } } as unknown as TaskContext);
}

describe("the test report of a task without a PBI", () => {
  it("is numbered across the app and lives in the task's vault, without calling the bug endpoint", async () => {
    const { db, saved, stems } = fixture();
    const { steps, fetcher } = fakePowerLoom({ results: [{ ids: ["TR-001"], created: [true] }] });

    await commitTestReport({ db, powerloomUrl: "http://unused" }, task, null, 5, { report }, { tasks: [], taskIds: [] }, { commits: {}, docsRead: [], docsVault: "personal" }, undefined, fetcher);

    const sent = (steps[0].outputs[0].payload as { items: { prefix: string; kind: string; pbiId: number | null; vault: string | null; parentId: string; body: string }[] }).items[0];

    assert.deepEqual(stems, []);
    assert.deepEqual(saved, []);
    assert.deepEqual([sent.prefix, sent.kind, sent.pbiId, sent.vault, sent.parentId], ["TR", "test-report", null, "personal", "TT-001"]);
    assert.match(sent.body, /AC 1 failed, see HT-001\./);
  });
});

describe("AutotestWriter on a task without a PBI", () => {
  it("opens with the task and does not look for a PBI", async () => {
    const { db } = fixture();

    const [message] = await writerOn(db).contextBlocks(task, { runId: 5, repos: noRepos(), session: null as never });

    assert.match(message, /^Test this task: analyse what it asks against the test cases you can read, write your own cases for the rest/);
    assert.match(message, /Id: TT-001/);
    assert.doesNotMatch(message, /criteria/);
    assert.doesNotMatch(message, /read_test_cases|Refine this PBI|PBI-/);
  });

  it("still needs the PBI of a task that names one", async () => {
    const { db } = fixture();

    await assert.rejects(writerOn(db).contextBlocks({ ...task, pbiId: 36973 }, { runId: 5, repos: noRepos(), session: null as never }), /PBI-36973 of TT-001 isn't in PowerLoom/);
  });

  it("offers write_test_report; bug_report is the shared tool of the Config's grant", () => {
    const { db } = fixture();

    assert.deepEqual(writerOn(db).tools(new ReadLog("S0")).map((tool) => tool.name), ["write_test_report"]);
  });
});
