import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { afterEach, it, mock } from "node:test";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import type { AgentDefinition } from "@agenttools/config";
import type { PowerLoomDb } from "@powerloom/db";
import { depsOf, fakeConfig } from "../limits/fakes";
import { endTask } from "./endTask";
import { fakeTaskStatusApi } from "./fakeTaskStatusApi";
import { isLimitLoop } from "./limitLoop";

// The task's run history in a real database (the tables as the query reads them), so the streak is cut by the query itself.
const databaseUrl = process.env.POWERLOOM_ACCESS_TEST_DATABASE_URL;
const agent = { id: "planning", model: { provider: "openai-codex", model: "m" }, budgets: { dailyUsd: 5, perRunUsd: 1 }, options: {} } as unknown as AgentDefinition;
const idle = { runtimes: { get: () => ({ subscriptionUsage: async () => ({ windows: [] }) }) }, usageStore: { latestSubscription: async () => [] } };

afterEach(() => mock.restoreAll());

it("counts the limit streak from the task's last success or Re-run, in the database", { skip: !databaseUrl }, async () => {
  const target = new URL(databaseUrl!);

  assert.equal(target.hostname, "127.0.0.1");
  assert.equal(target.pathname, "/synthetic_access");

  const namespace = `limit_loop_${randomUUID().replaceAll("-", "")}`;
  const admin = new Pool({ connectionString: databaseUrl });
  const pool = new Pool({ connectionString: databaseUrl, options: `-c search_path=${namespace}` });
  let nextRun = 0;

  try {
    await admin.query(`create schema ${namespace}`);
    await pool.query("create table agent_run(id bigint primary key, item_id text, outcome text not null, started_at timestamptz not null, ended_at timestamptz)");
    await pool.query("create table status_history(id bigserial primary key, entity_kind text not null, entity_id text not null, from_status text, to_status text not null, at timestamptz not null default now(), actor text not null, run_id bigint)");
    await pool.query("create table local_item(id text primary key, status text not null)");

    const db = drizzle(pool) as unknown as PowerLoomDb;
    const minute = (offset: number) => new Date(Date.UTC(2026, 10, 10, 10, offset));
    const run = (task: string, outcome: string, offset: number) => pool.query("insert into agent_run(id, item_id, outcome, started_at, ended_at) values ($1, $2, $3, $4, $4)", [++nextRun, task, outcome, minute(offset)]);
    const reopen = (task: string, actor: string, offset: number) => pool.query("insert into status_history(entity_kind, entity_id, from_status, to_status, at, actor) values ('item', $1, 'blocked', 'open', $2, $3)", [task, minute(offset), actor]);
    const limitedRuns = async (task: string, count: number, from = 0) => { for (let index = 0; index < count; index++) await run(task, "rate-limited", from + index); };

    await limitedRuns("T-four", 4);
    await limitedRuns("T-three", 3);
    await limitedRuns("T-success", 2);
    await run("T-success", "success", 2);
    await limitedRuns("T-success", 3, 3);
    await limitedRuns("T-rerun", 2);
    await reopen("T-rerun", "human", 2);
    await limitedRuns("T-rerun", 3, 3);
    await limitedRuns("T-rerun-and-more", 2);
    await reopen("T-rerun-and-more", "human", 2);
    await limitedRuns("T-rerun-and-more", 4, 3);
    await limitedRuns("T-runner", 2);
    await reopen("T-runner", "agent-runner", 2);
    await limitedRuns("T-runner", 2, 3);
    await limitedRuns("T-failed", 2);
    await run("T-failed", "failed", 2);
    await limitedRuns("T-failed", 3, 3);

    assert.equal(await isLimitLoop(db, "T-four"), true);
    assert.equal(await isLimitLoop(db, "T-three"), false);
    assert.equal(await isLimitLoop(db, "T-success"), false);
    assert.equal(await isLimitLoop(db, "T-rerun"), false);
    assert.equal(await isLimitLoop(db, "T-rerun-and-more"), true);
    assert.equal(await isLimitLoop(db, "T-runner"), true);
    assert.equal(await isLimitLoop(db, "T-failed"), false);

    // The ending of a task: the fourth limit stop in a row is a failure and still holds the provider; the third is not.
    const api = fakeTaskStatusApi();
    const { config, saved } = fakeConfig();

    mock.method(globalThis, "fetch", api.fetcher);

    const resetsAt = new Date(Date.now() + 3_600_000);
    const stopped = (task: string) => endTask(depsOf({ db, config, powerloomUrl: "http://powerloom.test", ...idle }), agent, { id: task, attempts: 0 } as never, { runId: 1, outcome: "rate-limited", error: "limit", costUsd: 0, rateLimitResetsAt: resetsAt });

    await pool.query("insert into local_item(id, status) values ('T-three', 'in-progress'), ('T-four', 'in-progress')");

    await stopped("T-three");

    assert.deepEqual(api.calls.map((call) => [call.taskId, call.body.outcome]), [["T-three", "released"]]);
    assert.ok(saved.global.providerLimits?.["openai-codex"]);

    await stopped("T-four");

    assert.deepEqual(api.calls.slice(1).map((call) => [call.taskId, call.body.outcome]), [["T-four", "failed"]]);
    assert.ok(saved.global.providerLimits?.["openai-codex"]);
  } finally {
    await admin.query(`drop schema if exists ${namespace} cascade`).finally(() => Promise.all([admin.end(), pool.end()]));
  }
});
