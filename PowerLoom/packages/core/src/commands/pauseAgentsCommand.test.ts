import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { AgentsGlobal } from "@agenttools/config";
import type { CommandContext } from "../models/CommandContext";
import { clearProviderLimitCommand } from "./clearProviderLimitCommand";
import { pauseAgentsCommand } from "./pauseAgentsCommand";
import { runCommand } from "./runCommand";

const held = { until: "2099-01-01T00:00:00.000Z", reason: "ChatGPT subscription limit reached, resets at 2099-01-01 00:00 UTC" };

function contextOf(global: AgentsGlobal): { context: CommandContext; saved: () => AgentsGlobal } {
  let current = global;
  // Like the stores: a save never writes providerLimits, only clearProviderLimits ends them.
  const agents = {
    getGlobal: async () => current,
    saveGlobal: async (next: AgentsGlobal) => { current = { ...next, providerLimits: current.providerLimits }; },
    clearProviderLimits: async (provider?: string) => { current = { ...current, providerLimits: provider === undefined ? {} : Object.fromEntries(Object.entries(current.providerLimits ?? {}).filter(([held]) => held !== provider)) }; },
  };

  return { context: { agents } as unknown as CommandContext, saved: () => current };
}

describe("agent.pause", () => {
  it("resuming clears the pause until a set time and every provider limit hold", async () => {
    const { context, saved } = contextOf({ paused: true, pausedUntil: "2099-01-01T00:00:00.000Z", dailyBudgetUsd: 10, providerLimits: { "openai-codex": held } });

    const result = await runCommand(pauseAgentsCommand, context, { paused: false });

    assert.equal(result.ok, true);
    assert.deepEqual(saved(), { paused: false, pausedUntil: null, dailyBudgetUsd: 10, providerLimits: {} });
  });

  it("pausing keeps the holds a provider limit set", async () => {
    const { context, saved } = contextOf({ paused: false, pausedUntil: null, dailyBudgetUsd: 10, providerLimits: { "openai-codex": held } });

    await runCommand(pauseAgentsCommand, context, { paused: true });

    assert.equal(saved().paused, true);
    assert.deepEqual(saved().providerLimits, { "openai-codex": held });
  });
});

describe("agent.clearLimit", () => {
  it("ends one provider's hold and leaves the other holds and the pause", async () => {
    const anthropic = { ...held, reason: "Claude subscription limit reached, resets at 2099-01-01 00:00 UTC" };
    const { context, saved } = contextOf({ paused: true, pausedUntil: null, dailyBudgetUsd: 10, providerLimits: { "openai-codex": held, anthropic } });

    const result = await runCommand(clearProviderLimitCommand, context, { provider: "openai-codex" });

    assert.equal(result.ok, true);
    assert.deepEqual(saved().providerLimits, { anthropic });
    assert.equal(saved().paused, true);
  });
});
