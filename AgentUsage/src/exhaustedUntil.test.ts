import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { it } from "node:test";
import { exhaustedUntil } from "./exhaustedUntil";
import type { SubscriptionUsage } from "./models/SubscriptionUsage";
import { PriceBook } from "./PriceBook";
import { JsonlUsageStore } from "./stores/JsonlUsageStore";
import { UsageTracker } from "./UsageTracker";

const now = new Date("2026-11-10T10:00:00Z");

function window(name: string, endUtilization: number, resetsAt: string | null): SubscriptionUsage {
  return { provider: "openai-codex", window: name, label: name, startUtilization: 0.5, endUtilization, resetsAt };
}

it("is the latest reset of the used-up windows", () => {
  const windows = [window("5-hour", 1, "2026-11-10T12:00:00Z"), window("weekly", 1, "2026-11-14T00:00:00Z"), window("other", 0.4, "2026-11-20T00:00:00Z")];

  assert.equal(exhaustedUntil(windows, now)?.toISOString(), "2026-11-14T00:00:00.000Z");
});

it("is null when no window is used up, has a reset time, or resets in the future", () => {
  assert.equal(exhaustedUntil([], now), null);
  assert.equal(exhaustedUntil([window("5-hour", 0.9, "2026-11-10T12:00:00Z")], now), null);
  assert.equal(exhaustedUntil([window("5-hour", 1, null)], now), null);
  assert.equal(exhaustedUntil([window("5-hour", 1, "2026-11-10T09:00:00Z")], now), null);
});

it("reads the latest run's windows of one provider from a store", async () => {
  const folder = await mkdtemp(join(tmpdir(), "latest-subscription-"));

  try {
    const store = new JsonlUsageStore(folder);
    const record = (runId: string, endedAt: string, usage: SubscriptionUsage[]) => ({ ...new UsageTracker(runId, {}, new PriceBook()).finish({ outcome: "success", turns: 1 }), endedAt: new Date(endedAt), subscription: usage });

    await store.saveRecord(record("old", "2026-11-09T10:00:00Z", [window("5-hour", 0.5, "2026-11-09T15:00:00Z")]));
    await store.saveRecord(record("new", "2026-11-10T09:00:00Z", [window("5-hour", 1, "2026-11-10T12:00:00Z"), { ...window("weekly", 0.2, null), provider: "anthropic" }]));
    await store.saveRecord(record("other", "2026-11-10T09:30:00Z", [{ ...window("5-hour", 1, "2026-11-10T14:00:00Z"), provider: "anthropic" }]));

    const latest = await store.latestSubscription("openai-codex", new Date("2026-11-01T00:00:00Z"));

    assert.deepEqual(latest.map((usage) => [usage.window, usage.endUtilization]), [["5-hour", 1]]);
    assert.deepEqual(await store.latestSubscription("openai-codex", new Date("2026-11-10T10:00:00Z")), []);
    assert.deepEqual(await store.latestSubscription("nobody", new Date(0)), []);
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
});
