import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { it } from "node:test";
import { Pool } from "pg";
import { BudgetGuard } from "./BudgetGuard";
import type { UsageRecord } from "./models/UsageRecord";
import type { UsageStore } from "./models/UsageStore";
import { PriceBook } from "./PriceBook";
import { JsonlUsageStore } from "./stores/JsonlUsageStore";
import { PostgresUsageStore } from "./stores/PostgresUsageStore";
import { UsageTracker } from "./UsageTracker";

// A max-turns Codex run (RUN-6139): 85k input and 10k output tokens, stopped before the provider's total came back.
function stoppedRun(runId: string, scope: string): UsageRecord {
  const tracker = new UsageTracker(runId, { scope }, new PriceBook());

  tracker.add({ runId, model: "gpt-6.1-sol", inputTokens: 85_000, outputTokens: 10_000, cacheReadTokens: 0, cacheWriteTokens: 0 });

  return tracker.finish({ outcome: "max-turns", turns: 121, usageComplete: false });
}

function finishedRun(runId: string, scope: string, costUsd: number): UsageRecord {
  return { ...new UsageTracker(runId, { scope }, new PriceBook()).finish({ outcome: "success", turns: 2 }), costUsd };
}

async function checkEstimatedSpend(store: UsageStore, scope: string): Promise<void> {
  const stopped = stoppedRun(`${scope}-stopped`, scope);

  assert.equal(stopped.accountingComplete, false);
  assert.ok(stopped.costUsd > 0);

  await store.saveRecord(stopped);
  await store.saveRecord(finishedRun(`${scope}-done`, scope, 0.25));

  const spend = await store.spendSince(new Date(0), { scope });

  assert.ok(Math.abs(spend.costUsd - (stopped.costUsd + 0.25)) < 1e-9, "the stopped run counts at its token cost");
  assert.equal(spend.estimatedRuns, 1);
  assert.equal(await store.costSince(new Date(0), { scope }), spend.costUsd);

  const open = new BudgetGuard({ perRunUsd: null, daily: [{ match: { scope }, limitUsd: spend.costUsd + 1 }] }, store);
  const reached = new BudgetGuard({ perRunUsd: null, daily: [{ match: { scope }, limitUsd: spend.costUsd }] }, store);

  assert.equal((await open.canStart({ scope })).allowed, true, "a stopped run with tokens doesn't make the period unverifiable");
  assert.equal((await reached.canStart({ scope })).allowed, false);
  assert.match((await reached.canStart({ scope })).reason!, /Daily budget reached/);

  const [totals] = await store.totals({ from: new Date(0), match: { scope } }, "scope");

  assert.equal(totals.estimatedRuns, 1);
  assert.equal(totals.accountingComplete, false);
  assert.ok(Math.abs(totals.costUsd - spend.costUsd) < 1e-9);
}

// A run stopped before its first token count has nothing to estimate from: it counts at $0, as an estimate, and holds nobody.
async function checkNothingToEstimateFrom(store: UsageStore, scope: string): Promise<void> {
  const empty = new UsageTracker(`${scope}-empty`, { scope }, new PriceBook()).finish({ outcome: "aborted", turns: 0, usageComplete: false });

  await store.saveRecord(empty);

  assert.deepEqual(await store.spendSince(new Date(0), { scope }), { costUsd: 0, estimatedRuns: 1 });
  assert.equal(await store.costSince(new Date(0), { scope }), 0);
  assert.equal((await new BudgetGuard({ perRunUsd: null, daily: [{ match: { scope }, limitUsd: 10 }] }, store).canStart({ scope })).allowed, true);
  assert.deepEqual((await store.spendByAgentSince(new Date(0))).get(`${scope}-agent`), undefined);
}

it("counts a max-turns run with tokens and no provider total at its token cost instead of blocking the budget (JSONL)", async (t) => {
  const folder = await mkdtemp(join(tmpdir(), "estimated-spend-"));

  t.after(() => rm(folder, { recursive: true, force: true }));

  await checkEstimatedSpend(new JsonlUsageStore(folder), randomUUID());
});

it("counts a run with neither tokens nor a reservation at $0 as an estimate instead of blocking the day (JSONL)", async (t) => {
  const folder = await mkdtemp(join(tmpdir(), "estimated-spend-"));

  t.after(() => rm(folder, { recursive: true, force: true }));

  await checkNothingToEstimateFrom(new JsonlUsageStore(folder), randomUUID());
});

const databaseUrl = process.env.AGENT_USAGE_TEST_DATABASE_URL;

async function onDatabase(run: (store: PostgresUsageStore, scope: string, pool: Pool) => Promise<void>): Promise<void> {
  assert.equal(new URL(databaseUrl!).hostname, "127.0.0.1");

  const pool = new Pool({ connectionString: databaseUrl });
  const scope = randomUUID();

  try {
    const store = new PostgresUsageStore(pool);

    await store.ensureSchema();
    await run(store, scope, pool);
  } finally {
    await pool.query("DELETE FROM agent_usage.usage_record WHERE labels ->> 'scope' = $1", [scope]).finally(() => pool.end());
  }
}

it("counts a max-turns run with tokens and no provider total at its token cost instead of blocking the budget (PostgreSQL)", { skip: !databaseUrl }, async () => {
  await onDatabase(checkEstimatedSpend);
});

it("counts a run with neither tokens nor a reservation at $0 as an estimate instead of blocking the day (PostgreSQL)", { skip: !databaseUrl }, async () => {
  await onDatabase(checkNothingToEstimateFrom);
});

it("counts a run with tokens at its reservation when that is larger (PostgreSQL)", { skip: !databaseUrl }, async () => {
  await onDatabase(async (store, scope, pool) => {
    await store.saveRecord(stoppedRun(`${scope}-stopped`, scope));
    await store.saveRecord(finishedRun(`${scope}-done`, scope, 1));

    const reserved = await pool.query("UPDATE agent_usage.usage_record SET budget_reservation_usd = 10 WHERE run_id = $1", [`${scope}-stopped`]);

    assert.equal(reserved.rowCount, 1);
    assert.deepEqual(await store.spendSince(new Date(0), { scope }), { costUsd: 11, estimatedRuns: 1 });
  });
});
