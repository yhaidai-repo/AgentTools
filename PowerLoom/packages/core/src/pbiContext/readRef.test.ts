import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { describe, it } from "node:test";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import type { PowerLoomDb } from "@powerloom/db";
import { readRef } from "./readRef";

const databaseUrl = process.env.POWERLOOM_ACCESS_TEST_DATABASE_URL;

const TABLES = [
  "create table local_item(id text primary key, priority smallint, kind text not null, pbi_id integer, parent_id text, title text not null, status text not null, assignee text not null default 'human', body text, data jsonb, resolution text, held_by jsonb not null default '[]', handed_on_at timestamptz, attempts integer not null default 0, start_over boolean not null default false, created_by_run bigint, vault_path text, flow_execution_id text, vault text not null default 'work', created_at timestamptz not null default now(), updated_at timestamptz not null default now(), closed_at timestamptz)",
  "create table attachment(id serial primary key, item_id text, file_name text not null)",
  "create table agent_run(id bigserial primary key, stage text not null, pbi_id integer, item_id text, outcome text not null, error text, started_at timestamptz not null default now(), ended_at timestamptz)",
  "create table run_result(id serial primary key, run_id bigint, task_id text, pbi_id integer, agent text not null, status text not null, body text not null, data jsonb, evidence jsonb, created_at timestamptz not null default now())",
  "create table planning_snapshot(id serial primary key, pbi_id integer, task_id text, version integer not null, run_id bigint, created_at timestamptz not null default now(), plan jsonb not null)",
  "create table implementation_snapshot(id serial primary key, pbi_id integer, task_id text, version integer not null, plan_version integer, run_id bigint, created_at timestamptz not null default now(), build jsonb not null)",
  "create table flow(id text primary key, name text not null)",
  "create table work_item(ado_id integer primary key, title text not null)",
  "create table flow_execution(id text primary key, flow_id text not null, flow_version integer not null, definition jsonb not null, vault text not null, target_kind text not null, pbi_id integer, item_id text, target_pbi_id integer, target_item_id text, trigger_event_id bigint, started_over_from text, status text not null, error text, started_at timestamptz not null default now(), finished_at timestamptz)",
];

const DEFINITION = {
  nodes: [
    { id: "plan", type: "agent", agent: "planner", kind: "planning", title: "Plan", position: { x: 1, y: 0 } },
    { id: "build", type: "agent", agent: "builder", kind: "implementation", title: "Build", position: { x: 2, y: 0 } },
  ],
  edges: [{ id: "e1", from: "plan", to: "build", kind: "required" }],
};

const NOT_FOUND = (ref: string) => ({ ok: false, error: `Nothing found for ${ref}. Use a reference exactly as a PBI context lists it.` });

async function seed(pool: Pool): Promise<void> {
  await pool.query(`insert into local_item(id, kind, pbi_id, parent_id, title, status, assignee, body, flow_execution_id, data) values
    ('TT-001', 'task', null, null, 'Archive orders', 'open', 'human', 'Archive expired orders.', null, null),
    ('XT-002', 'planning', null, 'TT-001', 'Plan it', 'done', 'agent:planner', null, 'FX-001', '{"flowNodeId":"plan","key":"FX-001:plan"}'),
    ('DT-7-003', 'implementation', 7, null, 'Build it', 'open', 'agent:builder', null, null, null)`);
  await pool.query("insert into attachment(id, item_id, file_name) values (9, 'TT-001', 'spec.pdf')");
  await pool.query(`insert into agent_run(id, stage, pbi_id, item_id, outcome, error) values
    (41, 'planner', null, 'XT-002', 'success', null),
    (42, 'planner', null, 'XT-002', 'failed', 'boom')`);
  await pool.query(`insert into run_result(id, run_id, task_id, agent, status, body, created_at) values
    (3, 41, 'XT-002', 'planner', 'complete', 'The plan.', '2026-11-10 10:00'),
    (4, null, 'XT-002', 'planner', 'partial', 'An older plan.', '2026-11-10 11:00')`);
  await pool.query(`insert into planning_snapshot(pbi_id, task_id, version, run_id, plan) values
    (null, 'TT-001', 1, null, '{"summary":"First plan","plans":[]}'),
    (null, 'TT-001', 2, 41, '{"summary":"Archive nightly","plans":[]}'),
    (7, null, 4, null, '{"summary":"The PBI plan","plans":[]}')`);
  await pool.query("insert into flow(id, name) values ('FL-002', 'Plan and build')");
  await pool.query("insert into flow_execution(id, flow_id, flow_version, definition, vault, target_kind, item_id, status) values ('FX-001', 'FL-002', 3, $1, 'work', 'task', 'TT-001', 'running')", [JSON.stringify(DEFINITION)]);
}

async function withStore(test: (db: PowerLoomDb) => Promise<void>): Promise<void> {
  const target = new URL(databaseUrl!);
  assert.equal(target.hostname, "127.0.0.1");
  assert.equal(target.pathname, "/synthetic_access");
  const namespace = `readref_${randomUUID().replaceAll("-", "")}`;
  const admin = new Pool({ connectionString: databaseUrl });
  const pool = new Pool({ connectionString: databaseUrl, options: `-c search_path=${namespace}` });

  try {
    await admin.query(`create schema ${namespace}`);
    await createTables(pool);
    await seed(pool);
    await test(drizzle(pool) as unknown as PowerLoomDb);
  } finally {
    await pool.end();
    await admin.query(`drop schema if exists ${namespace} cascade`).finally(() => admin.end());
  }
}

async function createTables(pool: Pool): Promise<void> {
  for (const table of TABLES) {
    await pool.query(table);
  }
}

async function readJson(db: PowerLoomDb, ref: string): Promise<Record<string, any>> {
  const outcome = await readRef(db, "", ref);

  assert.equal(outcome.ok, true, ref);

  return JSON.parse(outcome.ok ? outcome.value : "{}");
}

describe("readRef", () => {
  it("answers a reference it can't classify without asking the store", async () => {
    assert.deepEqual(await readRef({} as PowerLoomDb, "", " hello "), NOT_FOUND("hello"));
  });

  it("reads a run with its result, a run without one, and nothing for an unknown run", { skip: !databaseUrl }, async () => {
    await withStore(async (db) => {
      const run = await readJson(db, "RUN-41");
      const failed = await readJson(db, "run-42");

      assert.deepEqual([run.ref, run.agent, run.task, run.outcome, run.result.status, run.result.body], ["RUN-41", "planner", "TASK-XT-002", "success", "complete", "The plan."]);
      assert.deepEqual([failed.result, failed.task, failed.outcome, failed.note], [null, "TASK-XT-002", "failed", "RUN-42 wrote no result (outcome: failed)."]);
      assert.deepEqual(await readRef(db, "", "RUN-99"), NOT_FOUND("RUN-99"));
    });
  });

  it("still reads a result by its own id through the legacy RESULT ref", { skip: !databaseUrl }, async () => {
    await withStore(async (db) => {
      const legacy = await readJson(db, "RESULT-4");

      assert.deepEqual([legacy.body, legacy.run], ["An older plan.", null]);
      assert.equal((await readJson(db, "RESULT-3")).run, "RUN-41");
    });
  });

  it("reads a task by TASK-<id> or its bare id, with its parent, files and results", { skip: !databaseUrl }, async () => {
    await withStore(async (db) => {
      const task = await readJson(db, "TASK-XT-002");

      assert.deepEqual([task.ref, task.action, task.parent, task.pbi, task.results], ["TASK-XT-002", "planning", "TASK-TT-001", null, ["RUN-41", "RESULT-4"]]);
      assert.deepEqual(await readJson(db, "XT-002"), task);
      assert.deepEqual((await readJson(db, "TASK-TT-001")).attachments, ["ATT-9 spec.pdf"]);
      assert.deepEqual(await readRef(db, "", "TASK-ZZ-404"), NOT_FOUND("TASK-ZZ-404"));
    });
  });

  it("reads a task's plan from its work's owner: the root task, or the PBI of a task that has one", { skip: !databaseUrl }, async () => {
    await withStore(async (db) => {
      const plan = await readJson(db, "TASK-XT-002:plan");
      const pbiPlan = await readJson(db, "TASK-DT-7-003:plan");

      assert.deepEqual([plan.owner, plan.version, plan.run, plan.summary], ["TASK-TT-001", 2, "RUN-41", "Archive nightly"]);
      assert.deepEqual([pbiPlan.owner, pbiPlan.version, pbiPlan.summary], ["PBI-7", 4, "The PBI plan"]);
      assert.deepEqual(await readRef(db, "", "TASK-TT-001:build"), NOT_FOUND("TASK-TT-001:build"));
      assert.deepEqual(await readRef(db, "", "TASK-ZZ-404:plan"), NOT_FOUND("TASK-ZZ-404:plan"));
    });
  });

  it("reads a flow execution with its flow, target and steps", { skip: !databaseUrl }, async () => {
    await withStore(async (db) => {
      const execution = await readJson(db, "FX-001");

      assert.deepEqual([execution.ref, execution.flow, execution.status, execution.target], ["FX-001", { id: "FL-002", name: "Plan and build", version: 3 }, "running", "TASK-TT-001"]);
      assert.deepEqual(execution.steps, [
        { node: "plan", agent: "planner", action: "planning", status: "done", task: "TASK-XT-002", runs: 2, lastRun: "RUN-42" },
        { node: "build", agent: "builder", action: "implementation", status: "pending", task: null, runs: 0, lastRun: null },
      ]);
      assert.deepEqual(await readRef(db, "", "FX-404"), NOT_FOUND("FX-404"));
    });
  });
});
