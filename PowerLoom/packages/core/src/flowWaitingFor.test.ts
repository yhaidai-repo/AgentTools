import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { it } from "node:test";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import type { PowerLoomDb } from "@powerloom/db";
import { readExecutionAttentions } from "./flows";

const databaseUrl = process.env.POWERLOOM_ACCESS_TEST_DATABASE_URL;

it("reads every open person's item an execution's agent tasks wait for in the tasks' query, and no open item that holds none", { skip: !databaseUrl }, async () => {
  const target = new URL(databaseUrl!);
  assert.equal(target.hostname, "127.0.0.1");
  assert.equal(target.pathname, "/synthetic_access");
  const namespace = `flowwaiting_${randomUUID().replaceAll("-", "")}`;
  const admin = new Pool({ connectionString: databaseUrl });
  const pool = new Pool({ connectionString: databaseUrl, options: `-c search_path=${namespace}` });

  try {
    await admin.query(`create schema ${namespace}`);
    await pool.query("create table local_item(id text primary key, pbi_id integer, kind text not null, title text not null, status text not null, assignee text not null, parent_id text, flow_execution_id text, data jsonb, attempts integer not null default 0, held_by jsonb not null default '[]', created_at timestamptz not null default now())");
    await pool.query("create table agent_run(id bigserial primary key, item_id text, outcome text not null, started_at timestamptz not null default now(), ended_at timestamptz)");
    await pool.query(`insert into local_item(id, pbi_id, kind, title, status, assignee, parent_id, flow_execution_id, data, held_by, created_at) values
      ('RT-7-001', 7, 'refinement', 'Refine the PBI', 'open', 'agent:refinement', null, 'FX-1', '{"flowNodeId":"refine","key":"FX-1:refine"}', '["Waiting for you: Q-7-002, Q-7-003, Q-7-004, Q-7-005, Q-7-006"]', '2026-01-01 10:00'),
      ('Q-7-002', 7, 'question', 'Which users?', 'open', 'human', 'RT-7-001', null, '{}', '[]', '2026-01-01 10:01'),
      ('Q-7-003', 7, 'question', 'Which reports?', 'open', 'human', 'RT-7-001', null, '{}', '[]', '2026-01-01 10:02'),
      ('Q-7-004', 7, 'question', 'Which format?', 'open', 'human', 'RT-7-001', null, '{}', '[]', '2026-01-01 10:03'),
      ('Q-7-005', 7, 'question', 'Which deadline?', 'open', 'human', 'RT-7-001', null, '{}', '[]', '2026-01-01 10:04'),
      ('Q-7-006', 7, 'question', 'Answered since the last check', 'answered', 'human', 'RT-7-001', null, '{}', '[]', '2026-01-01 10:05'),
      ('Q-7-008', 7, 'question', 'Not blocking', 'open', 'human', 'RT-7-001', 'FX-1', '{"flowNodeId":"refine","blocking":false}', '[]', '2026-01-01 09:00'),
      ('DT-7-010', 7, 'planning', 'Plan it', 'blocked', 'agent:planning', null, 'FX-2', '{"flowNodeId":"plan","key":"FX-2:plan","dependsOn":["Q-7-011","XT-7-012"]}', '["Waiting for you: Q-7-013", "Stopped by hand"]', '2026-01-02 10:00'),
      ('Q-7-011', 7, 'question', 'Which branch?', 'open', 'human', 'DT-7-010', 'FX-2', '{}', '[]', '2026-01-02 10:01'),
      ('XT-7-012', 7, 'research', 'Research it', 'open', 'agent:research', 'DT-7-010', 'FX-2', '{}', '[]', '2026-01-02 10:02'),
      ('Q-7-013', 7, 'question', 'Asked before the stop', 'open', 'human', null, null, '{}', '[]', '2026-01-02 10:03'),
      ('BT-7-020', 7, 'build', 'Build it', 'open', 'agent:build', null, 'FX-3', '{"flowNodeId":"build","key":"FX-3:build"}', '["Waiting for XT-7-021, HT-7-022"]', '2026-01-03 10:00'),
      ('XT-7-021', 7, 'research', 'Research more', 'open', 'agent:research', null, null, '{}', '[]', '2026-01-03 10:01'),
      ('HT-7-022', 7, 'human', 'Set up access', 'open', 'human', null, null, '{}', '[]', '2026-01-03 10:02')`);
    const db = drizzle(pool) as unknown as PowerLoomDb;

    const attentions = await readExecutionAttentions(db, ["FX-1", "FX-2", "FX-3"]);

    assert.deepEqual(attentions.get("FX-1")?.waitingFor?.map((item) => item.id), ["Q-7-002", "Q-7-003", "Q-7-004", "Q-7-005"]);
    assert.equal(attentions.get("FX-1")?.waitingForItemId, "Q-7-002");
    assert.deepEqual(attentions.get("FX-1")?.waitingFor?.[0], { id: "Q-7-002", kind: "question", status: "open", title: "Which users?", pbiId: 7, flowExecutionId: null, parentId: "RT-7-001" });
    assert.deepEqual(attentions.get("FX-2")?.waitingFor?.map((item) => item.id), ["Q-7-011"]);
    assert.deepEqual(attentions.get("FX-3")?.waitingFor?.map((item) => item.id), ["HT-7-022"]);
  } finally {
    await pool.end();
    await admin.query(`drop schema ${namespace} cascade`);
    await admin.end();
  }
});
