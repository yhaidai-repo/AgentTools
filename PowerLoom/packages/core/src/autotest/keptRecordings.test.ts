import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { describe, it } from "node:test";
import type { PowerLoomDb, localItem } from "@powerloom/db";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import type { CaseResult } from "../models/autotest/CaseResult";
import { withKeptRecordings } from "./keptRecordings";

type ItemRow = typeof localItem.$inferSelect;

const databaseUrl = process.env.POWERLOOM_ACCESS_TEST_DATABASE_URL;
const RUN_8100 = ["/recordings/powerloom-run-8100/login/video-1.webm", "/recordings/powerloom-run-8100/login/shots/after.png"];
const RUN_8200 = ["/recordings/powerloom-run-8200/login/video-1.webm"];
const RUN_8238 = ["/recordings/powerloom-run-8238/export/video-1.webm"];

function result(title: string, artifacts: string[]): CaseResult {
  return { case: title, criterion: "AC", verdict: "pass", observed: "ok", artifacts, bug: null };
}

function reportRow(id: string, createdAt: string, results: CaseResult[], overrides: Partial<ItemRow> = {}): ItemRow {
  return { id, parentId: "TT-1", kind: "test-report", status: "final", data: { report: { results } }, createdAt: new Date(createdAt), ...overrides } as unknown as ItemRow;
}

async function insert(pool: Pool, row: ItemRow): Promise<void> {
  await pool.query("insert into local_item(id, parent_id, kind, status, data, created_at) values ($1, $2, $3, $4, $5, $6)", [row.id, row.parentId, row.kind, row.status, JSON.stringify(row.data), row.createdAt]);
}

async function withSchema(run: (db: PowerLoomDb, pool: Pool) => Promise<void>): Promise<void> {
  const target = new URL(databaseUrl!);
  assert.equal(target.hostname, "127.0.0.1");
  const namespace = `kept_${randomUUID().replaceAll("-", "")}`;
  const admin = new Pool({ connectionString: databaseUrl });
  const pool = new Pool({ connectionString: databaseUrl, options: `-c search_path=${namespace}` });

  try {
    await admin.query(`create schema ${namespace}`);
    await pool.query("create table local_item(id text primary key, parent_id text, kind text not null, status text not null, data jsonb, created_at timestamptz not null)");
    await run(drizzle(pool) as unknown as PowerLoomDb, pool);
  } finally {
    await pool.end();
    await admin.query(`drop schema if exists ${namespace} cascade`).finally(() => admin.end());
  }
}

// A database that counts what it is asked: the rows that need no earlier report must not reach it.
function countingDb(): { db: PowerLoomDb; calls: () => number } {
  let calls = 0;
  const db = { execute: async () => { calls += 1; return { rows: [] }; } } as unknown as PowerLoomDb;

  return { db, calls: () => calls };
}

describe("withKeptRecordings without a database", () => {
  it("asks nothing for a report whose results all have recordings", async () => {
    const { db, calls } = countingDb();
    const row = reportRow("TR-5", "2026-12-12T10:00:00Z", [result("Login", RUN_8238), result("Export", RUN_8238)]);

    assert.equal(await withKeptRecordings(db, row), row);
    assert.equal(calls(), 0);
  });

  it("asks nothing for an item that is no report, a report without data.report or one without a task", async () => {
    const { db, calls } = countingDb();
    const rows = [
      reportRow("RR-1", "2026-12-12T10:00:00Z", [result("Login", [])], { kind: "research-result" }),
      reportRow("TR-5", "2026-12-12T10:00:00Z", [], { data: { goal: "old report" } }),
      reportRow("TR-6", "2026-12-12T10:00:00Z", [result("Login", [])], { parentId: null }),
    ];

    for (const row of rows) {
      assert.equal(await withKeptRecordings(db, row), row);
    }

    assert.equal(calls(), 0);
  });

  it("leaves a result as it is when no earlier report has recordings for its case", async () => {
    const { db, calls } = countingDb();
    const row = reportRow("TR-5", "2026-12-12T10:00:00Z", [result("Login", [])]);

    assert.equal(await withKeptRecordings(db, row), row);
    assert.equal(calls(), 1);
  });
});

describe("withKeptRecordings against a database", { skip: !databaseUrl }, () => {
  it("fills a kept case from the newest earlier report that has its files, leaves the case that has its own and ignores a deleted report (TR-39657-004/005)", async () => {
    await withSchema(async (db, pool) => {
      await insert(pool, reportRow("TR-3", "2026-12-08T10:00:00Z", [result("Login", ["/recordings/powerloom-run-8000/login/old.webm"])]));
      await insert(pool, reportRow("TR-4", "2026-12-10T10:00:00Z", [result("Login", RUN_8100), result("Export", [])]));
      await insert(pool, reportRow("TR-4b", "2026-12-11T10:00:00Z", [result("Login", RUN_8200)], { status: "deleted" }));
      await insert(pool, reportRow("TR-6", "2026-12-13T10:00:00Z", [result("Login", ["/recordings/powerloom-run-9000/login/later.webm"])]));
      await insert(pool, reportRow("OTHER", "2026-12-09T10:00:00Z", [result("Export", ["/recordings/powerloom-run-7000/x/v.webm"])], { parentId: "TT-2" }));

      const kept = reportRow("TR-5", "2026-12-12T10:00:00Z", [result("Login", []), result("Export", RUN_8238)]);
      const filled = await withKeptRecordings(db, kept);
      const results = (filled.data as { report: { results: CaseResult[] } }).report.results;

      assert.deepEqual(results.map((entry) => entry.artifacts), [RUN_8100, RUN_8238]);
      assert.deepEqual((kept.data as { report: { results: CaseResult[] } }).report.results[0].artifacts, []);
    });
  });

  it("leaves a case no earlier report has files for as it was", async () => {
    await withSchema(async (db, pool) => {
      await insert(pool, reportRow("TR-4", "2026-12-10T10:00:00Z", [result("Login", [])]));

      const kept = reportRow("TR-5", "2026-12-12T10:00:00Z", [result("Login", [])]);

      assert.equal(await withKeptRecordings(db, kept), kept);
    });
  });
});
