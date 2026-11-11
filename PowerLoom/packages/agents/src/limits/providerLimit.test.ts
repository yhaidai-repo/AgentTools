import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";
import { providerLimitOf } from "@agenttools/config";
import { depsOf, fakeConfig, fakeDb } from "./fakes";
import { holdProviderUntil, limitEnd, limitReason, limitReasonFor, usesApiKey } from "./providerLimit";

const now = new Date("2026-11-10T10:00:00Z");
const usedUp = (resetsAt: string) => ({ provider: "openai-codex", window: "5-hour", label: "5-hour", startUtilization: 0.4, endUtilization: 1, resetsAt });
const reported = (resetsAt: string, utilization = 1) => ({ provider: "openai-codex", window: "5-hour", label: "5-hour", utilization, resetsAt: new Date(resetsAt) });

function depsFor(parts: { runtime?: () => Promise<unknown>; stored?: { subscription: { provider: string }[] }[]; fallbackMinutes?: number }) {
  const runtime = parts.runtime ?? (async () => ({ windows: [] }));

  return depsOf({
    db: fakeDb(parts.fallbackMinutes ? [{ value: { providerLimitFallbackMinutes: parts.fallbackMinutes } }] : []).db,
    runtimes: { get: () => ({ subscriptionUsage: runtime }) },
    usageStore: { latestSubscription: async (provider: string) => (parts.stored ?? []).flatMap((record) => record.subscription).filter((usage) => usage.provider === provider) },
    config: fakeConfig().config,
  });
}

describe("provider limit reason", () => {
  it("names the account and the reset time, or the API when an API key is used", () => {
    const until = new Date("2026-11-10T15:00:00Z");

    assert.equal(limitReason("openai-codex", until), "ChatGPT subscription limit reached, resets at 2026-11-10 15:00 UTC");
    assert.equal(limitReason("anthropic", until), "Claude subscription limit reached, resets at 2026-11-10 15:00 UTC");
    assert.equal(limitReason("anthropic", until, true), "Anthropic API limit reached, resets at 2026-11-10 15:00 UTC");
    assert.equal(limitReason("openai-codex", until, true), "OpenAI API limit reached, resets at 2026-11-10 15:00 UTC");
    assert.equal(limitReason("other", until), "other subscription limit reached, resets at 2026-11-10 15:00 UTC");
  });

  it("knows an API key by the env for Claude and by the login file for Codex", async () => {
    const home = await mkdtemp(join(tmpdir(), "codex-login-"));

    try {
      assert.equal(await usesApiKey("anthropic", { ANTHROPIC_API_KEY: "key" }), true);
      assert.equal(await usesApiKey("anthropic", {}), false);
      assert.equal(await usesApiKey("openai-codex", { CODEX_HOME: home }), false);

      await writeFile(join(home, "auth.json"), JSON.stringify({ auth_mode: "chatgpt", OPENAI_API_KEY: null, tokens: {} }));
      assert.equal(await usesApiKey("openai-codex", { CODEX_HOME: home }), false);

      await writeFile(join(home, "auth.json"), JSON.stringify({ auth_mode: "apikey", OPENAI_API_KEY: "key" }));
      assert.equal(await usesApiKey("openai-codex", { CODEX_HOME: home }), true);
      assert.match(await limitReasonFor("openai-codex", new Date("2026-11-10T15:00:00Z"), { CODEX_HOME: home }), /^OpenAI API limit reached/);
    } finally {
      await rm(home, { recursive: true, force: true });
    }
  });
});

describe("when a limit ends", () => {
  it("takes the time the error named first", async () => {
    const end = await limitEnd(depsFor({}), "openai-codex", new Date("2026-11-10T12:00:00Z"), [usedUp("2026-11-10T11:00:00Z")], now);

    assert.equal(end.toISOString(), "2026-11-10T12:00:00.000Z");
  });

  it("then the used-up windows of the run, then the windows the runtime reports, then the latest stored runs", async () => {
    const stored = [{ subscription: [usedUp("2026-11-10T13:00:00Z")] }];
    const runtime = async () => ({ windows: [reported("2026-11-10T12:00:00Z")] });

    assert.equal((await limitEnd(depsFor({ runtime, stored }), "openai-codex", null, [usedUp("2026-11-10T11:00:00Z")], now)).toISOString(), "2026-11-10T11:00:00.000Z");
    assert.equal((await limitEnd(depsFor({ runtime, stored }), "openai-codex", null, [], now)).toISOString(), "2026-11-10T12:00:00.000Z");
    assert.equal((await limitEnd(depsFor({ stored }), "openai-codex", null, [], now)).toISOString(), "2026-11-10T13:00:00.000Z");
  });

  it("skips a runtime that can't tell and a window that isn't used up", async () => {
    const failing = async () => { throw new Error("no probe"); };
    const stored = [{ subscription: [usedUp("2026-11-10T13:00:00Z"), { ...usedUp("2026-11-10T20:00:00Z"), provider: "anthropic" }] }];

    assert.equal((await limitEnd(depsFor({ runtime: failing, stored }), "openai-codex", null, [], now)).toISOString(), "2026-11-10T13:00:00.000Z");
    assert.equal((await limitEnd(depsFor({ runtime: async () => ({ windows: [reported("2026-11-10T12:00:00Z", 0.9)] }), stored }), "openai-codex", null, [], now)).toISOString(), "2026-11-10T13:00:00.000Z");
  });

  it("takes a named time that has passed for no time, and ends at the configured wait when nothing names a time", async () => {
    assert.equal((await limitEnd(depsFor({}), "openai-codex", new Date("2026-11-10T09:00:00Z"), [], now)).toISOString(), "2026-11-10T11:00:00.000Z");
    assert.equal((await limitEnd(depsFor({ fallbackMinutes: 15 }), "openai-codex", null, [], now)).toISOString(), "2026-11-10T10:15:00.000Z");
  });
});

describe("holding a provider", () => {
  it("holds only the limited provider, leaves the global pause alone, and keeps a hold that lasts longer", async () => {
    const { config, saved } = fakeConfig();
    const deps = depsOf({ config });
    const later = new Date(Date.now() + 7_200_000);
    const limit = await holdProviderUntil(deps, "openai-codex", later);

    await holdProviderUntil(deps, "openai-codex", new Date(Date.now() + 3_600_000));

    assert.equal(saved.global.pausedUntil, null);
    assert.equal(saved.global.paused, false);
    assert.deepEqual(providerLimitOf(saved.global, "openai-codex"), limit);
    assert.equal(providerLimitOf(saved.global, "anthropic"), null);
    assert.match(limit.reason, /^ChatGPT subscription limit reached, resets at /);
    assert.equal(limit.account, "ChatGPT subscription");
  });
});
