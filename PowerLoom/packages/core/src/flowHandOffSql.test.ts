import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { it } from "node:test";
import { localItem, type PowerLoomDb } from "@powerloom/db";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import { coordinatorHandOffSql } from "./flowHandOffSql";
import { readExecutionAttentions, readExecutionSnapshot } from "./flows";

const databaseUrl = process.env.POWERLOOM_ACCESS_TEST_DATABASE_URL;
const NODES = '[{"id":"lead","type":"agent","agent":"coordinator","kind":"coordination","title":"Coordinate","position":{"x":0,"y":0},"entry":true},{"id":"plan","type":"agent","agent":"planner","kind":"planning","title":"{kind} for {flow}","position":{"x":1,"y":0}}]';
const HAND_OFF = '{"workerHandOff":{"toNodeId":"plan"},"options":["Approve","Reject"]}';
const CAPS = "The Coordinator was started 3 times for each and no run finished with it: answer or close it, or Continue CT-7-0N to let the Coordinator try again.";

// One execution per case, each with a refinement task waiting for the hand-off question Q-7-0<n> and another question Q-7-1<n>: FX-1 is
// orchestrated on auto, FX-2 on ask, FX-3 on auto with the entry's hold naming the hand-off (its caps were reached), FX-4 on auto with the
// entry's execution-wide hold, FX-5 on auto with a hold naming the other question only, FX-6 a flow with no kind (fixed).
async function seed(pool: Pool): Promise<void> {
  await pool.query("create table local_item(id text primary key, pbi_id integer, kind text not null, title text not null, status text not null, assignee text not null, parent_id text, flow_execution_id text, data jsonb, attempts integer not null default 0, held_by jsonb not null default '[]', created_at timestamptz not null default now(), updated_at timestamptz not null default now())");
  await pool.query("create table agent_run(id bigserial primary key, item_id text, outcome text not null, started_at timestamptz not null default now(), ended_at timestamptz)");
  await pool.query("create table flow_execution(id text primary key, definition jsonb not null)");
  await pool.query(`insert into flow_execution(id, definition) values
    ('FX-1', '{"kind":"orchestrated","approval":"auto","nodes":${NODES},"edges":[]}'), ('FX-2', '{"kind":"orchestrated","approval":"ask","nodes":${NODES},"edges":[]}'),
    ('FX-3', '{"kind":"orchestrated","approval":"auto","nodes":${NODES},"edges":[]}'), ('FX-4', '{"kind":"orchestrated","approval":"auto","nodes":${NODES},"edges":[]}'),
    ('FX-5', '{"kind":"orchestrated","approval":"auto","nodes":${NODES},"edges":[]}'), ('FX-6', '{"approval":"auto","nodes":${NODES},"edges":[]}'), ('FX-7', '{"kind":"orchestrated","nodes":${NODES},"edges":[]}')`);

  const rows = [1, 2, 3, 4, 5, 6, 7].flatMap((n) => [
    `('RT-7-0${n}', 7, 'refinement', 'Refine it', 'open', 'agent:refinement', 'FX-${n}', '{"flowNodeId":"refine"}', '["Waiting for Q-7-0${n}"]')`,
    `('Q-7-0${n}', 7, 'question', 'Start planning for Delivery', 'open', 'human', 'FX-${n}', '${HAND_OFF}', '[]')`,
    `('Q-7-1${n}', 7, 'question', 'Which plan?', 'open', 'human', 'FX-${n}', '{}', '[]')`,
  ]);

  await pool.query(`insert into local_item(id, pbi_id, kind, title, status, assignee, flow_execution_id, data, held_by) values ${rows.join(", ")}`);
  await pool.query(`insert into local_item(id, pbi_id, kind, title, status, assignee, flow_execution_id, data, held_by) values
    ('CT-7-03', 7, 'coordination', 'Coordinate', 'open', 'agent:coordinator', 'FX-3', '{"flowNodeId":"lead"}', '["Waiting for you: Q-7-03. ${CAPS}"]'),
    ('CT-7-04', 7, 'coordination', 'Coordinate', 'open', 'agent:coordinator', 'FX-4', '{"flowNodeId":"lead"}', '["The Coordinator was started 30 times for open items in this flow execution, the most it allows: what is still open waits for you. Continue CT-7-04 to let it try again."]'),
    ('CT-7-05', 7, 'coordination', 'Coordinate', 'open', 'agent:coordinator', 'FX-5', '{"flowNodeId":"lead"}', '["Waiting for you: Q-7-15. ${CAPS}"]'),
    ('Q-7-99', 7, 'question', 'Not in a flow', 'open', 'human', null, '${HAND_OFF}', '[]')`);
}

it("decides a worker's hand-off question is the Coordinator's only on an auto orchestrated execution, unless a hold of the Coordinator names it or the whole execution", { skip: !databaseUrl }, async () => {
  const target = new URL(databaseUrl!);
  assert.equal(target.hostname, "127.0.0.1");
  assert.equal(target.pathname, "/synthetic_access");
  const namespace = `handoffsql_${randomUUID().replaceAll("-", "")}`;
  const admin = new Pool({ connectionString: databaseUrl });
  const pool = new Pool({ connectionString: databaseUrl, options: `-c search_path=${namespace} -c timezone=UTC` });

  try {
    await admin.query(`create schema ${namespace}`);
    await seed(pool);
    const db = drizzle(pool) as unknown as PowerLoomDb;

    const flags = await db.select({ id: localItem.id, isHandOff: coordinatorHandOffSql("local_item").mapWith(Boolean) }).from(localItem).orderBy(localItem.id);

    assert.deepEqual(flags.filter((row) => row.isHandOff).map((row) => row.id), ["Q-7-01", "Q-7-05"]);

    const attentions = await readExecutionAttentions(db, ["FX-1", "FX-2", "FX-3", "FX-4", "FX-5", "FX-6", "FX-7"]);
    const waitingOf = (id: string) => attentions.get(id)?.waitingFor?.map((item) => item.id);

    assert.deepEqual(waitingOf("FX-1"), []);
    assert.equal(attentions.get("FX-1")?.waitingForItemId, null);
    assert.deepEqual(waitingOf("FX-2"), ["Q-7-02"]);
    assert.deepEqual(waitingOf("FX-3"), ["Q-7-03"]);
    assert.deepEqual(waitingOf("FX-4"), ["Q-7-04"]);
    assert.deepEqual(waitingOf("FX-5"), ["Q-7-15"]);
    assert.deepEqual(waitingOf("FX-6"), ["Q-7-06"]);
    assert.deepEqual(waitingOf("FX-7"), ["Q-7-07"]);
  } finally {
    await pool.end();
    await admin.query(`drop schema ${namespace} cascade`);
    await admin.end();
  }
});

it("reads the snapshot of an execution with the flow's name, its target task and its PBI in one query", { skip: !databaseUrl }, async () => {
  const target = new URL(databaseUrl!);
  assert.equal(target.hostname, "127.0.0.1");
  assert.equal(target.pathname, "/synthetic_access");
  const namespace = `snapshot_${randomUUID().replaceAll("-", "")}`;
  const admin = new Pool({ connectionString: databaseUrl });
  const pool = new Pool({ connectionString: databaseUrl, options: `-c search_path=${namespace}` });

  try {
    await admin.query(`create schema ${namespace}`);
    await pool.query("create table flow(id text primary key, name text not null)");
    await pool.query("create table flow_execution(id text primary key, flow_id text not null, flow_version integer not null, definition jsonb not null, item_id text, pbi_id integer)");
    await pool.query("insert into flow(id, name) values ('FL-1', 'Delivery'), ('FL-2', 'Code Review')");
    await pool.query(`insert into flow_execution(id, flow_id, flow_version, definition, item_id, pbi_id) values
      ('FX-1', 'FL-1', 3, '{"nodes":${NODES},"edges":[]}', null, 39391), ('FX-2', 'FL-2', 1, '{"nodes":${NODES},"edges":[]}', 'XT-9', null)`);
    const db = drizzle(pool) as unknown as PowerLoomDb;

    const pbi = await readExecutionSnapshot(db, "FX-1");
    const task = await readExecutionSnapshot(db, "FX-2");

    assert.deepEqual([pbi?.flowId, pbi?.flowVersion, pbi?.flowName, pbi?.itemId, pbi?.pbiId], ["FL-1", 3, "Delivery", null, 39391]);
    assert.deepEqual([task?.flowName, task?.itemId, task?.pbiId], ["Code Review", "XT-9", null]);
    assert.equal(await readExecutionSnapshot(db, "FX-3"), null);
  } finally {
    await pool.end();
    await admin.query(`drop schema ${namespace} cascade`);
    await admin.end();
  }
});
