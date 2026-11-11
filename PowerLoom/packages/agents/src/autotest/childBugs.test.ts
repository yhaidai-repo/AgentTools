import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { it } from "node:test";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import type { PowerLoomDb } from "@powerloom/db";
import { loadChildBugs } from "./childBugs";

const databaseUrl = process.env.POWERLOOM_ACCESS_TEST_DATABASE_URL;

it("retests QA's [BUG] Tasks and the bugs reported in PowerLoom, but not a withdrawn bug or a task that is no bug", { skip: !databaseUrl }, async () => {
  const target = new URL(databaseUrl!);
  assert.equal(target.hostname, "127.0.0.1");
  assert.equal(target.pathname, "/synthetic_access");
  const namespace = `childbugs_${randomUUID().replaceAll("-", "")}`;
  const admin = new Pool({ connectionString: databaseUrl });
  const pool = new Pool({ connectionString: databaseUrl, options: `-c search_path=${namespace}` });

  try {
    await admin.query(`create schema ${namespace}`);
    await pool.query("create table work_item(ado_id integer primary key, parent_id integer, type text not null, title text not null, ado_state text not null, description_md text)");
    await pool.query("create table bug(work_item_id integer primary key)");
    await pool.query(`insert into work_item(ado_id, parent_id, type, title, ado_state, description_md) values
      (1, null, 'Product Backlog Item', 'The PBI', 'Committed', null),
      (2, 1, 'Task', '[BUG] QA found it', 'New', 'qa steps'),
      (3, 1, 'Bug', 'Reported in PowerLoom', 'New', 'reported steps'),
      (4, 1, 'Bug', 'Withdrawn in PowerLoom', 'Removed', null),
      (5, 1, 'Task', 'Write the code', 'New', null),
      (6, 1, 'Task', '[BUG] Withdrawn by QA', 'Removed', null)`);
    await pool.query("insert into bug(work_item_id) values (2), (3), (4), (6)");

    const bugs = await loadChildBugs(drizzle(pool) as unknown as PowerLoomDb, 1);

    assert.deepEqual(bugs.map((bug) => bug.adoId), [2, 3]);
    assert.deepEqual(bugs.map((bug) => bug.steps), ["qa steps", "reported steps"]);
  } finally {
    await pool.end();
    await admin.query(`drop schema if exists ${namespace} cascade`).finally(() => admin.end());
  }
});
