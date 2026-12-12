import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { it } from "node:test";
import { type PowerLoomDb } from "@powerloom/db";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import { loadBacklogRows, loadChangedAt } from "./backlogRows";

const databaseUrl = process.env.POWERLOOM_ACCESS_TEST_DATABASE_URL;

async function createTables(pool: Pool): Promise<void> {
  await pool.query(`create table work_item(ado_id integer primary key, parent_id integer, title text not null, type text not null, source text not null, ado_state text not null,
    pipeline_status text not null, iteration_path text, assigned_to text, priority integer, vault text not null, ado_changed_at timestamptz, created_at timestamptz not null, synced_at timestamptz)`);
  await pool.query("create table bug(work_item_id integer primary key, source text not null)");
  await pool.query("create table local_item(id text primary key, pbi_id integer, vault text not null, kind text not null, status text not null, assignee text not null, updated_at timestamptz not null, flow_execution_id text)");
  await pool.query("create table status_history(id serial primary key, entity_kind text not null, entity_id text not null, at timestamptz not null)");
  await pool.query("create table flow_execution(id text primary key, status text not null)");
}

async function seed(pool: Pool): Promise<void> {
  await pool.query("insert into flow_execution(id, status) values ('FX-2', 'running'), ('FX-10', 'running'), ('FX-1', 'done'), ('FX-9', 'running')");
  await pool.query(`insert into work_item(ado_id, parent_id, title, type, source, ado_state, pipeline_status, vault, ado_changed_at, created_at) values
    (1, null, 'One', 'Product Backlog Item', 'ado', 'Active', 'new', 'v', '2026-01-01T00:00:00Z', '2025-12-01T00:00:00Z'),
    (2, null, 'Two', 'Product Backlog Item', 'ado', 'Active', 'new', 'v', null, '2026-02-01T00:00:00Z'),
    (3, null, 'Other vault', 'Product Backlog Item', 'ado', 'Active', 'new', 'other', '2026-01-01T00:00:00Z', '2026-01-01T00:00:00Z'),
    (4, 1, 'Bug', 'Bug', 'local', 'Active', 'new', 'v', null, '2026-02-15T00:00:00Z')`);
  await pool.query("insert into bug(work_item_id, source) values (4, 'internal')");
  await pool.query(`insert into local_item(id, pbi_id, vault, kind, status, assignee, updated_at, flow_execution_id) values
    ('I-1', 1, 'v', 'question', 'open', 'human', '2026-03-01T00:00:00Z', null),
    ('I-2', 1, 'v', 'human', 'in-progress', 'human', '2026-03-02T00:00:00Z', null),
    ('I-3', 1, 'v', 'finding', 'open', 'human', '2026-03-03T00:00:00Z', null),
    ('I-4', 1, 'v', 'planning', 'open', 'agent:planning', '2026-03-04T00:00:00Z', 'FX-10'),
    ('I-5', 1, 'v', 'human', 'done', 'human', '2026-04-01T00:00:00Z', 'FX-2'),
    ('I-6', 1, 'v', 'planning', 'deleted', 'agent:planning', '2026-03-05T00:00:00Z', 'FX-9'),
    ('I-7', 1, 'v', 'planning', 'done', 'agent:planning', '2026-03-06T00:00:00Z', 'FX-1'),
    ('I-8', 3, 'other', 'question', 'open', 'human', '2026-06-01T00:00:00Z', 'FX-2')`);
  await pool.query("insert into status_history(entity_kind, entity_id, at) values ('pbi', '2', '2026-05-01T00:00:00Z'), ('pbi', '3', '2026-07-01T00:00:00Z'), ('task', '1', '2026-08-01T00:00:00Z')");
}

it("loads the vault's PBIs with what waits on the user, the running executions and the latest change from grouped joins, as the per-row subqueries gave them", { skip: !databaseUrl }, async () => {
  const target = new URL(databaseUrl!);
  assert.equal(target.hostname, "127.0.0.1");
  assert.equal(target.pathname, "/synthetic_access");
  const namespace = `backlog_${randomUUID().replaceAll("-", "")}`;
  const admin = new Pool({ connectionString: databaseUrl });
  const pool = new Pool({ connectionString: databaseUrl, options: `-c search_path=${namespace}` });

  try {
    await admin.query(`create schema ${namespace}`);
    await createTables(pool);
    await seed(pool);
    const db = drizzle(pool) as unknown as PowerLoomDb;

    const rows = await loadBacklogRows(db, "v", { flowExecutions: true });
    const withoutExecutions = await loadBacklogRows(db, "v");
    const byId = new Map(rows.map((row) => [row.adoId, row]));

    assert.deepEqual([...byId.keys()].sort(), [1, 2, 4]);
    assert.deepEqual([byId.get(1)!.openForYou, byId.get(1)!.findingsToReview, byId.get(1)!.flowExecutions], [2, 1, ["FX-2", "FX-10"]]);
    assert.deepEqual([byId.get(2)!.openForYou, byId.get(2)!.findingsToReview, byId.get(2)!.flowExecutions], [0, 0, []]);
    assert.equal(byId.get(4)!.bugSource, "internal");
    assert.equal(byId.get(1)!.bugSource, null);
    assert.deepEqual(withoutExecutions.map((row) => row.flowExecutions), [[], [], []]);

    for (const row of rows) {
      assert.equal(row.changedAt.getTime(), (await loadChangedAt(db, row.adoId)).getTime());
    }

    assert.equal(byId.get(1)!.changedAt.toISOString(), "2026-04-01T00:00:00.000Z");
    assert.equal(byId.get(2)!.changedAt.toISOString(), "2026-05-01T00:00:00.000Z");
    assert.equal(byId.get(4)!.changedAt.toISOString(), "2026-02-15T00:00:00.000Z");
  } finally {
    await pool.end();
    await admin.query(`drop schema if exists ${namespace} cascade`).finally(() => admin.end());
  }
});
