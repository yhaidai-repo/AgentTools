import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { it } from "node:test";
import { type PowerLoomDb } from "@powerloom/db";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import { loadTaskList } from "./taskList";
import { taskBucket, TASK_BUCKETS } from "./taskLooks";

const databaseUrl = process.env.POWERLOOM_ACCESS_TEST_DATABASE_URL;
const EVERY_TASK = { pbi: "", range: "30d" };

async function createTables(pool: Pool): Promise<void> {
  await pool.query(`create table local_item(id text primary key, kind text not null, pbi_id integer, parent_id text, flow_execution_id text, title text not null, status text not null, assignee text not null,
    body text, data jsonb, resolution text, held_by jsonb not null default '[]', handed_on_at timestamptz, attempts integer not null default 0, start_over boolean not null default false,
    priority smallint, created_by_run bigint, vault_path text, vault text not null, created_at timestamptz not null default now(), updated_at timestamptz not null default now(), closed_at timestamptz)`);
  await pool.query("create table agent_run(id serial primary key, item_id text not null, outcome text, started_at timestamptz, ended_at timestamptz)");
  await pool.query("create table flow_execution(id text primary key, status text not null, flow_id text, definition jsonb)");
}

async function seed(pool: Pool): Promise<void> {
  await pool.query(`insert into local_item(id, kind, status, assignee, vault, title, held_by, body, resolution, data, updated_at) values
    ('Y-1', 'question', 'open', 'human', 'v', 'You', '[]', 'long body', 'answer', '{"guide":"big","flowNodeId":"plan","flowRound":2,"forFlow":"FL-1"}', now() - interval '17 hours'),
    ('Y-2', 'human', 'in-progress', 'human', 'v', 'You too', '["x"]', null, null, null, now() - interval '16 hours'),
    ('H-1', 'planning', 'open', 'agent:planning', 'v', 'Held', '["rate limit"]', null, null, null, now() - interval '15 hours'),
    ('H-2', 'planning', 'in-progress', 'agent:planning', 'v', 'Running with a reason', '["x"]', null, null, null, now() - interval '14 hours'),
    ('O-1', 'planning', 'open', 'agent:planning', 'v', 'Open', '[]', null, null, null, now() - interval '13 hours'),
    ('O-2', 'design', 'blocked', 'agent:design', 'v', 'Blocked', '[]', null, null, null, now() - interval '12 hours'),
    ('D-1', 'planning', 'done', 'agent:planning', 'v', 'Done', '[]', null, null, null, now() - interval '11 hours'),
    ('D-2', 'question', 'answered', 'human', 'v', 'Answered', '[]', null, null, null, now() - interval '10 hours'),
    ('C-1', 'planning', 'cancelled', 'agent:planning', 'v', 'Cancelled', '[]', null, null, null, now() - interval '9 hours'),
    ('C-2', 'question', 'dismissed', 'human', 'v', 'Dismissed', '[]', null, null, null, now() - interval '8 hours'),
    ('C-3', 'planning', 'superseded', 'agent:planning', 'v', 'Superseded', '[]', null, null, null, now() - interval '7 hours'),
    ('X-1', 'planning', 'deleted', 'agent:planning', 'v', 'Deleted', '[]', null, null, null, now() - interval '6 hours'),
    ('X-2', 'research-result', 'final', 'agent:research', 'v', 'Result', '[]', null, null, null, now() - interval '5 hours'),
    ('X-3', 'planning', 'open', 'agent:planning', 'other', 'Other vault', '[]', null, null, null, now() - interval '4 hours'),
    ('F-1', 'question', 'open', 'human', 'v', 'A fact to confirm', '[]', null, null, '{"fact":{"claim":"x"},"guide":"big"}', now() - interval '3 hours'),
    ('Q-H', 'question', 'open', 'human', 'v', 'Start planning for Delivery', '[]', null, null, '{"workerHandOff":{"toNodeId":"plan"},"guide":"big"}', now() - interval '2 hours'),
    ('Q-A', 'question', 'open', 'human', 'v', 'Start planning in an ask flow', '[]', null, null, '{"workerHandOff":{"toNodeId":"plan"}}', now() - interval '1 hours')`);
  await pool.query("update local_item set flow_execution_id = 'FX-9' where id = 'Q-H'");
  await pool.query("update local_item set flow_execution_id = 'FX-8' where id = 'Q-A'");
  await pool.query(`insert into flow_execution(id, status, definition) values ('FX-9', 'running', '{"kind":"orchestrated","approval":"auto","nodes":[],"edges":[]}'), ('FX-8', 'running', '{"kind":"orchestrated","approval":"ask","nodes":[],"edges":[]}')`);
  await pool.query("insert into agent_run(item_id, outcome) values ('O-1', 'failed'), ('O-1', 'ok')");
}

it("filters the kind and the status bucket in the query, to the same rows the page's own filter keeps, and loads no texts", { skip: !databaseUrl }, async () => {
  const target = new URL(databaseUrl!);
  assert.equal(target.hostname, "127.0.0.1");
  assert.equal(target.pathname, "/synthetic_access");
  const namespace = `tasklist_${randomUUID().replaceAll("-", "")}`;
  const admin = new Pool({ connectionString: databaseUrl });
  const pool = new Pool({ connectionString: databaseUrl, options: `-c search_path=${namespace}` });

  try {
    await admin.query(`create schema ${namespace}`);
    await createTables(pool);
    await seed(pool);
    const db = drizzle(pool) as unknown as PowerLoomDb;

    const every = await loadTaskList(db, EVERY_TASK, "v");

    assert.deepEqual(every.map((row) => row.id), ["Q-A", "Q-H", "F-1", "C-3", "C-2", "C-1", "D-2", "D-1", "O-2", "O-1", "H-2", "H-1", "Y-2", "Y-1"]);

    for (const bucket of TASK_BUCKETS) {
      const inQuery = await loadTaskList(db, { ...EVERY_TASK, status: bucket }, "v");

      assert.deepEqual(inQuery.map((row) => row.id), every.filter((row) => taskBucket(row) === bucket).map((row) => row.id), bucket);
    }

    const planning = await loadTaskList(db, { ...EVERY_TASK, kind: "planning", status: "open" }, "v");

    assert.deepEqual(planning.map((row) => row.id), ["O-1", "H-2"]);
    assert.equal((await loadTaskList(db, { ...EVERY_TASK, status: "all" }, "v")).length, every.length);

    const you = every.find((row) => row.id === "Y-1")!;

    assert.equal("body" in you, false);
    assert.equal("resolution" in you, false);
    assert.deepEqual(you.data, { flowNodeId: "plan", flowRound: 2, forFlow: "FL-1" });
    assert.deepEqual(every.find((row) => row.id === "F-1")!.data, { factProposal: true });
    assert.deepEqual(every.find((row) => row.id === "Q-H")!.data, { coordinatorHandOff: true });
    assert.deepEqual(every.find((row) => row.id === "Q-A")!.data, {});
    assert.deepEqual(every.find((row) => row.id === "O-1")!.runs.map((run) => run.outcome), ["ok", "failed"]);
  } finally {
    await pool.end();
    await admin.query(`drop schema if exists ${namespace} cascade`).finally(() => admin.end());
  }
});
