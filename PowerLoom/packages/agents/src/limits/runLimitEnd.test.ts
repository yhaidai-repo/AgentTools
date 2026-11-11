import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { it } from "node:test";
import { JsonlUsageStore, PriceBook } from "@agenttools/usage";
import { AgentRunSession } from "../AgentRunSession";
import type { AgentRunResult } from "../models/AgentRunResult";
import { RunObserver } from "../RunObserver";
import { depsOf, fakeConfig, fakeDb } from "./fakes";

async function finishLimited(window: { resetsAt: string | null; utilization: number } | null, named: Date | null): Promise<{ result: AgentRunResult; stored: string | null }> {
  const folder = await mkdtemp(join(tmpdir(), "run-limit-"));

  try {
    const store = new JsonlUsageStore(folder);
    const deps = depsOf({ db: fakeDb().db, config: fakeConfig().config, usageStore: store, prices: new PriceBook() });
    const session = Reflect.construct(AgentRunSession, [deps, 9, { labels: {}, model: { provider: "openai-codex" } }, { continues: null }]) as AgentRunSession;

    if (window) {
      const tracker = (session as unknown as { tracker: { addSubscription(samples: unknown[]): void } }).tracker;

      tracker.addSubscription([{ provider: "openai-codex", window: "5-hour", label: "5-hour", utilization: window.utilization, resetsAt: window.resetsAt ? new Date(window.resetsAt) : null }]);
    }

    const result = await session.finish({ runId: 9, outcome: "rate-limited", error: "You've hit your usage limit.", costUsd: 0, rateLimitResetsAt: named }, null);
    const [record] = await store.records({ from: new Date(0) }, 1);

    return { result, stored: record?.error ?? null };
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
}

it("a run the usage limit stopped says when the provider runs again, in its result and its stored record", async () => {
  const named = new Date(Date.now() + 2 * 3_600_000);
  const { result, stored } = await finishLimited(null, named);
  const reason = `ChatGPT subscription limit reached, resets at ${named.toISOString().slice(0, 16).replace("T", " ")} UTC`;

  assert.equal(result.rateLimitResetsAt?.toISOString(), named.toISOString());
  assert.equal(result.error, `${reason} (You've hit your usage limit.)`);
  assert.equal(stored, result.error);
});

it("falls back to the reset of a used-up subscription window, then to the configured time", async () => {
  const reset = new Date(Date.now() + 4 * 3_600_000);
  const fromWindow = await finishLimited({ resetsAt: reset.toISOString(), utilization: 1 }, null);
  const fromFallback = await finishLimited(null, null);

  assert.equal(fromWindow.result.rateLimitResetsAt?.toISOString(), reset.toISOString());
  assert.ok(fromFallback.result.rateLimitResetsAt && fromFallback.result.rateLimitResetsAt.getTime() > Date.now() + 59 * 60_000);
});

it("the observer takes the reset time from the result when no rejected rate-limit event gave one", async () => {
  const resetsAt = new Date(Date.now() + 3_600_000);
  const observer = new RunObserver({ addSubscription() {}, add() {}, costUsd: 0 } as never, { isRunOverBudget: () => false } as never, async () => undefined, { observe: async () => undefined } as never);

  await observer.observe({ type: "result", reason: "rate-limited", turns: 0, durationMs: 1, providerCostUsd: null, message: "limit", resetsAt, runId: "9", seq: 1, at: new Date() });

  assert.equal(observer.rateLimitResetsAt?.toISOString(), resetsAt.toISOString());
});

const refusedResult = { runId: 9, outcome: "failed" as const, error: "You've hit your usage limit.", costUsd: 0, rateLimitResetsAt: null };

async function storedAccounting(resultEvent: Record<string, unknown>): Promise<boolean | undefined> {
  const folder = await mkdtemp(join(tmpdir(), "run-refused-"));

  try {
    const store = new JsonlUsageStore(folder);
    const deps = depsOf({ db: fakeDb().db, config: fakeConfig().config, usageStore: store, prices: new PriceBook() });
    const session = Reflect.construct(AgentRunSession, [deps, 9, { labels: {}, model: { provider: "openai-codex" } }, { continues: null }]) as AgentRunSession;

    (session as unknown as { observer: unknown }).observer = { resultEvent: { type: "result", turns: 0, ...resultEvent } };
    await session.finish(refusedResult, null);

    return (await store.records({ from: new Date(0) }, 1))[0]?.accountingComplete;
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
}

it("a run the provider refused before any model activity is stored complete at $0, one stopped during its first response is not", async () => {
  assert.equal(await storedAccounting({ usageComplete: false, refusedBeforeModel: true }), true);
  assert.equal(await storedAccounting({ usageComplete: false }), false);
});
