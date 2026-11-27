import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { it } from "node:test";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import type { PowerLoomDb } from "@powerloom/db";
import { loadOpenFixTasks } from "./openFixTask";

const databaseUrl = process.env.POWERLOOM_ACCESS_TEST_DATABASE_URL;

const note = (prId: number, comments: string) => `Fix the open review comments of PR ${prId}.\n\n<!-- review-fix pr=${prId} comments=${comments} -->`;

it("finds the review's open fix tasks, oldest first, by the PR in their note, and no other task", { skip: !databaseUrl }, async () => {
  const target = new URL(databaseUrl!);
  assert.equal(target.hostname, "127.0.0.1");
  assert.equal(target.pathname, "/synthetic_access");
  const namespace = `openfixtask_${randomUUID().replaceAll("-", "")}`;
  const admin = new Pool({ connectionString: databaseUrl });
  const pool = new Pool({ connectionString: databaseUrl, options: `-c search_path=${namespace}` });

  try {
    await admin.query(`create schema ${namespace}`);
    await pool.query("create table local_item(id text primary key, priority smallint, kind text not null, pbi_id integer, title text not null, status text not null, vault text not null, body text, created_at timestamptz not null default now())");

    const insert = "insert into local_item(id, kind, pbi_id, title, status, vault, body, created_at) values ($1, $2, 7, $3, $4, $5, $6, $7::timestamptz)";
    const rows: [string, string, string, string, string, string, string][] = [
      ["XT-7-002", "fix", "newer open fix of PR 42", "open", "v", note(42, "RC-1"), "2026-11-02"],
      ["XT-7-001", "fix", "older fix of PR 42, running", "in-progress", "v", note(42, "RC-2"), "2026-11-01"],
      ["XT-7-003", "fix", "fix of PR 420", "open", "v", note(420, "RC-3"), "2026-11-01"],
      ["XT-7-004", "fix", "finished fix of PR 43", "done", "v", note(43, "RC-4"), "2026-11-01"],
      ["XT-7-005", "fix", "fix of PR 44 in another vault", "open", "w", note(44, "RC-5"), "2026-11-01"],
      ["XT-7-006", "implement", "implement task quoting a marker", "open", "v", note(45, "RC-6"), "2026-11-01"],
      ["XT-7-007", "fix", "blocked fix of PR 46", "blocked", "v", note(46, "RC-7"), "2026-11-01"],
    ];

    for (const row of rows) {
      await pool.query(insert, [row[0], row[1], row[2], row[3], row[4], row[5], row[6]]);
    }

    const db = drizzle(pool) as unknown as PowerLoomDb;

    assert.deepEqual(await loadOpenFixTasks(db, "v", 42), [
      { id: "XT-7-001", pbiId: 7, title: "older fix of PR 42, running", status: "in-progress", entryIds: ["RC-2"] },
      { id: "XT-7-002", pbiId: 7, title: "newer open fix of PR 42", status: "open", entryIds: ["RC-1"] },
    ]);
    assert.deepEqual((await loadOpenFixTasks(db, "v", 420)).map((task) => task.id), ["XT-7-003"]);
    assert.deepEqual(await loadOpenFixTasks(db, "v", 43), []);
    assert.deepEqual(await loadOpenFixTasks(db, "v", 44), []);
    assert.deepEqual(await loadOpenFixTasks(db, "v", 45), []);
    assert.deepEqual(await loadOpenFixTasks(db, "v", 4), []);
    assert.deepEqual((await loadOpenFixTasks(db, "v", 46)).map((task) => task.status), ["blocked"]);
  } finally {
    await pool.end();
    await admin.query(`drop schema if exists ${namespace} cascade`).finally(() => admin.end());
  }
});
