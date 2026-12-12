import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { it } from "node:test";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import type { PowerLoomDb } from "@powerloom/db";
import { readExecutionAttentions, readExecutionStates } from "./flows";

const databaseUrl = process.env.POWERLOOM_ACCESS_TEST_DATABASE_URL;
const REFINE_DEFINITION = { nodes: [{ id: "refine", type: "agent", agent: "refinement", kind: "refinement", title: "Refine", position: { x: 1, y: 0 }, entry: true }], edges: [] };

it("reads every open person's item an execution's agent tasks wait for in the tasks' query, and no open item that holds none, until no agent task is open", { skip: !databaseUrl }, async () => {
  const target = new URL(databaseUrl!);
  assert.equal(target.hostname, "127.0.0.1");
  assert.equal(target.pathname, "/synthetic_access");
  const namespace = `flowwaiting_${randomUUID().replaceAll("-", "")}`;
  const admin = new Pool({ connectionString: databaseUrl });
  const pool = new Pool({ connectionString: databaseUrl, options: `-c search_path=${namespace} -c timezone=UTC` });

  try {
    await admin.query(`create schema ${namespace}`);
    await pool.query("create table local_item(id text primary key, pbi_id integer, kind text not null, title text not null, status text not null, assignee text not null, parent_id text, flow_execution_id text, data jsonb, attempts integer not null default 0, held_by jsonb not null default '[]', created_at timestamptz not null default now(), updated_at timestamptz not null default now())");
    await pool.query("create table agent_run(id bigserial primary key, item_id text, outcome text not null, started_at timestamptz not null default now(), ended_at timestamptz)");
    await pool.query("create table flow_execution(id text primary key, definition jsonb not null)");
    await pool.query(`insert into flow_execution(id, definition) values
      ('FX-1', '{"nodes":[{"id":"refine","type":"agent","agent":"refinement","kind":"refinement","title":"Refine","position":{"x":1,"y":0},"entry":true}],"edges":[]}'), ('FX-2', '{"nodes":[{"id":"refine","type":"agent","agent":"refinement","kind":"refinement","title":"Refine","position":{"x":1,"y":0},"entry":true}],"edges":[]}'), ('FX-3', '{"nodes":[{"id":"refine","type":"agent","agent":"refinement","kind":"refinement","title":"Refine","position":{"x":1,"y":0},"entry":true}],"edges":[]}'), ('FX-4', '{"nodes":[{"id":"refine","type":"agent","agent":"refinement","kind":"refinement","title":"Refine","position":{"x":1,"y":0},"entry":true}],"edges":[]}'),
      ('FX-5', '{"kind":"orchestrated","approval":"auto","nodes":[{"id":"refine","type":"agent","agent":"refinement","kind":"refinement","title":"Refine","position":{"x":1,"y":0},"entry":true}],"edges":[]}')`);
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
      ('HT-7-022', 7, 'human', 'Set up access', 'open', 'human', null, null, '{}', '[]', '2026-01-03 10:02'),
      ('RT-7-030', 7, 'refinement', 'Refine it', 'done', 'agent:refinement', null, 'FX-4', '{"flowNodeId":"refine","key":"FX-4:refine"}', '[]', '2026-01-04 10:00'),
      ('Q-7-033', 7, 'question', 'Add this fact?', 'open', 'human', 'RT-7-030', 'FX-4', '{}', '[]', '2026-01-04 10:03'),
      ('HT-7-032', 7, 'human', 'Review branch, push it and open the PR', 'open', 'human', 'RT-7-030', 'FX-4', '{}', '[]', '2026-01-04 10:02'),
      ('Q-7-034', 7, 'question', 'Answered already', 'answered', 'human', 'RT-7-030', 'FX-4', '{}', '[]', '2026-01-04 10:04'),
      ('CT-7-040', 7, 'coordination', 'Coordinate', 'done', 'agent:coordinator', null, 'FX-5', '{"flowNodeId":"coordinate","key":"FX-5:coordinate"}', '[]', '2026-01-05 10:00'),
      ('HT-7-041', 7, 'human', 'Push the branch', 'open', 'human', 'CT-7-040', 'FX-5', '{}', '[]', '2026-01-05 10:01'),
      ('Q-7-035', 7, 'question', 'Add this fact?', 'open', 'human', 'RT-7-030', 'FX-4', '{"fact":{"claim":"A claim"}}', '[]', '2026-01-04 10:05'),
      ('Q-7-036', 7, 'question', 'Added already', 'answered', 'human', 'RT-7-030', 'FX-4', '{"fact":{"claim":"Another claim"}}', '[]', '2026-01-04 10:06'),
      ('Q-7-037', 7, 'question', 'Add this fact too?', 'open', 'human', null, null, '{"fact":{"claim":"A third claim"}}', '[]', '2026-01-03 10:03'),
      ('DT-7-050', 7, 'planning', 'Plan it later', 'open', 'agent:planning', null, 'FX-3', '{"flowNodeId":"plan","key":"FX-3:plan","dependsOn":["Q-7-037","HT-7-022"]}', '["Waiting for Q-7-037, HT-7-022"]', '2026-01-03 10:04')`);
    await pool.query("update local_item set updated_at = case id when 'Q-7-002' then '2026-01-02 11:00'::timestamptz else '2026-01-04 12:00'::timestamptz end where id in ('Q-7-002', 'HT-7-032')");
    const db = drizzle(pool) as unknown as PowerLoomDb;

    const attentions = await readExecutionAttentions(db, ["FX-1", "FX-2", "FX-3", "FX-4", "FX-5"]);

    assert.deepEqual(attentions.get("FX-1")?.waitingFor?.map((item) => item.id), ["Q-7-002", "Q-7-003", "Q-7-004", "Q-7-005"]);
    assert.equal(attentions.get("FX-1")?.waitingForItemId, "Q-7-002");
    assert.deepEqual(attentions.get("FX-1")?.waitingFor?.[0], { id: "Q-7-002", kind: "question", status: "open", title: "Which users?", pbiId: 7, flowExecutionId: null, parentId: "RT-7-001", updatedAt: "2026-01-02T11:00:00.000Z" });
    assert.deepEqual(attentions.get("FX-2")?.waitingFor?.map((item) => item.id), ["Q-7-011"]);
    assert.deepEqual(attentions.get("FX-3")?.waitingFor?.map((item) => item.id), ["HT-7-022"]);
    assert.deepEqual(attentions.get("FX-4")?.waitingFor?.map((item) => item.id), ["HT-7-032", "Q-7-033"]);
    assert.equal(attentions.get("FX-4")?.waitingForItemId, "HT-7-032");
    assert.deepEqual(attentions.get("FX-4")?.waitingFor?.[0], { id: "HT-7-032", kind: "human", status: "open", title: "Review branch, push it and open the PR", pbiId: 7, flowExecutionId: "FX-4", parentId: "RT-7-030", updatedAt: "2026-01-04T12:00:00.000Z" });
    assert.deepEqual(attentions.get("FX-5")?.waitingFor, []);

    const states = await readExecutionStates(db, [{ id: "FX-4", status: "running", definition: REFINE_DEFINITION }, { id: "FX-1", status: "done", definition: REFINE_DEFINITION }]);

    assert.deepEqual([...states.keys()], ["FX-4"]);
    assert.deepEqual(states.get("FX-4")?.steps.map((step) => step.personItemsShown), [["HT-7-032", "Q-7-033"]]);
    assert.equal(states.get("FX-4")?.attention.waitingForItemId, "HT-7-032");
  } finally {
    await pool.end();
    await admin.query(`drop schema ${namespace} cascade`);
    await admin.end();
  }
});

it("reads a task claimed within the last 5 minutes as starting, an older claim and an open task as not", { skip: !databaseUrl }, async () => {
  const target = new URL(databaseUrl!);
  assert.equal(target.hostname, "127.0.0.1");
  assert.equal(target.pathname, "/synthetic_access");
  const namespace = `flowstarting_${randomUUID().replaceAll("-", "")}`;
  const admin = new Pool({ connectionString: databaseUrl });
  const pool = new Pool({ connectionString: databaseUrl, options: `-c search_path=${namespace} -c timezone=UTC` });

  try {
    await admin.query(`create schema ${namespace}`);
    await pool.query("create table local_item(id text primary key, pbi_id integer, kind text not null, title text not null, status text not null, assignee text not null, parent_id text, flow_execution_id text, data jsonb, attempts integer not null default 0, held_by jsonb not null default '[]', created_at timestamptz not null default now(), updated_at timestamptz not null default now())");
    await pool.query("create table agent_run(id bigserial primary key, item_id text, outcome text not null, started_at timestamptz not null default now(), ended_at timestamptz)");
    await pool.query("create table flow_execution(id text primary key, definition jsonb not null)");
    await pool.query(`insert into flow_execution(id, definition) select id, '{"nodes":[{"id":"refine","type":"agent","agent":"refinement","kind":"refinement","title":"Refine","position":{"x":1,"y":0},"entry":true}],"edges":[]}'::jsonb from (values ('FX-1'), ('FX-2'), ('FX-3')) as executions(id)`);
    await pool.query(`insert into local_item(id, pbi_id, kind, title, status, assignee, flow_execution_id, data, updated_at) values
      ('RT-8-001', 8, 'refinement', 'Refine', 'in-progress', 'agent:refinement', 'FX-1', '{"flowNodeId":"refine","key":"FX-1:refine"}', now() - interval '1 minute'),
      ('RT-8-002', 8, 'refinement', 'Refine', 'in-progress', 'agent:refinement', 'FX-2', '{"flowNodeId":"refine","key":"FX-2:refine"}', now() - interval '10 minutes'),
      ('RT-8-003', 8, 'refinement', 'Refine', 'open', 'agent:refinement', 'FX-3', '{"flowNodeId":"refine","key":"FX-3:refine"}', now() - interval '1 minute')`);
    const db = drizzle(pool) as unknown as PowerLoomDb;

    const attentions = await readExecutionAttentions(db, ["FX-1", "FX-2", "FX-3"]);

    assert.deepEqual(["FX-1", "FX-2", "FX-3"].map((id) => attentions.get(id)?.isStarting), [true, undefined, undefined]);
    assert.deepEqual(["FX-1", "FX-2", "FX-3"].map((id) => attentions.get(id)?.isStalled), [false, true, false]);
  } finally {
    await pool.end();
    await admin.query(`drop schema ${namespace} cascade`);
    await admin.end();
  }
});
