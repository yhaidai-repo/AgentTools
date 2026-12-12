import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { UsageRecord } from "./models/UsageRecord";
import { subscriptionStatus } from "./subscription";
import { runSubscriptionShares, subscriptionPeriods } from "./subscriptionPeriods";

const RESETS_AT = "2026-12-14T00:00:00.000Z";

function recordOf(id: number, start: number, end: number, costUsd: number, resetsAt: string | null = RESETS_AT): UsageRecord {
  const at = new Date(Date.UTC(2026, 11, 10, id));

  return {
    runId: String(id), labels: { agent: "worker" }, startedAt: at, endedAt: new Date(at.getTime() + 1), durationMs: 1, turns: 1, outcome: "success", error: null,
    inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0, costUsd, providerCostUsd: null, models: [],
    subscription: [{ provider: "claude", window: "weekly", label: "Weekly", startUtilization: start, endUtilization: end, resetsAt }],
  };
}

describe("subscriptionPeriods", () => {
  it("puts the runs of one period together, from the first start to the last end", () => {
    const [period] = subscriptionPeriods([recordOf(3, 0.3, 0.5, 1), recordOf(2, 0.1, 0.3, 1), recordOf(1, 0.1, 0.2, 2)]);

    assert.deepEqual(period.runIds, ["3", "2", "1"]);
    assert.equal(period.costUsd, 4);
    assert.equal(Math.round(period.change * 100), 40);
  });

  it("keeps a period apart from the next one that resets later", () => {
    const periods = subscriptionPeriods([recordOf(2, 0, 0.1, 1, "2026-12-21T00:00:00.000Z"), recordOf(1, 0.5, 0.9, 1)]);

    assert.equal(periods.length, 2);
  });

  it("shares a period's change by each run's cost", () => {
    const shares = runSubscriptionShares([recordOf(2, 0, 0.5, 3), recordOf(1, 0, 0.5, 1)]);

    assert.deepEqual(shares.map((share) => Math.round(share.share * 1000)), [375, 125]);
  });
});

describe("subscriptionStatus", () => {
  it("reads each window's period change from the latest run's reset time", () => {
    const [status] = subscriptionStatus([recordOf(3, 0.5, 0.6, 1), recordOf(2, 0.1, 0.5, 1), recordOf(1, 0, 0.1, 1, "2026-12-07T00:00:00.000Z")]);

    assert.equal(status.windows.length, 1);
    assert.equal(Math.round(status.windows[0].share * 100), 50);
  });

  it("matches a window without a reset time to the period without one", () => {
    const [status] = subscriptionStatus([recordOf(1, 0.2, 0.4, 1, null)]);

    assert.equal(Math.round(status.windows[0].share * 100), 20);
  });
});
