import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { AgentDefinition } from "@agenttools/config";
import { runModelOf, taskModelProblem, unlistedModelProblem, withTaskModel } from "./runModel";

const claudeAgent = { id: "research", model: { provider: "anthropic", model: "claude-opus-5-5", effort: "high" } } as AgentDefinition;

describe("runModelOf", () => {
  it("reads the model and effort a task holds", () => {
    assert.deepEqual(runModelOf({ runModel: { model: "claude-haiku-5-5", effort: "low" } }), { model: "claude-haiku-5-5", effort: "low" });
    assert.deepEqual(runModelOf({ runModel: { model: "gpt-6.1-sol" } }), { model: "gpt-6.1-sol" });
  });

  it("is null for a task without one and for one it can't read", () => {
    assert.equal(runModelOf(null), null);
    assert.equal(runModelOf({ runConfig: {} }), null);
    assert.equal(runModelOf({ runModel: { model: "" } }), null);
    assert.equal(runModelOf({ runModel: { model: "claude-haiku-5-5", effort: "huge" } }), null);
  });

  it("isn't where the run config keeps its settings, so a flow's claim that rewrites runConfig leaves it", () => {
    assert.equal(runModelOf({ runConfig: { model: "claude-haiku-5-5" } }), null);
  });
});

describe("taskModelProblem", () => {
  it("accepts a task without a model and one with a catalog model", () => {
    assert.equal(taskModelProblem({}), null);
    assert.equal(taskModelProblem({ runModel: { model: "gpt-6.1-sol", effort: "medium" } }), null);
  });

  it("refuses a model the catalog doesn't list, and a setting it can't read", () => {
    assert.match(taskModelProblem({ runModel: { model: "claude-made-up" } }) ?? "", /"claude-made-up" isn't in the catalog/);
    assert.match(taskModelProblem({ runModel: "claude-opus-5-5" }) ?? "", /can't be read/);
  });

  it("names the catalog's models in the refusal", () => {
    assert.match(unlistedModelProblem("nope") ?? "", /claude-opus-5-5.*gpt-6\.1-sol/);
  });
});

describe("withTaskModel", () => {
  it("leaves the agent as it is when the task has no model", () => {
    assert.equal(withTaskModel(claudeAgent, { goal: "x" }), claudeAgent);
  });

  it("runs a task on its own model without the agent's effort, which another model of the same provider may not take", () => {
    const run = withTaskModel(claudeAgent, { runModel: { model: "claude-haiku-5-5" } });

    assert.deepEqual(run.model, { provider: "anthropic", model: "claude-haiku-5-5" });
    assert.equal(run.id, "research");
  });

  it("keeps the agent's effort when the task names the agent's own model", () => {
    assert.deepEqual(withTaskModel(claudeAgent, { runModel: { model: "claude-opus-5-5" } }).model, { provider: "anthropic", model: "claude-opus-5-5", effort: "high" });
  });

  it("takes the provider from the catalog, so a Claude agent can run a Codex model without the agent's effort", () => {
    assert.deepEqual(withTaskModel(claudeAgent, { runModel: { model: "gpt-6.1-sol" } }).model, { provider: "openai-codex", model: "gpt-6.1-sol" });
  });

  it("uses the task's effort over the agent's", () => {
    assert.deepEqual(withTaskModel(claudeAgent, { runModel: { model: "gpt-6.1-sol", effort: "low" } }).model, { provider: "openai-codex", model: "gpt-6.1-sol", effort: "low" });
  });
});
