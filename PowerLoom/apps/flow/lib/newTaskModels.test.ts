import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { FlowAgent } from "@/models/FlowAgent";
import { agentModelByType } from "./newTaskModels";

function agent(id: string, handles: string[], enabled = true): FlowAgent {
  return { id, label: id, description: "", enabled, handles, canAssign: [] };
}

const MODELS = { research: "claude-opus-5-5", planning: "gpt-6.1-sol", spare: "claude-haiku-5-5", off: "claude-sonnet-5-5" };

describe("agentModelByType", () => {
  it("names a type by the model of the one enabled agent that takes it", () => {
    assert.deepEqual(agentModelByType([agent("research", ["research"]), agent("planning", ["planning"])], MODELS), { research: "claude-opus-5-5", planning: "gpt-6.1-sol" });
  });

  it("names no model for a type several enabled agents take, since the first dispatched one takes the task", () => {
    const agents = [agent("research", ["research", "docs"]), agent("spare", ["research"]), agent("planning", ["planning"])];

    assert.deepEqual(agentModelByType(agents, MODELS), { docs: "claude-opus-5-5", planning: "gpt-6.1-sol" });
  });

  it("leaves out disabled agents and agents without a stored model", () => {
    const agents = [agent("off", ["research"], false), agent("unknown", ["docs"]), agent("planning", ["planning"])];

    assert.deepEqual(agentModelByType(agents, MODELS), { planning: "gpt-6.1-sol" });
  });

  it("names only the types of a flow's first agent, since the flow sends the task to it, even when other agents take them too", () => {
    const agents = [agent("research", ["research"]), agent("spare", ["planning"]), agent("planning", ["planning"])];

    assert.deepEqual(agentModelByType(agents, MODELS, "planning"), { planning: "gpt-6.1-sol" });
  });
});
