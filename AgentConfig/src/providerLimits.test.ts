import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { AgentsGlobal } from "./models/AgentsGlobal";
import { activeProviderLimits, providerAccountName, providerLimitOf, withProviderLimit } from "./providerLimits";
import { validateGlobal } from "./schemas";

const now = new Date("2026-11-10T10:00:00Z");
const base: AgentsGlobal = { paused: false, pausedUntil: null, dailyBudgetUsd: 10 };
const codex = { until: "2026-11-10T15:00:00.000Z", reason: "ChatGPT subscription limit reached, resets at 2026-11-10 15:00 UTC" };

describe("provider limits", () => {
  it("holds only the limited provider, until its reset", () => {
    const global = withProviderLimit(base, "openai-codex", codex, now);

    assert.deepEqual(providerLimitOf(global, "openai-codex", now), codex);
    assert.equal(providerLimitOf(global, "anthropic", now), null);
    assert.equal(providerLimitOf(global, "openai-codex", new Date("2026-11-10T15:00:00Z")), null);
  });

  it("drops limits that have ended when another is set", () => {
    const ended = { until: "2026-11-10T09:00:00.000Z", reason: "old" };
    const global = withProviderLimit(withProviderLimit(base, "anthropic", ended, new Date("2026-11-10T08:00:00Z")), "openai-codex", codex, now);

    assert.deepEqual(Object.keys(global.providerLimits!), ["openai-codex"]);
  });

  it("keeps a hold that lasts longer, and extends a shorter one", () => {
    const shorter = { until: "2026-11-10T11:00:00.000Z", reason: "shorter" };
    const kept = withProviderLimit(withProviderLimit(base, "openai-codex", codex, now), "openai-codex", shorter, now);
    const extended = withProviderLimit(withProviderLimit(base, "openai-codex", shorter, now), "openai-codex", codex, now);

    assert.deepEqual(providerLimitOf(kept, "openai-codex", now), codex);
    assert.deepEqual(providerLimitOf(extended, "openai-codex", now), codex);
  });

  it("names the provider's account for people, or its API when an API key is used", () => {
    assert.equal(providerAccountName("openai-codex"), "ChatGPT subscription");
    assert.equal(providerAccountName("anthropic"), "Claude subscription");
    assert.equal(providerAccountName("anthropic", true), "Anthropic API");
    assert.equal(providerAccountName("other"), "other subscription");
  });

  it("lists the holds that are still on", () => {
    const global = { ...base, providerLimits: { "openai-codex": codex, anthropic: { until: "2026-11-10T09:00:00.000Z", reason: "ended" } } };

    assert.deepEqual(Object.keys(activeProviderLimits(global, now)), ["openai-codex"]);
  });

  it("is kept by the schema, and a global saved before it still validates", () => {
    const named = { ...codex, account: "OpenAI API" };
    const withLimit = validateGlobal({ ...base, providerLimits: { "openai-codex": named } });

    assert.ok(withLimit.ok);
    assert.deepEqual(withLimit.ok && withLimit.value.providerLimits, { "openai-codex": named });
    assert.ok(validateGlobal({ ...base, providerLimits: { "openai-codex": codex } }).ok);
    assert.ok(validateGlobal(base).ok);
  });
});
