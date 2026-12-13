import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { it } from "node:test";
import { BudgetGuard, JsonlUsageStore, PriceBook, UsageTracker } from "@agenttools/usage";
import { loadRunTotals } from "./agentTotals";
import { spendToday, spentToday, spentTodayByAgent } from "./budgetUsage";

it("counts a run with no token data at $0 as an estimate: display totals say so, the daily budget stays open", async (t) => {
  const folder = await mkdtemp(join(tmpdir(), "core-accounting-"));

  t.after(() => rm(folder, { recursive: true, force: true }));

  const store = new JsonlUsageStore(folder);
  const tracker = new UsageTracker("1", { agent: "synthetic", run: "1" }, new PriceBook());
  const record = tracker.finish({ outcome: "failed", turns: 2, usageComplete: false });

  await store.saveRecord(record);

  assert.deepEqual(await spendToday(store, { agent: "synthetic" }), { costUsd: 0, estimatedRuns: 1 });
  assert.equal(await spentToday(store, { agent: "synthetic" }), 0);
  assert.equal((await spentTodayByAgent(store, ["synthetic", "other"])).get("synthetic"), 0);
  assert.equal((await spentTodayByAgent(store, ["synthetic", "other"])).get("other"), 0);

  const totals = await loadRunTotals(store, [{ id: 1, startedAt: record.startedAt, endedAt: record.endedAt }]);
  const guard = new BudgetGuard({ perRunUsd: null, daily: [{ match: { agent: "synthetic" }, limitUsd: 1 }] }, store);

  assert.equal(totals.accountingComplete, false);
  assert.equal((await guard.canStart({ agent: "synthetic" })).allowed, true);
});

it("counts a run stopped before its final usage came back at its token cost, so one run doesn't make the day unknown", async (t) => {
  const folder = await mkdtemp(join(tmpdir(), "core-estimated-"));

  t.after(() => rm(folder, { recursive: true, force: true }));

  const store = new JsonlUsageStore(folder);
  const tracker = new UsageTracker("2", { agent: "synthetic", run: "2" }, new PriceBook());

  tracker.add({ runId: "2", model: "gpt-6.1-sol", inputTokens: 85_000, outputTokens: 10_000, cacheReadTokens: 0, cacheWriteTokens: 0 });

  const record = tracker.finish({ outcome: "max-turns", turns: 121, usageComplete: false });

  await store.saveRecord(record);

  const spend = await spendToday(store, { agent: "synthetic" });

  assert.ok(record.costUsd > 0);
  assert.deepEqual(spend, { costUsd: record.costUsd, estimatedRuns: 1 });
  assert.equal(await spentToday(store, { agent: "synthetic" }), record.costUsd);
  assert.equal((await spentTodayByAgent(store, ["synthetic"])).get("synthetic"), record.costUsd);

  const totals = await loadRunTotals(store, [{ id: 2, startedAt: record.startedAt, endedAt: record.endedAt }]);
  const guard = new BudgetGuard({ perRunUsd: null, daily: [{ match: { agent: "synthetic" }, limitUsd: record.costUsd + 1 }] }, store);

  assert.equal(totals.accountingComplete, false);
  assert.equal(totals.costUsd, record.costUsd);
  assert.equal((await guard.canStart({ agent: "synthetic" })).allowed, true);
});
