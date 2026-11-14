import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { SubscriptionStatus } from "@agenttools/usage";
import { providersInUse, statusesInUse } from "./subscriptionProviders";

const agent = (id: string, enabled: boolean, provider: string) => ({ id, enabled, model: { provider, model: "m" } });
const status = (provider: string) => ({ provider, asOf: null, windows: [] }) as unknown as SubscriptionStatus;

describe("providersInUse", () => {
  it("takes the providers selected on the enabled agents, not a disabled agent's", () => {
    const providers = providersInUse([agent("planning", true, "openai-codex"), agent("research", false, "anthropic"), agent("review", true, "openai-codex")]);

    assert.deepEqual([...providers], ["openai-codex"]);
  });
});

describe("statusesInUse", () => {
  it("keeps the limits of the providers in use, stale or not, and drops the others", () => {
    const shown = statusesInUse([status("anthropic"), status("openai-codex")], new Set(["openai-codex"]));

    assert.deepEqual(shown.map((entry) => entry.provider), ["openai-codex"]);
  });
});
