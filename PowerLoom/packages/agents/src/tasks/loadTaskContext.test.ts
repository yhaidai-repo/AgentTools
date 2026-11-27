import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { AgentDefinition } from "@agenttools/config";
import { RuntimeRegistry, type AgentRuntime } from "@agenttools/runtime";
import type { localItem } from "@powerloom/db";
import { depsOf, fakeConfig, fakeDb } from "../limits/fakes";
import { loadTaskContext, startDecision } from "./runAgentTask";

type ItemRow = typeof localItem.$inferSelect;

const agent = { id: "research", label: "Research", enabled: true, prompt: "Research.", promptVersion: 1, skills: [], capabilities: { integrations: {} }, model: { provider: "anthropic", model: "claude-opus-5-5", effort: "high" }, budgets: { dailyUsd: 5, perRunUsd: 1 }, options: {} } as unknown as AgentDefinition;

function depsFor(global = fakeConfig().saved.global) {
  const config = { get: async () => agent, getGlobal: async () => global };

  return depsOf({ db: fakeDb([]).db, config, skillFolders: async () => [] });
}

function taskWith(data: unknown): ItemRow {
  return { id: "XT-1", vault: "v", pbiId: null, data } as unknown as ItemRow;
}

describe("loadTaskContext", () => {
  it("runs a task without a chosen model on its agent as configured", async () => {
    const context = await loadTaskContext(depsFor(), "research", taskWith({ goal: "x" }));

    assert.equal(context.agent, agent);
  });

  it("runs a task on the model it chose, with that model's provider, over the agent's", async () => {
    const context = await loadTaskContext(depsFor(), "research", taskWith({ runModel: { model: "gpt-6.1-sol", effort: "low" } }));

    assert.deepEqual(context.agent.model, { provider: "openai-codex", model: "gpt-6.1-sol", effort: "low" });
    assert.equal(context.agent.id, "research");
    assert.equal(context.agent.budgets, agent.budgets);
  });

  it("starts a task on the runtime of its own model's provider, whatever its agent's provider is", async () => {
    const registry = new RuntimeRegistry().register({ provider: "anthropic" } as AgentRuntime).register({ provider: "openai-codex" } as AgentRuntime);
    const onCodex = await loadTaskContext(depsFor(), "research", taskWith({ runModel: { model: "gpt-6.1-sol" } }));
    const onAgent = await loadTaskContext(depsFor(), "research", taskWith({}));

    assert.equal(registry.get(onCodex.agent.model.provider).provider, "openai-codex");
    assert.equal(registry.get(onAgent.agent.model.provider).provider, "anthropic");
  });

  it("holds a task whose model is on a provider with a usage limit, though its agent's provider has none", async () => {
    const held = { paused: false, pausedUntil: null, dailyBudgetUsd: 10, providerLimits: { "openai-codex": { until: new Date(Date.now() + 3_600_000).toISOString(), reason: "Codex limit reached" } } };
    const context = await loadTaskContext(depsFor(held as never), "research", taskWith({ runModel: { model: "gpt-6.1-sol" } }));
    const decision = await startDecision(context, "research", taskWith({}));

    assert.deepEqual(decision, { allowed: false, reason: "Codex limit reached" });
  });
});
