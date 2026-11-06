import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { it } from "node:test";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import type { PowerLoomDb } from "@powerloom/db";
import { readFlowExecutionRuns } from "./flowRuns";

const databaseUrl = process.env.POWERLOOM_ACCESS_TEST_DATABASE_URL;

it("reads the runs of an execution's tasks with the result each wrote, the result items it made and its outputs", { skip: !databaseUrl }, async () => {
  const target = new URL(databaseUrl!);
  assert.equal(target.hostname, "127.0.0.1");
  assert.equal(target.pathname, "/synthetic_access");
  const namespace = `flowruns_${randomUUID().replaceAll("-", "")}`;
  const admin = new Pool({ connectionString: databaseUrl });
  const pool = new Pool({ connectionString: databaseUrl, options: `-c search_path=${namespace}` });

  try {
    await admin.query(`create schema ${namespace}`);
    await pool.query("create table local_item(id text primary key, kind text not null, title text not null, body text, data jsonb, created_at timestamptz not null default now())");
    await pool.query("create table agent_run(id bigserial primary key, stage text not null, item_id text, outcome text not null, error text, started_at timestamptz not null default now(), ended_at timestamptz, outputs jsonb)");
    await pool.query("create table run_result(id serial primary key, run_id bigint, status text not null, body text not null)");
    await pool.query(`insert into local_item(id, kind, title, body, data, created_at) values
      ('T-1', 'planning', 'Plan it', null, '{"flowExecutionId":"FX-1","flowNodeId":"plan","key":"FX-1:plan"}', '2026-01-01'),
      ('T-2', 'research', 'Research it', null, '{"flowExecutionId":"FX-1","flowNodeId":"plan"}', '2026-01-02'),
      ('T-3', 'planning', 'Other execution', null, '{"flowExecutionId":"FX-2","flowNodeId":"plan"}', '2026-01-03'),
      ('RT-1', 'research-result', 'Result', 'Found two options.', null, '2026-01-02 10:00'),
      ('RT-2', 'research-result', 'Result', 'Second finding.', null, '2026-01-02 11:00'),
      ('HT-1', 'human-task', 'Not a result', 'A question for you.', null, '2026-01-02 09:00')`);
    await pool.query(`insert into agent_run(id, stage, item_id, outcome, error, started_at, ended_at, outputs) values
      (1, 'planning', 'T-1', 'success', null, '2026-01-01 10:00', '2026-01-01 10:05', '["PBI-7-planning v2", "T-2"]'),
      (2, 'better-research', 'T-2', 'success', null, '2026-01-02 10:00', '2026-01-02 10:03', '["RT-1", "RT-2", "HT-1"]'),
      (3, 'planning', 'T-1', 'failed', 'boom', '2026-01-03 10:00', null, null),
      (4, 'planning', 'T-3', 'success', null, '2026-01-04 10:00', null, '[]')`);
    await pool.query("insert into run_result(run_id, status, body) values (1, 'complete', 'The plan.')");
    const db = drizzle(pool) as unknown as PowerLoomDb;

    const runs = await readFlowExecutionRuns(db, "FX-1");

    assert.deepEqual(runs.map((run) => run.runId), [1, 2, 3]);
    assert.deepEqual(runs.map((run) => run.taskId), ["T-1", "T-2", "T-1"]);
    assert.deepEqual(runs.map((run) => run.flowNodeId), ["plan", "plan", "plan"]);
    assert.deepEqual(runs.map((run) => run.resultBody), ["The plan.", null, null]);
    assert.deepEqual(runs.map((run) => run.resultItemsBody), [null, "Found two options.\n\nSecond finding.", null]);
    assert.deepEqual(runs.map((run) => run.outputs), [["PBI-7-planning v2", "T-2"], ["RT-1", "RT-2", "HT-1"], []]);
    assert.equal(runs[2].error, "boom");
  } finally {
    await pool.end();
    await admin.query(`drop schema if exists ${namespace} cascade`).finally(() => admin.end());
  }
});
