import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { UsageRecord, UsageStore } from "@agenttools/usage";
import { loadRunTotals } from "./agentTotals";

const MINUTE_MS = 60_000;
const START = new Date("2026-12-01T08:00:00Z");
const NOW = new Date("2026-12-01T20:00:00Z");

function after(minutes: number): Date {
  return new Date(START.getTime() + minutes * MINUTE_MS);
}

function recordOf(runId: string, durationMs: number): UsageRecord {
  return { runId, labels: { agent: "worker" }, startedAt: START, endedAt: after(1), durationMs, turns: 1, outcome: "success", error: null, inputTokens: 10, outputTokens: 20, cacheReadTokens: 30, cacheWriteTokens: 40, costUsd: 5, providerCostUsd: null, accountingComplete: true, models: [], subscription: [] };
}

function storeOf(records: UsageRecord[]): UsageStore {
  return { records: async () => records } as unknown as UsageStore;
}

describe("what the runs of a work item spent", () => {
  it("adds the runs' own clock as the time and keeps the provider's working time apart", async () => {
    const runs = [
      { id: 1, startedAt: START, endedAt: after(133) },
      { id: 2, startedAt: after(200), endedAt: after(263) },
    ];
    const records = [recordOf("1", 45 * MINUTE_MS), recordOf("2", 45 * MINUTE_MS)];

    const totals = await loadRunTotals(storeOf(records), runs, NOW);

    assert.equal(totals.durationMs, (133 + 63) * MINUTE_MS);
    assert.equal(totals.workingMs, 90 * MINUTE_MS);
    assert.equal(totals.runs, 2);
    assert.equal(totals.tokens, 200);
    assert.equal(totals.costUsd, 10);
  });

  it("counts a run that still goes to now and adds no cost for it", async () => {
    const runs = [
      { id: 1, startedAt: START, endedAt: after(60) },
      { id: 2, startedAt: after(600), endedAt: null },
    ];

    const totals = await loadRunTotals(storeOf([recordOf("1", 30 * MINUTE_MS)]), runs, NOW);

    assert.equal(totals.durationMs, 60 * MINUTE_MS + (NOW.getTime() - after(600).getTime()));
    assert.equal(totals.workingMs, 30 * MINUTE_MS);
    assert.equal(totals.runs, 1);
    assert.equal(totals.costUsd, 5);
  });

  it("is all zeros without runs", async () => {
    assert.deepEqual(await loadRunTotals(storeOf([]), [], NOW), { runs: 0, tokens: 0, costUsd: 0, durationMs: 0, workingMs: 0 });
  });
});
