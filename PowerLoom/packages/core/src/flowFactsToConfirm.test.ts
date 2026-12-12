import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { it } from "node:test";
import type { PowerLoomDb } from "@powerloom/db";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import { readFlowExecution } from "./flows";

const databaseUrl = process.env.POWERLOOM_ACCESS_TEST_DATABASE_URL;
const DEFINITION = JSON.stringify({ nodes: [{ id: "refine", type: "agent", agent: "refiner", kind: "refinement", title: "{kind}", position: { x: 0, y: 0 } }], edges: [] });

// FX-291 and FX-235 (2026-12-07): a fact proposal of an execution needs the person's answer but is never waited for: it is listed apart, and
// the person's task its step asked is drawn on that step.
it("lists the open fact proposals of an execution apart from what it waits for, and draws the item a done step asked on that step", { skip: !databaseUrl }, async () => {
  const target = new URL(databaseUrl!);
  assert.equal(target.hostname, "127.0.0.1");
  assert.equal(target.pathname, "/synthetic_access");
  const namespace = `factstoconfirm_${randomUUID().replaceAll("-", "")}`;
  const admin = new Pool({ connectionString: databaseUrl });
  const pool = new Pool({ connectionString: databaseUrl, options: `-c search_path=${namespace} -c timezone=UTC` });

  try {
    await admin.query(`create schema ${namespace}`);
    await createTablesAsync(pool);
    await pool.query(`insert into local_item(id, kind, status, assignee, parent_id, data, flow_execution_id, pbi_id, title, updated_at) values
      ('RT-1-001', 'refinement', 'done', 'agent:refiner', null, '{"flowNodeId":"refine","key":"FX-1:refine"}', 'FX-1', 1, 'Refine the PBI', '2026-01-01 10:00'),
      ('HT-1-002', 'human', 'open', 'human', 'RT-1-001', '{}', 'FX-1', 1, 'Push the branch', '2026-01-01 10:01'),
      ('Q-1-003', 'question', 'open', 'human', 'RT-1-001', '{"fact":{"claim":"A claim"}}', 'FX-1', 1, 'Add this fact?', '2026-01-01 10:02'),
      ('Q-1-004', 'question', 'answered', 'human', 'RT-1-001', '{"fact":{"claim":"Another claim"}}', 'FX-1', 1, 'Added already', '2026-01-01 10:03'),
      ('Q-1-005', 'question', 'open', 'human', 'RT-1-001', '{"blocking":false}', 'FX-1', 1, 'A plain question', '2026-01-01 10:04')`);
    await pool.query(`insert into flow_execution(id, flow_id, flow_version, definition, vault, target_kind, pbi_id, item_id, status) values ('FX-1', 'FL-1', 1, '${DEFINITION}', 'work', 'task', 1, 'RT-1-001', 'running')`);
    const db = drizzle(pool) as unknown as PowerLoomDb;

    const execution = await readFlowExecution(db, "FX-1", "work");

    assert.deepEqual(execution?.attention.waitingFor?.map((item) => item.id), ["HT-1-002", "Q-1-005"]);
    assert.deepEqual(execution?.factsToConfirm.map((item) => [item.id, item.isFactProposal, item.updatedAt]), [["Q-1-003", true, "2026-01-01T10:02:00.000Z"]]);
    assert.deepEqual(execution?.steps.map((step) => step.personItemsShown), [["HT-1-002", "Q-1-005"]]);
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
