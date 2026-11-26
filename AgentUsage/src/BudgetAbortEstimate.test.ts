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

// KI-029, RUN-7393: a planning run stopped at its $30 budget had booked $10.57; its running sub-agents' estimate made up
// the rest of what the guard counted, and the record has to hold that figure.
const UNBOOKED_USD = 20;

function trackerWithTokens(runId: string, scope: string): UsageTracker {
  const tracker = new UsageTracker(runId, { scope }, new PriceBook());

  tracker.add({ runId, model: "claude-opus-5-5", inputTokens: 100_000, outputTokens: 20_000, cacheReadTokens: 0, cacheWriteTokens: 0 });

  return tracker;
}

function budgetAbortedRun(runId: string, scope: string): UsageRecord {
  return trackerWithTokens(runId, scope).finish({ outcome: "budget-exceeded", turns: 40, usageComplete: true, unbookedSubSessionUsd: UNBOOKED_USD });
}

it("records a budget-aborted run at its booked cost plus the running sub-agents' estimate, marked as an estimate", () => {
  const booked = trackerWithTokens("booked", "s").costUsd;
  const record = budgetAbortedRun("aborted", "s");

  assert.ok(booked > 0);
  assert.ok(Math.abs(record.costUsd - (booked + UNBOOKED_USD)) < 1e-9);
  assert.equal(record.bookedCostUsd, booked);
  assert.equal(record.accountingComplete, false);
});

it("leaves a run without unbooked sub-agent spend as before", () => {
  const tracker = trackerWithTokens("normal", "s");
  const record = tracker.finish({ outcome: "success", turns: 3, usageComplete: true, unbookedSubSessionUsd: 0 });

  assert.equal(record.costUsd, tracker.costUsd);
  assert.equal("bookedCostUsd" in record, false);
  assert.equal(record.accountingComplete, true);
});

async function checkBudgetAbortCounts(store: UsageStore, scope: string): Promise<void> {
  const aborted = budgetAbortedRun(`${scope}-aborted`, scope);

  await store.saveRecord(aborted);

  const [saved] = await store.records({ from: new Date(0), match: { scope } }, 1);

  assert.ok(Math.abs(saved.costUsd - aborted.costUsd) < 1e-6, "the run's cost holds the estimate");
  assert.ok(Math.abs(saved.bookedCostUsd! - aborted.bookedCostUsd!) < 1e-6, "the booked part is kept apart");

  const spend = await store.spendSince(new Date(0), { scope });
  const [totals] = await store.totals({ from: new Date(0), match: { scope } }, "scope");

  assert.ok(Math.abs(spend.costUsd - aborted.costUsd) < 1e-6, "the daily budget counts the estimate");
  assert.equal(spend.estimatedRuns, 1);
  assert.ok(Math.abs(totals.costUsd - aborted.costUsd) < 1e-6, "the usage figures count the estimate");
  assert.equal(totals.estimatedRuns, 1);

  const reached = new BudgetGuard({ perRunUsd: null, daily: [{ match: { scope }, limitUsd: aborted.bookedCostUsd! + 1 }] }, store);

  assert.equal((await reached.canStart({ scope })).allowed, false, "a day the booked cost alone wouldn't reach is reached");
}

it("counts a budget-aborted run's estimate in its record, the usage totals and the daily budget (JSONL)", async (t) => {
  const folder = await mkdtemp(join(tmpdir(), "budget-abort-estimate-"));

  t.after(() => rm(folder, { recursive: true, force: true }));

  await checkBudgetAbortCounts(new JsonlUsageStore(folder), randomUUID());
});

const databaseUrl = process.env.AGENT_USAGE_TEST_DATABASE_URL;

it("counts a budget-aborted run's estimate in its record, the usage totals and the daily budget (PostgreSQL)", { skip: !databaseUrl }, async () => {
  assert.equal(new URL(databaseUrl!).hostname, "127.0.0.1");

  const pool = new Pool({ connectionString: databaseUrl });
  const scope = randomUUID();

  try {
    const store = new PostgresUsageStore(pool);

    await store.ensureSchema();
    await checkBudgetAbortCounts(store, scope);
  } finally {
    await pool.query("DELETE FROM agent_usage.usage_record WHERE labels ->> 'scope' = $1", [scope]).finally(() => pool.end());
  }
});
