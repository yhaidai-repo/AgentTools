import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { it } from "node:test";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import type { PowerLoomDb } from "@powerloom/db";
import { readFlowExecutionRuns } from "./flowRuns";

const databaseUrl = process.env.POWERLOOM_ACCESS_TEST_DATABASE_URL;

it("reads the runs of an execution's tasks with the result each wrote, the result items it made, its outputs and its task's latest estimate", { skip: !databaseUrl }, async () => {
  const target = new URL(databaseUrl!);
  assert.equal(target.hostname, "127.0.0.1");
  assert.equal(target.pathname, "/synthetic_access");
  const namespace = `flowruns_${randomUUID().replaceAll("-", "")}`;
  const admin = new Pool({ connectionString: databaseUrl });
  const pool = new Pool({ connectionString: databaseUrl, options: `-c search_path=${namespace}` });

  try {
    await admin.query(`create schema ${namespace}`);
    await pool.query("create table local_item(id text primary key, priority smallint, pbi_id integer, kind text not null, title text not null, body text, flow_execution_id text, data jsonb, created_at timestamptz not null default now())");
    await pool.query("create table agent_run(id bigserial primary key, stage text not null, item_id text, outcome text not null, error text, started_at timestamptz not null default now(), ended_at timestamptz, outputs jsonb, parent_run_id bigint)");
    await pool.query("create table task_estimate(id serial primary key, task_id text not null, human_hours numeric not null, agent_hours numeric, user_hours numeric, created_at timestamptz not null default now())");
    await pool.query("create table pbi_estimate(id serial primary key, pbi_id integer not null, human_hours numeric not null, agent_hours numeric, user_hours numeric, created_at timestamptz not null default now())");
    await pool.query("create table run_result(id serial primary key, run_id bigint, status text not null, body text not null)");
    await pool.query(`insert into local_item(id, pbi_id, kind, title, body, flow_execution_id, data, created_at) values
      ('T-1', null, 'planning', 'Plan it', null, 'FX-1', '{"flowNodeId":"plan","key":"FX-1:plan"}', '2026-01-01'),
      ('T-2', null, 'research', 'Research it', null, 'FX-1', '{"flowNodeId":"plan"}', '2026-01-02'),
      ('T-3', null, 'planning', 'Other execution', null, 'FX-2', '{"flowNodeId":"plan"}', '2026-01-03'),
      ('RT-1', null, 'research-result', 'Result', 'Found two options.', null, null, '2026-01-02 10:00'),
      ('RT-2', null, 'research-result', 'Result', 'Second finding.', null, null, '2026-01-02 11:00'),
      ('HT-1', null, 'human-task', 'Not a result', 'A question for you.', null, null, '2026-01-02 09:00')`);
    await pool.query(`insert into agent_run(id, stage, item_id, outcome, error, started_at, ended_at, outputs) values
      (1, 'planning', 'T-1', 'success', null, '2026-01-01 10:00', '2026-01-01 10:05', '["PBI-7-planning v2", "T-2"]'),
      (2, 'better-research', 'T-2', 'success', null, '2026-01-02 10:00', '2026-01-02 10:03', '["RT-1", "RT-2", "HT-1"]'),
      (3, 'planning', 'T-1', 'failed', 'boom', '2026-01-03 10:00', null, null),
      (4, 'planning', 'T-3', 'success', null, '2026-01-04 10:00', null, '[]')`);
    await pool.query(`insert into agent_run(id, stage, item_id, outcome, started_at, ended_at, parent_run_id) values
      (5, 'worker', null, 'success', '2026-01-01 10:02', '2026-01-01 10:03', 1),
      (6, 'worker', null, 'success', '2026-01-04 10:01', '2026-01-04 10:02', 4)`);
    await pool.query(`insert into agent_run(id, stage, item_id, outcome, started_at, ended_at, parent_run_id) values
      (7, 'worker', null, 'success', '2026-01-01 10:02:30', '2026-01-01 10:02:40', 5),
      (8, 'worker', null, 'success', '2026-01-01 10:02:35', '2026-01-01 10:02:45', 7)`);
    await pool.query("update local_item set pbi_id = 7 where id = 'T-2'");
    await pool.query(`insert into task_estimate(task_id, human_hours, agent_hours, created_at) values ('T-1', 6, 2, '2026-01-01 10:01'), ('T-1', 4.5, null, '2026-01-01 10:04')`);
    await pool.query(`insert into pbi_estimate(pbi_id, human_hours, agent_hours, user_hours, created_at) values (7, 20, 8, null, '2026-01-01'), (7, 16, 5, 1.5, '2026-01-02 10:02')`);
    await pool.query("insert into run_result(run_id, status, body) values (1, 'complete', 'The plan.')");
    const db = drizzle(pool) as unknown as PowerLoomDb;

    const runs = await readFlowExecutionRuns(db, "FX-1");

    assert.deepEqual(runs.map((run) => run.runId), [1, 5, 7, 8, 2, 3]);
    assert.deepEqual(runs.map((run) => run.parentRunId), [null, 1, 5, 7, null, null]);
    assert.deepEqual(runs.map((run) => run.taskId), ["T-1", "T-1", "T-1", "T-1", "T-2", "T-1"]);
    assert.deepEqual(runs.map((run) => run.flowNodeId), ["plan", "plan", "plan", "plan", "plan", "plan"]);
    assert.deepEqual(runs.map((run) => run.resultBody), ["The plan.", null, null, null, null, null]);
    assert.deepEqual(runs.map((run) => run.resultItemsBody), [null, null, null, null, "Found two options.\n\nSecond finding.", null]);
    assert.deepEqual(runs.map((run) => run.isLiveSession), [false, true, true, true, false, false]);
    assert.deepEqual(runs.map((run) => run.outputs), [["PBI-7-planning v2", "T-2"], [], [], [], ["RT-1", "RT-2", "HT-1"], []]);
    assert.equal(runs[5].error, "boom");
    assert.deepEqual(runs.map((run) => run.estimate?.of), ["task", "task", "task", "task", "pbi", "task"]);
    assert.deepEqual(runs[4].estimate, { of: "pbi", humanHours: 16, agentHours: 5, userHours: 1.5 });
    const withoutBodies = await readFlowExecutionRuns(db, "FX-1", { bodies: false });

    assert.deepEqual(withoutBodies.map((run) => run.runId), [1, 5, 7, 8, 2, 3]);
    assert.deepEqual(withoutBodies.map((run) => [run.resultBody, run.resultItemsBody]), runs.map(() => [null, null]));
    assert.equal(withoutBodies[0].resultStatus, "complete");
    assert.equal((await readFlowExecutionRuns(db, "FX-2"))[0].estimate, null);
    assert.deepEqual((await readFlowExecutionRuns(db, "FX-2")).map((run) => run.runId), [4, 6]);
  } finally {
    await pool.end();
    await admin.query(`drop schema if exists ${namespace} cascade`).finally(() => admin.end());
  }
});
