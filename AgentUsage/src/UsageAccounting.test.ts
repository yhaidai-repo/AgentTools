import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { it } from "node:test";
import { Pool } from "pg";
import { BudgetGuard } from "./BudgetGuard";
import { PriceBook } from "./PriceBook";
import type { UsageStore } from "./models/UsageStore";
import { JsonlUsageStore } from "./stores/JsonlUsageStore";
import { PostgresUsageStore } from "./stores/PostgresUsageStore";
import { UsageTracker } from "./UsageTracker";

async function checkIncomplete(store: UsageStore, scope: string): Promise<void> {
  const tracker = new UsageTracker(`incomplete-${scope}`, { scope }, new PriceBook());
  const record = tracker.finish({ outcome: "failed", turns: 2, usageComplete: false });
  assert.equal(record.costUsd, 0);
  assert.equal(record.accountingComplete, false);
  await store.saveRecord(record);
  const guard = new BudgetGuard({ perRunUsd: null, daily: [{ match: { scope }, limitUsd: 10 }] }, store);
  assert.equal((await guard.canStart({ scope })).allowed, true, "a run with no token data counts at $0, as an estimate");
  const query = { from: new Date(0), match: { scope } };
  assert.equal((await store.records(query, 10))[0].accountingComplete, false);
  assert.equal((await store.totals(query, "scope"))[0].accountingComplete, false);
  assert.equal((await store.totals(query, "scope"))[0].estimatedRuns, 1);
  assert.deepEqual(await store.spendSince(query.from, query.match), { costUsd: 0, estimatedRuns: 1 });
  const unrelated = new BudgetGuard({ perRunUsd: null, daily: [{ match: { scope: "other" }, limitUsd: 10 }] }, store);
  assert.equal((await unrelated.canStart({ scope: "other" })).allowed, true);
}

it("persists incomplete usage and counts it at $0 as an estimate for JSONL daily budgets", async (t) => {
  const folder = await mkdtemp(join(tmpdir(), "usage-accounting-"));
  t.after(() => rm(folder, { recursive: true, force: true }));
  await checkIncomplete(new JsonlUsageStore(folder), randomUUID());
});

it("keeps measured normal accounting available for successful runs", () => {
  const tracker = new UsageTracker("measured", {}, new PriceBook());
  tracker.add({ runId: "measured", model: "gpt-6.1-sol", inputTokens: 1000, outputTokens: 500, cacheReadTokens: 0, cacheWriteTokens: 0 });
  const record = tracker.finish({ outcome: "success", turns: 1, usageComplete: true });
  assert.equal(record.accountingComplete, true);
  assert.ok(record.costUsd > 0);
});

// RUN-7906: the price book priced a haiku-5-5 run at $0.008 while the provider's total for it was $0.146, so the runs list and the trace
// showed two costs. A run that ended with its final usage costs what the provider reports, everywhere.
function haikuRun(): UsageTracker {
  const tracker = new UsageTracker("haiku", {}, new PriceBook());

  tracker.add({ runId: "haiku", model: "claude-haiku-5-5", inputTokens: 6, outputTokens: 1474, cacheReadTokens: 56848, cacheWriteTokens: 29645 });

  return tracker;
}

it("counts a finished run at the cost the provider reports, not at the price book's estimate", () => {
  const book = haikuRun().costUsd;
  const record = haikuRun().finish({ outcome: "success", turns: 3, usageComplete: true, providerCostUsd: 0.145897 });

  assert.ok(book < 0.01);
  assert.equal(record.costUsd, 0.145897);
  assert.equal(record.providerCostUsd, 0.145897);
});

it("counts a run at the price book's estimate when the provider reports no total, a zero one or an incomplete usage", () => {
  const book = haikuRun().costUsd;

  assert.equal(haikuRun().finish({ outcome: "success", turns: 3, usageComplete: true }).costUsd, book);
  assert.equal(haikuRun().finish({ outcome: "success", turns: 3, usageComplete: true, providerCostUsd: 0 }).costUsd, book);
  assert.equal(haikuRun().finish({ outcome: "aborted", turns: 3, usageComplete: false, providerCostUsd: 0.3 }).costUsd, book);
});

it("keeps the estimate for running sub-agents of a budget abort on top of the booked cost", () => {
  const record = haikuRun().finish({ outcome: "budget-exceeded", turns: 3, usageComplete: true, providerCostUsd: 0.3, unbookedSubSessionUsd: 0.5 });

  assert.equal(record.costUsd, haikuRun().costUsd + 0.5);
  assert.equal(record.bookedCostUsd, haikuRun().costUsd);
});

const databaseUrl = process.env.AGENT_USAGE_TEST_DATABASE_URL;
it("persists incomplete accounting through PostgreSQL and counts it at $0 as an estimate for daily budgets", { skip: !databaseUrl }, async () => {
  assert.equal(new URL(databaseUrl!).hostname, "127.0.0.1");
  const pool = new Pool({ connectionString: databaseUrl });
  const store = new PostgresUsageStore(pool);
  const scope = randomUUID();
  try {
    await store.ensureSchema();
    await store.ensureSchema();
    await checkIncomplete(store, scope);
  } finally {
    await pool.query("DELETE FROM agent_usage.usage_record WHERE run_id = $1", [`incomplete-${scope}`]).finally(() => pool.end());
  }
});

it("counts a run the provider refused before any model activity as complete at $0, so it doesn't hold the daily budget", async (t) => {
  const folder = await mkdtemp(join(tmpdir(), "usage-zero-"));
  t.after(() => rm(folder, { recursive: true, force: true }));

  const store = new JsonlUsageStore(folder);
  const scope = randomUUID();
  const record = new UsageTracker(`zero-${scope}`, { scope }, new PriceBook()).finish({ outcome: "rate-limited", turns: 0, error: "You've hit your usage limit.", usageComplete: false, refusedBeforeModel: true });

  assert.equal(record.accountingComplete, true);
  assert.equal(record.costUsd, 0);

  await store.saveRecord(record);
  const guard = new BudgetGuard({ perRunUsd: null, daily: [{ match: { scope }, limitUsd: 10 }] }, store);

  assert.equal((await guard.canStart({ scope })).allowed, true);
});

it("keeps a run without a provider total incomplete unless the runtime says it was refused before any model activity", () => {
  const stopped = new UsageTracker("stopped", {}, new PriceBook()).finish({ outcome: "aborted", turns: 0, usageComplete: false });
  const withTokens = new UsageTracker("tokens", {}, new PriceBook());

  withTokens.add({ runId: "tokens", model: "gpt-6.1-sol", inputTokens: 10, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0 });

  assert.equal(stopped.accountingComplete, false);
  assert.equal(withTokens.finish({ outcome: "failed", turns: 0, usageComplete: false, refusedBeforeModel: true }).accountingComplete, false);
  assert.equal(new UsageTracker("turn", {}, new PriceBook()).finish({ outcome: "failed", turns: 1, usageComplete: false }).accountingComplete, false);
});

it("does not count a run a usage limit stopped as a failure in the totals", async (t) => {
  const folder = await mkdtemp(join(tmpdir(), "usage-limit-totals-"));
  t.after(() => rm(folder, { recursive: true, force: true }));

  const store = new JsonlUsageStore(folder);
  const scope = randomUUID();

  for (const outcome of ["rate-limited", "failed"] as const) {
    await store.saveRecord(new UsageTracker(`${outcome}-${scope}`, { scope }, new PriceBook()).finish({ outcome, turns: 0, usageComplete: true }));
  }

  const [totals] = await store.totals({ from: new Date(0), match: { scope } }, "scope");

  assert.equal(totals.runs, 2);
  assert.equal(totals.failures, 1);
});

it("reads the latest run's subscription windows of one provider through PostgreSQL", { skip: !databaseUrl }, async () => {
  assert.equal(new URL(databaseUrl!).hostname, "127.0.0.1");

  const pool = new Pool({ connectionString: databaseUrl });
  const store = new PostgresUsageStore(pool);
  const provider = `provider-${randomUUID()}`;
  const window = (name: string, endUtilization: number, resetsAt: string) => ({ provider, window: name, label: name, startUtilization: 0, endUtilization, resetsAt });
  const record = (runId: string, endedAt: string, subscription: ReturnType<typeof window>[]) => ({ ...new UsageTracker(runId, {}, new PriceBook()).finish({ outcome: "success", turns: 1 }), endedAt: new Date(endedAt), subscription });

  try {
    await store.ensureSchema();
    await store.saveRecord(record(`${provider}-old`, "2026-11-09T10:00:00Z", [window("5-hour", 0.4, "2026-11-09T15:00:00Z")]));
    await store.saveRecord(record(`${provider}-new`, "2026-11-10T09:00:00Z", [window("5-hour", 1, "2026-11-10T12:00:00Z"), window("weekly", 0.3, "2026-11-14T00:00:00Z")]));

    const latest = await store.latestSubscription(provider, new Date("2026-11-01T00:00:00Z"));

    assert.deepEqual(latest.map((usage) => [usage.window, usage.endUtilization]), [["5-hour", 1], ["weekly", 0.3]]);
    assert.deepEqual(await store.latestSubscription(provider, new Date("2026-11-11T00:00:00Z")), []);
    assert.deepEqual(await store.latestSubscription(`${provider}-none`, new Date(0)), []);
  } finally {
    await pool.query("DELETE FROM agent_usage.usage_record WHERE run_id LIKE $1", [`${provider}-%`]).finally(() => pool.end());
  }
});
