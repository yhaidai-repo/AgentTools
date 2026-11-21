import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { AgentDefinition } from "@agenttools/config";
import { newTaskModelPicker } from "./newTaskModels";

function agent(id: string, model: string, handles: string[], enabled = true): AgentDefinition {
  return { id, enabled, handles, model: { provider: "anthropic", model } } as unknown as AgentDefinition;
}

describe("newTaskModelPicker", () => {
  it("names the model of the one enabled agent that takes a type, by the catalog's label", () => {
    const picker = newTaskModelPicker([agent("research", "claude-opus-5-5", ["research"]), agent("coding", "gpt-6.1-sol", ["implement"])]);

    assert.equal(picker.defaultLabels.research, "Agent's model (Claude Opus 5.5)");
    assert.equal(picker.defaultLabels.implement, "Agent's model (GPT-6.1 Sol (Codex))");
  });

  it("names no model for a type several enabled agents take, and offers plain Agent's model there", () => {
    const picker = newTaskModelPicker([agent("research", "claude-opus-5-5", ["research"]), agent("spare", "claude-haiku-5-5", ["research"])]);

    assert.equal(picker.defaultLabels.research, undefined);
    assert.equal(picker.fallbackLabel, "Agent's model");
  });

  it("lists the catalog's models by provider", () => {
    assert.deepEqual(newTaskModelPicker([]).groups.map((group) => group.label), ["Claude", "Codex"]);
  });
});
