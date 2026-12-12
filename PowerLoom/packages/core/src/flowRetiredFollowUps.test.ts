import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { it } from "node:test";
import type { PowerLoomDb } from "@powerloom/db";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import { readFlowExecution, readFlowExecutions } from "./flows";

const databaseUrl = process.env.POWERLOOM_ACCESS_TEST_DATABASE_URL;
const DEFINITION = JSON.stringify({ nodes: [{ id: "refine", type: "agent", agent: "refiner", kind: "refinement", title: "{kind}", position: { x: 0, y: 0 } }], edges: [] });

// FX-236 (2026-12-07): the agent's own refinement follow-up that the execution cancelled when it started is listed on the execution's page, not in a list of executions.
it("lists the follow-ups an execution replaced on its own page, and not the ones it didn't or a person deleted", { skip: !databaseUrl }, async () => {
  const target = new URL(databaseUrl!);
  assert.equal(target.hostname, "127.0.0.1");
  assert.equal(target.pathname, "/synthetic_access");
  const namespace = `retiredfollowups_${randomUUID().replaceAll("-", "")}`;
  const admin = new Pool({ connectionString: databaseUrl });
  const pool = new Pool({ connectionString: databaseUrl, options: `-c search_path=${namespace}` });

  try {
    await admin.query(`create schema ${namespace}`);
    await createTablesAsync(pool);
    await pool.query(`insert into local_item(id, kind, status, assignee, data, flow_execution_id, pbi_id, title) values
      ('RT-7-001', 'refinement', 'done', 'agent:refiner', '{"flowNodeId":"refine","key":"FX-1:refine"}', 'FX-1', 7, 'Refine the PBI'),
      ('RT-7-002', 'refinement', 'cancelled', 'agent:refiner', '{"retiredBy":"FX-1","createdBy":"agent"}', null, 7, 'Refine with the answers'),
      ('RT-7-003', 'refinement', 'deleted', 'agent:refiner', '{"retiredBy":"FX-1","createdBy":"agent"}', null, 7, 'Deleted by a person'),
      ('RT-7-004', 'refinement', 'cancelled', 'agent:refiner', '{"retiredBy":"FX-2","createdBy":"agent"}', null, 7, 'Replaced by another execution'),
      ('RT-7-005', 'refinement', 'open', 'agent:refiner', '{"createdBy":"user"}', null, 7, 'A person made this')`);
    await pool.query(`insert into flow_execution(id, flow_id, flow_version, definition, vault, target_kind, pbi_id, item_id, status) values ('FX-1', 'FL-1', 1, '${DEFINITION}', 'work', 'task', 7, 'RT-7-001', 'running')`);
    const db = drizzle(pool) as unknown as PowerLoomDb;

    const execution = await readFlowExecution(db, "FX-1", "work");
    const listed = await readFlowExecutions(db, "work");

    assert.deepEqual(execution?.retiredFollowUps, [{ id: "RT-7-002", title: "Refine with the answers" }]);
    assert.deepEqual(listed.map((row) => row.retiredFollowUps), [[]]);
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
