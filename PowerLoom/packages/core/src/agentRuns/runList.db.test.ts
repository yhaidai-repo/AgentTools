import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { describe, it } from "node:test";
import type { UsageStore } from "@agenttools/usage";
import type { PowerLoomDb } from "@powerloom/db";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import { loadRunCounts } from "../agentStats/runCounts";
import { isRerunnableTask } from "../rerunTask";
import { loadRunList, loadRunOutcomeCounts, loadRunRows } from "./runList";

const databaseUrl = process.env.POWERLOOM_ACCESS_TEST_DATABASE_URL;
const FROM = new Date("2026-12-01T00:00:00Z");
const EVERY_RUN = { agent: "", range: "all", outcome: "" };
const usage = { records: async () => [] } as unknown as UsageStore;

async function seed(pool: Pool): Promise<void> {
  await pool.query("create table work_item(ado_id integer primary key, vault text not null)");
  await pool.query("create table flow_execution(id text primary key, flow_id text not null, status text not null)");
  await pool.query("create table local_item(id text primary key, title text not null, pbi_id integer, status text not null, assignee text not null, kind text not null, attempts integer not null default 0, held_by jsonb not null default '[]', flow_execution_id text, data jsonb, vault text not null)");
  await pool.query("create table agent_run(id bigint primary key, stage text not null, pbi_id integer, item_id text, parent_run_id bigint, continues_run_id bigint, prompt_version text, model text, started_at timestamptz not null, ended_at timestamptz, outcome text not null, error text)");
  await pool.query("insert into work_item values (5, 'alpha')");
  await pool.query("insert into flow_execution values ('FX-1', 'FL-1', 'done')");
  await pool.query("insert into local_item(id, title, pbi_id, status, assignee, kind, data, vault) values ('AT-1', 'plain', 5, 'done', 'agent:coordinator', 'agent-task', '{\"key\":\"x\",\"big\":\"yyyy\"}', 'alpha'), ('AT-2', 'for a flow', 5, 'blocked', 'agent:coordinator', 'agent-task', '{\"forFlow\":\"FL-1\"}', 'alpha')");
  await pool.query("update local_item set flow_execution_id = 'FX-1' where id = 'AT-1'");
  await pool.query(`insert into agent_run(id, stage, pbi_id, item_id, started_at, outcome, error, model) values
    (1, 'coordinator', 5, 'AT-1', '2026-12-05T00:00:00Z', 'success', null, 'm1'),
    (2, 'coordinator', 5, 'AT-2', '2026-12-06T00:00:00Z', 'error', 'boom', null),
    (3, 'coordinator', 5, null, '2026-12-07T00:00:00Z', 'running', null, null),
    (4, 'planner', 5, null, '2026-12-08T00:00:00Z', 'aborted', null, null),
    (5, 'planner', 5, null, '2026-12-09T00:00:00Z', 'budget-exceeded', null, null),
    (6, 'planner', 5, null, '2026-12-10T00:00:00Z', 'no-op', null, null),
    (7, 'coordinator', 5, null, '2026-11-01T00:00:00Z', 'success', null, null),
    (8, 'sync', 5, null, '2026-12-05T00:00:00Z', 'success', null, null),
    (9, 'coordinator', null, null, '2026-12-05T00:00:00Z', 'success', null, null)`);
}

async function withSchema(run: (db: PowerLoomDb) => Promise<void>): Promise<void> {
  const target = new URL(databaseUrl!);
  assert.equal(target.hostname, "127.0.0.1");
  assert.equal(target.pathname, "/synthetic_access");
  const namespace = `runlist_${randomUUID().replaceAll("-", "")}`;
  const admin = new Pool({ connectionString: databaseUrl });
  const pool = new Pool({ connectionString: databaseUrl, options: `-c search_path=${namespace}` });

  try {
    await admin.query(`create schema ${namespace}`);
    await seed(pool);
    await run(drizzle(pool) as unknown as PowerLoomDb);
  } finally {
    await pool.end();
    await admin.query(`drop schema if exists ${namespace} cascade`).finally(() => admin.end());
  }
}

describe("run counts and the runs list against a database", { skip: !databaseUrl }, () => {
  it("counts the vault's runs per agent in the period only", async () => {
    await withSchema(async (db) => {
      const counts = await loadRunCounts(db, FROM, "alpha");

      assert.deepEqual([...counts.keys()].sort(), ["coordinator", "planner"]);
      assert.deepEqual(counts.get("coordinator"), { stage: "coordinator", runs: 3, running: 1, failures: 1, lastStartedAt: new Date("2026-12-07"), lastOutcome: "running" });
      assert.equal(counts.get("planner")!.runs, 3);
      assert.equal(counts.get("planner")!.failures, 0);
    });
  });

  it("counts the pills per outcome and per group", async () => {
    await withSchema(async (db) => {
      const byOutcome = await loadRunOutcomeCounts(db, EVERY_RUN, FROM, "alpha");
      const { counts, total } = await loadRunList(db, usage, EVERY_RUN, FROM, "alpha", { outcome: "" });

      assert.equal(byOutcome.get("success"), 1);
      assert.deepEqual(counts, { all: 6, running: 1, failed: 1, stopped: 2, succeeded: 2 });
      assert.equal(total, 6);
    });
  });

  it("pages in the database: newest first, an offset, and a page held to the pages there are", async () => {
    await withSchema(async (db) => {
      const request = { outcome: "", size: "25" };
      const first = await loadRunList(db, usage, EVERY_RUN, FROM, "alpha", request);
      const second = await loadRunRows(db, usage, EVERY_RUN, FROM, "alpha", { outcomes: null, limit: 2, offset: 2 });
      const beyond = await loadRunList(db, usage, EVERY_RUN, FROM, "alpha", { ...request, page: "9" });

      assert.deepEqual(first.rows.map((row) => row.run.id), [6, 5, 4, 3, 2, 1]);
      assert.deepEqual(second.map((row) => row.run.id), [4, 3]);
      assert.deepEqual([beyond.page, beyond.pages], [1, 1]);
    });
  });

  it("lists only the runs of the chosen outcome group", async () => {
    await withSchema(async (db) => {
      const stopped = await loadRunList(db, usage, EVERY_RUN, FROM, "alpha", { outcome: "stopped" });
      const failed = await loadRunList(db, usage, { ...EVERY_RUN, agent: "planner" }, FROM, "alpha", { outcome: "failed" });

      assert.deepEqual(stopped.rows.map((row) => row.run.id), [5, 4]);
      assert.equal(stopped.total, 2);
      assert.deepEqual([failed.rows.length, failed.total], [0, 0]);
    });
  });

  it("gives a row its task with the facts the Re-run rule reads", async () => {
    await withSchema(async (db) => {
      const rows = await loadRunRows(db, usage, EVERY_RUN, FROM, "alpha", { outcomes: null, limit: 10, offset: 0 });
      const plain = rows.find((row) => row.run.id === 1)!;
      const forFlow = rows.find((row) => row.run.id === 2)!;
      const noTask = rows.find((row) => row.run.id === 3)!;

      assert.equal(noTask.task, null);
      assert.equal(plain.task!.data, null);
      assert.equal(plain.task!.inFinishedExecution, true);
      assert.equal(plain.task!.flowExecutionId, "FX-1");
      assert.deepEqual(forFlow.task!.data, { forFlow: "FL-1" });
      assert.equal(forFlow.task!.inFinishedExecution, false);
      assert.equal(isRerunnableTask(plain.task!), false);
      assert.equal(isRerunnableTask(forFlow.task!), false);
      assert.deepEqual([plain.run.model, forFlow.run.error], ["m1", "boom"]);
    });
  });
});
