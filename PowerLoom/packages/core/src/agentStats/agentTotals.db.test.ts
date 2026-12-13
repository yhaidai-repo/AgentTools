import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { describe, it } from "node:test";
import type { UsageRecord, UsageStore } from "@agenttools/usage";
import type { PowerLoomDb } from "@powerloom/db";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import { loadAgentTotals } from "./agentTotals";

const databaseUrl = process.env.POWERLOOM_ACCESS_TEST_DATABASE_URL;
const FROM = new Date("2026-12-01T00:00:00Z");
const NOW = new Date("2026-12-10T12:00:00Z");
const MINUTE_MS = 60_000;

function recordOf(runId: string, agent: string, durationMs: number): UsageRecord {
  return { runId, labels: { agent }, startedAt: FROM, endedAt: FROM, durationMs, turns: 1, outcome: "success", error: null, inputTokens: 10, outputTokens: 20, cacheReadTokens: 30, cacheWriteTokens: 40, costUsd: 5, providerCostUsd: null, accountingComplete: true, models: [], subscription: [] };
}

function storeOf(records: UsageRecord[]): UsageStore {
  return { records: async (query: { runIds: string[] }) => records.filter((record) => query.runIds.includes(record.runId)) } as unknown as UsageStore;
}

async function seed(pool: Pool): Promise<void> {
  await pool.query("create table work_item(ado_id integer primary key, vault text not null)");
  await pool.query("create table local_item(id text primary key, vault text not null)");
  await pool.query("create table agent_run(id bigint primary key, stage text not null, pbi_id integer, item_id text, parent_run_id bigint, started_at timestamptz not null, ended_at timestamptz)");
  await pool.query("insert into work_item values (5, 'alpha'), (6, 'beta')");
  await pool.query(`insert into agent_run(id, stage, pbi_id, started_at, ended_at) values
    (1, 'coordinator', 5, '2026-12-05T08:00:00Z', '2026-12-05T10:13:00Z'),
    (2, 'coordinator', 5, '2026-12-05T12:00:00Z', '2026-12-05T13:03:00Z'),
    (3, 'planner', 5, '2026-12-10T11:00:00Z', null),
    (4, 'sync', 5, '2026-12-05T08:00:00Z', '2026-12-05T20:00:00Z'),
    (5, 'coordinator', 6, '2026-12-05T08:00:00Z', '2026-12-05T20:00:00Z'),
    (6, 'coordinator', 5, '2026-11-01T08:00:00Z', '2026-11-01T20:00:00Z')`);
}

async function withSchema(run: (db: PowerLoomDb) => Promise<void>): Promise<void> {
  const target = new URL(databaseUrl!);

  assert.equal(target.hostname, "127.0.0.1");
  assert.equal(target.pathname, "/synthetic_access");

  const namespace = `agent_totals_${randomUUID().replaceAll("-", "")}`;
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

describe("per-agent totals against a database", { skip: !databaseUrl }, () => {
  it("adds the vault's runs' own clock per agent and the provider's working time apart, a running run counted to now", async () => {
    const store = storeOf([recordOf("1", "coordinator", 45 * MINUTE_MS), recordOf("2", "coordinator", 45 * MINUTE_MS), recordOf("5", "coordinator", MINUTE_MS)]);

    await withSchema(async (db) => {
      const totals = await loadAgentTotals(db, store, FROM, "alpha", NOW);
      const coordinator = totals.get("coordinator");

      assert.equal(coordinator?.durationMs, (133 + 63) * MINUTE_MS);
      assert.equal(coordinator?.workingMs, 90 * MINUTE_MS);
      assert.equal(coordinator?.runs, 2);
      assert.equal(coordinator?.costUsd, 10);
      assert.deepEqual(totals.get("planner"), { runs: 0, tokens: 0, costUsd: 0, durationMs: 60 * MINUTE_MS, workingMs: 0 });
      assert.equal(totals.has("sync"), false);
    });
  });
});
