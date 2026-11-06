import assert from "node:assert/strict";
import { describe, it, mock } from "node:test";
import { localItem, workItem, type PowerLoomDb } from "@powerloom/db";
import { PgDialect } from "drizzle-orm/pg-core";
import { ReadLog } from "../evidence/ReadLog";
import type { TaskContext } from "../models/TaskContext";
import { noRepos } from "../repos/openRepos";
import { AutotestWriter } from "./AutotestWriter";
import { commitTaskBugs } from "./commitBugs";
import { commitTestReport } from "./commitTestReport";
import type { BugDraft } from "./models/BugDraft";
import type { TestReport } from "./models/TestReport";

type ItemRow = typeof localItem.$inferSelect;

const task = { id: "TT-001", kind: "test", title: "Test the export", body: "Export the orders as CSV", vault: "personal", pbiId: null, data: { goal: "A CSV with one row per order", createdBy: "user", doneWhen: "A CSV with one row per order", flowExecutionId: "FX-001", flowNodeId: "test" } } as unknown as ItemRow;

const bug: BugDraft = { title: "Header row missing", criterion: "AC 1", case: "Export orders", steps: ["Open Orders", "Click Export"], expected: "A header row", actual: "No header", evidence: [{ source: "S0", ref: "the CSV", note: "the first line" }], artifacts: [], suspectedCause: null, priority: 2 };

const report: TestReport = {
  goal: "Prove the export", status: "complete", summary: "AC 1 failed, see bug:1.",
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

  return new AutotestWriter({ deps: { db: reading, vaultRoot: "unused" } } as unknown as TaskContext);
}

describe("bugs on a task without a PBI", () => {
  it("become tasks for a person titled [BUG] under the test task, inside its flow execution", async () => {
    const { db, saved, stems } = fixture();

    const ids = await commitTaskBugs(db, task, 5, [bug]);

    assert.deepEqual(ids, ["HT-001"]);
    assert.deepEqual(stems, ["HT-"]);
    assert.deepEqual([saved[0].kind, saved[0].assignee, saved[0].title, saved[0].parentId, saved[0].pbiId, saved[0].vault], ["human", "human", "[BUG] Header row missing", "TT-001", null, "personal"]);
    assert.match(saved[0].body!, /^Found by the Autotest agent on TT-001, case "Export orders"\./);
    assert.match(saved[0].body!, /1\. Open Orders\n2\. Click Export/);
    assert.deepEqual([(saved[0].data as Record<string, unknown>).flowExecutionId, (saved[0].data as Record<string, unknown>).flowNodeId], ["FX-001", "test"]);
  });
});

describe("the test report of a task without a PBI", () => {
  it("is numbered across the app, lives in the task's vault and cites the bug tasks, without calling the bug endpoint", async () => {
    const { db, saved, stems } = fixture();
    const fetcher = mock.method(globalThis, "fetch", async () => { throw new Error("the bug endpoint must not be called"); });

    try {
      await commitTestReport({ db, powerloomUrl: "http://unused" }, task, null, 5, { report, bugs: [bug] }, { tasks: [], taskIds: [] }, { commits: {}, docsRead: [], docsVault: "personal" });
    } finally {
      fetcher.mock.restore();
    }

    const stored = saved[1];

    assert.deepEqual(stems, ["HT-", "TR-"]);
    assert.deepEqual([stored.id, stored.kind, stored.pbiId, stored.vault, stored.parentId], ["TR-001", "test-report", null, "personal", "TT-001"]);
    assert.match(stored.body!, /AC 1 failed, see HT-001\./);
    assert.deepEqual((stored.data as { bugIds: string[] }).bugIds, ["HT-001"]);
  });
});

describe("AutotestWriter on a task without a PBI", () => {
  it("opens with the task and does not look for a PBI", async () => {
    const { db } = fixture();

    const [message] = await writerOn(db).contextBlocks(task, { runId: 5, repos: noRepos(), session: null as never });

    assert.match(message, /^Test this task: analyse its acceptance criteria against the test cases you can read, write your own cases for the rest/);
    assert.match(message, /Id: TT-001/);
    assert.match(message, /Created by the user: the goal holds the acceptance criteria/);
    assert.doesNotMatch(message, /read_test_cases|Refine this PBI|PBI-/);
  });

  it("still needs the PBI of a task that names one", async () => {
    const { db } = fixture();

    await assert.rejects(writerOn(db).contextBlocks({ ...task, pbiId: 36973 }, { runId: 5, repos: noRepos(), session: null as never }), /PBI-36973 of TT-001 isn't in PowerLoom/);
  });

  it("offers report_bug", () => {
    const { db } = fixture();

    assert.deepEqual(writerOn(db).tools(new ReadLog("S0")).map((tool) => tool.name), ["write_test_report", "report_bug"]);
  });
});
