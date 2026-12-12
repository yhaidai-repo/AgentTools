import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { it } from "node:test";
import type { PowerLoomDb } from "@powerloom/db";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import { loadPbiResultSets } from "./resultVersions";

const databaseUrl = process.env.POWERLOOM_ACCESS_TEST_DATABASE_URL;

const TABLES = [
  "create table pbi_estimate(id serial primary key, pbi_id integer not null, run_id bigint, agent text not null, created_at timestamptz not null)",
  "create table refinement(id serial primary key, pbi_id integer not null, version integer not null, run_id bigint, created_at timestamptz not null)",
  "create table planning_snapshot(id serial primary key, pbi_id integer, version integer not null, run_id bigint, created_at timestamptz not null)",
  "create table implementation_snapshot(id serial primary key, pbi_id integer, version integer not null, run_id bigint, build jsonb not null, created_at timestamptz not null)",
  "create table design(id serial primary key, pbi_id integer not null, version integer not null, run_id bigint, created_at timestamptz not null)",
  "create table local_item(id text primary key, kind text not null, parent_id text, pbi_id integer, created_by_run bigint, status text not null, created_at timestamptz not null)",
  "create table agent_run(id bigserial primary key, stage text not null, pbi_id integer, item_id text, outcome text not null default 'success', started_at timestamptz not null default now())",
  "create table run_result(id serial primary key, run_id bigint, task_id text, pbi_id integer, agent text not null, status text not null, created_at timestamptz not null)",
  "create table code_review_version(id serial primary key, run_id bigint, pr_id integer, created_at timestamptz not null default now())",
];

const SEEDS = [
  "insert into agent_run(id, stage, pbi_id) values (1, 'better-refinement', 7), (2, 'planning', 7), (3, 'implementation', 7), (4, 'better-design', 7), (5, 'better-research', 7), (6, 'code-review', 7), (7, 'custom-agent', 7), (8, 'planning', 7), (9, 'other', 8)",
  "insert into pbi_estimate(id, pbi_id, run_id, agent, created_at) values (1, 7, 1, 'better-refinement', '2026-12-01T10:00:00Z')",
  "insert into refinement(id, pbi_id, version, run_id, created_at) values (1, 7, 1, 1, '2026-12-01T10:00:00Z')",
  "insert into planning_snapshot(id, pbi_id, version, run_id, created_at) values (1, 7, 1, 2, '2026-12-01T11:00:00Z')",
  `insert into implementation_snapshot(id, pbi_id, version, run_id, build, created_at) values (1, 7, 1, 3, '{"handOver":{"state":"ready"}}', '2026-12-01T12:00:00Z')`,
  "insert into design(id, pbi_id, version, run_id, created_at) values (1, 7, 1, 4, '2026-12-01T09:00:00Z')",
  "insert into local_item(id, kind, parent_id, pbi_id, created_by_run, status, created_at) values ('PT-7-1', 'research', null, 7, null, 'done', '2026-12-01T09:30:00Z'), ('RR-7-1', 'research-result', 'PT-7-1', 7, 5, 'done', '2026-12-01T13:00:00Z'), ('CT-7-1', 'custom-kind', null, 7, null, 'done', '2026-12-01T09:40:00Z')",
  "insert into code_review_version(run_id, pr_id) values (6, 50), (null, 50)",
  `insert into run_result(id, run_id, task_id, pbi_id, agent, status, created_at) values
    (1, 1, 'PT-7-1', 7, 'better-refinement', 'complete', '2026-12-01T10:00:00Z'),
    (2, 2, 'PT-7-1', 7, 'planning', 'complete', '2026-12-01T11:00:00Z'),
    (3, 3, 'PT-7-1', 7, 'implementation', 'complete', '2026-12-01T12:00:00Z'),
    (4, 4, 'PT-7-1', 7, 'better-design', 'complete', '2026-12-01T09:00:00Z'),
    (5, 5, 'PT-7-1', 7, 'better-research', 'complete', '2026-12-01T13:00:00Z'),
    (6, 6, 'PT-7-1', 7, 'code-review', 'complete', '2026-12-01T14:00:00Z'),
    (7, 7, 'PT-7-1', 7, 'custom-agent', 'complete', '2026-12-01T15:00:00Z'),
    (8, 8, 'PT-7-1', 7, 'planning', 'partial', '2026-12-01T16:00:00Z'),
    (9, null, 'PT-7-1', 7, 'planning', 'partial', '2026-12-01T17:00:00Z'),
    (10, 9, 'PT-8-1', 8, 'other', 'complete', '2026-12-01T18:00:00Z')`,
];

// The PBI's results page reads in a few at a time, and a run's result is hidden once its refinement, plan, build, design, research result or review shows.
it("reads a PBI's result sets with at most four queries at once, and leaves out the run results whose runs are shown as versions of the page", { skip: !databaseUrl }, async () => {
  const target = new URL(databaseUrl!);
  assert.equal(target.hostname, "127.0.0.1");
  assert.equal(target.pathname, "/synthetic_access");
  const namespace = `resultsets_${randomUUID().replaceAll("-", "")}`;
  const admin = new Pool({ connectionString: databaseUrl });
  const pool = new Pool({ connectionString: databaseUrl, options: `-c search_path=${namespace}` });

  try {
    await admin.query(`create schema ${namespace}`);

    for (const statement of [...TABLES, ...SEEDS]) {
      await pool.query(statement);
    }

    const counted = countingQueries(pool);
    const db = drizzle(pool) as unknown as PowerLoomDb;
    const sets = await loadPbiResultSets(db, 7);
    const runResults = sets.filter((set) => set.key.startsWith("run-"));

    assert.deepEqual(sets.map((set) => [set.key, set.versions.map((version) => version.label)]), [
      ["estimate", ["v1"]],
      ["refinement", ["v1"]],
      ["plan", ["v1"]],
      ["build", ["v1"]],
      ["design", ["v1"]],
      ["PT-7-1", ["v1"]],
      ["run-PT-7-1", ["RUN-7", "RUN-8", "#9"]],
    ]);
    assert.deepEqual(runResults.map((set) => set.versions.map((version) => version.runId)), [[7, 8, null]]);
    assert.equal(counted.total(), 9);
    assert.ok(counted.peak() <= 4, `${counted.peak()} queries ran at once`);
  } finally {
    await pool.end();
    await admin.query(`drop schema if exists ${namespace} cascade`).finally(() => admin.end());
  }
});

function countingQueries(pool: Pool): { total: () => number; peak: () => number } {
  const query = pool.query.bind(pool) as (...args: unknown[]) => Promise<unknown>;
  let running = 0;
  let peak = 0;
  let total = 0;

  (pool as unknown as { query: unknown }).query = async (...args: unknown[]) => {
    running++;
    total++;
    peak = Math.max(peak, running);

    try {
      return await query(...args);
    } finally {
      running--;
    }
  };

  return { total: () => total, peak: () => peak };
}
