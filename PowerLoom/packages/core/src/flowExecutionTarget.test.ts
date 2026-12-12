import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { it } from "node:test";
import type { PowerLoomDb } from "@powerloom/db";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import { readFlowExecution, readFlowExecutions } from "./flows";

const databaseUrl = process.env.POWERLOOM_ACCESS_TEST_DATABASE_URL;
const DEFINITION = JSON.stringify({ nodes: [{ id: "refine", type: "agent", agent: "refiner", kind: "refinement", title: "{kind}", position: { x: 0, y: 0 } }], edges: [] });

// An execution names the PBI it runs for and the titles of that PBI and its target task from its own query. One started on a task before
// the API kept the task's PBI has none of its own and finds it through the task.
it("reads the PBI of an execution, its own or else its target task's, with the PBI's and the task's titles", { skip: !databaseUrl }, async () => {
  const target = new URL(databaseUrl!);
  assert.equal(target.hostname, "127.0.0.1");
  assert.equal(target.pathname, "/synthetic_access");
  const namespace = `exectarget_${randomUUID().replaceAll("-", "")}`;
  const admin = new Pool({ connectionString: databaseUrl });
  const pool = new Pool({ connectionString: databaseUrl, options: `-c search_path=${namespace}` });

  try {
    await admin.query(`create schema ${namespace}`);
    await createTablesAsync(pool);
    await pool.query("insert into work_item(ado_id, title) values (38736, 'Invoice export'), (38737, 'Saved on the execution')");
    await pool.query(`insert into local_item(id, kind, status, pbi_id, title) values
      ('RT-38736-001', 'research', 'done', 38736, 'Refine the PBI'),
      ('RT-LOOSE-001', 'research', 'done', null, 'Look into the export'),
      ('RT-38737-001', 'research', 'done', 38737, 'Plan it')`);
    await pool.query(`insert into flow_execution(id, flow_id, flow_version, definition, vault, target_kind, pbi_id, item_id, status) values
      ('FX-1', 'FL-1', 1, '${DEFINITION}', 'work', 'task', null, 'RT-38736-001', 'done'),
      ('FX-2', 'FL-1', 1, '${DEFINITION}', 'work', 'task', null, 'RT-LOOSE-001', 'done'),
      ('FX-3', 'FL-1', 1, '${DEFINITION}', 'work', 'task', 38737, 'RT-38737-001', 'running')`);

    const db = drizzle(pool) as unknown as PowerLoomDb;

    const old = await readFlowExecution(db, "FX-1", "work");
    const loose = await readFlowExecution(db, "FX-2", "work");
    const listed = await readFlowExecutions(db, "work");

    assert.deepEqual([old?.pbiId, old?.pbiTitle, old?.targetTitle], [38736, "Invoice export", "Refine the PBI"]);
    assert.deepEqual([loose?.pbiId, loose?.pbiTitle, loose?.targetTitle], [null, null, "Look into the export"]);
    assert.deepEqual(listed.map((execution) => [execution.id, execution.pbiId, execution.pbiTitle]).sort(), [["FX-1", 38736, "Invoice export"], ["FX-2", null, null], ["FX-3", 38737, "Saved on the execution"]]);
  } finally {
    await pool.end();
    await admin.query(`drop schema if exists ${namespace} cascade`);
    await admin.end();
  }
});

async function createTablesAsync(pool: Pool): Promise<void> {
  await pool.query("create table work_item(ado_id integer primary key, title text not null)");
  await pool.query("create table local_item(id text primary key, kind text not null, status text not null, assignee text, parent_id text, data jsonb, attempts integer not null default 0, held_by jsonb not null default '[]', flow_execution_id text, pbi_id integer, title text not null, created_at timestamptz not null default now(), updated_at timestamptz not null default now())");
  await pool.query("create table agent_run(id integer primary key, item_id text, outcome text, started_at timestamptz, ended_at timestamptz)");
  await pool.query(`create table flow_execution(id text primary key, flow_id text not null, flow_version integer not null, definition jsonb not null, vault text not null, target_kind text not null,
    pbi_id integer, item_id text, target_pbi_id integer, target_item_id text, trigger_event_id bigint, started_over_from text, status text not null, error text,
    started_at timestamptz not null default now(), finished_at timestamptz)`);
}
