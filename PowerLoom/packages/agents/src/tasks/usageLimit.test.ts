import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";
import type { AgentDefinition, AgentsGlobal } from "@agenttools/config";
import { JsonlUsageStore } from "@agenttools/usage";
import { depsOf, fakeConfig, fakeDb } from "../limits/fakes";
import { MAX_LIMIT_RELEASES } from "./limitLoop";
import type { AgentRunResult } from "../models/AgentRunResult";
import type { TaskContext } from "../models/TaskContext";
import { endTask } from "./endTask";
import { startDecision } from "./runAgentTask";

const agent = (provider: string) => ({ id: "planning", enabled: true, model: { provider, model: "m" }, budgets: { dailyUsd: 5, perRunUsd: 1 }, options: {} }) as unknown as AgentDefinition;
const task = { id: "AT-1-001", attempts: 0, pbiId: 1, vault: "v" } as never;
const limited = (resetsAt: Date | null): AgentRunResult => ({ runId: 7, outcome: "rate-limited", error: "You've hit your usage limit.", costUsd: 0, rateLimitResetsAt: resetsAt });
const idle = { runtimes: { get: () => ({ subscriptionUsage: async () => ({ windows: [] }) }) }, usageStore: { latestSubscription: async () => [] } };
const status = (outcome?: string) => ({ status: "in-progress", outcome });

describe("a usage limit ends the task", () => {
  it("hands the task back with the reset time, counts no attempt and holds only the provider", async () => {
    const { db, written } = fakeDb();
    const { config, saved } = fakeConfig();
    const resetsAt = new Date(Date.now() + 5 * 3_600_000);

    await endTask(depsOf({ db, config, ...idle }), agent("openai-codex"), task, limited(resetsAt));

    const reason = `ChatGPT subscription limit reached, resets at ${resetsAt.toISOString().slice(0, 16).replace("T", " ")} UTC`;

    assert.deepEqual(written.find((entry) => "heldBy" in entry.values)?.values, { heldBy: [reason] });
    assert.ok(written.some((entry) => entry.values.status === "open"));
    assert.ok(!written.some((entry) => "attempts" in entry.values));
    assert.ok(!written.some((entry) => entry.values.status === "blocked"));
    assert.equal(saved.global.pausedUntil, null);
    assert.equal(saved.global.providerLimits?.["openai-codex"]?.until, resetsAt.toISOString());
    assert.equal(saved.global.providerLimits?.["anthropic"], undefined);
  });

  it("uses the configured fallback when nothing names a reset time", async () => {
    const { db } = fakeDb([{ status: "in-progress", value: { providerLimitFallbackMinutes: 30 } }]);
    const { config, saved } = fakeConfig();
    const before = Date.now();

    await endTask(depsOf({ db, config, ...idle }), agent("anthropic"), task, limited(null));

    const until = new Date(saved.global.providerLimits!["anthropic"].until).getTime();

    assert.ok(until >= before + 30 * 60_000 && until <= Date.now() + 30 * 60_000);
  });
});

describe("a task stopped by a limit again and again", () => {
  it("is held while it is fewer than four limit stops in a row", async () => {
    const { db, written } = fakeDb(Array.from({ length: MAX_LIMIT_RELEASES }, () => status("rate-limited")));
    const { config, saved } = fakeConfig();

    await endTask(depsOf({ db, config, ...idle }), agent("openai-codex"), task, limited(new Date(Date.now() + 3_600_000)));

    assert.ok(saved.global.providerLimits?.["openai-codex"]);
    assert.ok(!written.some((entry) => "attempts" in entry.values));
  });

  it("counts the fourth limit stop in a row as a failure and still holds the provider", async () => {
    const { db, written } = fakeDb(Array.from({ length: MAX_LIMIT_RELEASES + 1 }, () => status("rate-limited")));
    const { config, saved } = fakeConfig();

    await endTask(depsOf({ db, config, ...idle }), agent("openai-codex"), task, limited(new Date(Date.now() + 3_600_000)));

    assert.ok(saved.global.providerLimits?.["openai-codex"]);
    assert.ok(written.some((entry) => entry.values.attempts === 1));
  });

  it("does not count a limit stop after a run that did not end in a limit", async () => {
    const { db, written } = fakeDb([status("rate-limited"), status("rate-limited"), status("success"), status("rate-limited")]);
    const { config, saved } = fakeConfig();

    await endTask(depsOf({ db, config, ...idle }), agent("openai-codex"), task, limited(new Date(Date.now() + 3_600_000)));

    assert.ok(saved.global.providerLimits?.["openai-codex"]);
    assert.ok(!written.some((entry) => "attempts" in entry.values));
  });
});

describe("the start check", () => {
  const context = async (provider: string, global: Partial<AgentsGlobal>, folder: string) => ({
    agent: agent(provider),
    global: { paused: false, pausedUntil: null, dailyBudgetUsd: 10, ...global },
    deps: depsOf({ usageStore: new JsonlUsageStore(folder) }),
  }) as unknown as TaskContext;
  const codexHeld = { providerLimits: { "openai-codex": { until: new Date(Date.now() + 3_600_000).toISOString(), reason: "ChatGPT subscription limit reached, resets at soon" } } };

  it("refuses an agent on the limited provider with the reason, and lets another provider's agent start", async () => {
    const folder = await mkdtemp(join(tmpdir(), "start-check-"));

    try {
      assert.deepEqual(await startDecision(await context("openai-codex", codexHeld, folder), "planning", task), { allowed: false, reason: "ChatGPT subscription limit reached, resets at soon" });
      assert.equal((await startDecision(await context("anthropic", codexHeld, folder), "planning", task)).allowed, true);
    } finally {
      await rm(folder, { recursive: true, force: true });
    }
  });

  it("lets the provider's agent start again once the limit has ended", async () => {
    const folder = await mkdtemp(join(tmpdir(), "start-check-"));
    const ended = { providerLimits: { "openai-codex": { until: new Date(Date.now() - 1000).toISOString(), reason: "old" } } };

    try {
      assert.equal((await startDecision(await context("openai-codex", ended, folder), "planning", task)).allowed, true);
    } finally {
      await rm(folder, { recursive: true, force: true });
    }
  });
});
