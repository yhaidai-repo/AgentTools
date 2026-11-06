import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { FlowDefinition } from "@powerloom/core/src/models/FlowDefinition";
import { disabledAgentsOf } from "./disabledAgents";

const definition: FlowDefinition = {
  nodes: [
    { id: "trigger", type: "trigger", position: { x: 0, y: 0 } },
    { id: "a", type: "agent", agent: "planning", kind: "planning", title: "Plan", runs: 1, position: { x: 0, y: 0 } },
    { id: "b", type: "agent", agent: "coding", kind: "implementation", title: "Build", runs: 1, position: { x: 0, y: 0 } },
    { id: "c", type: "agent", agent: "coding", kind: "implementation", title: "Build again", runs: 1, position: { x: 0, y: 0 } },
    { id: "d", type: "agent", agent: "gone", kind: "review", title: "Review", runs: 1, position: { x: 0, y: 0 } },
  ],
  edges: [],
};

describe("disabledAgentsOf", () => {
  it("names each switched-off or missing agent of the flow once", () => {
    const agents = [{ id: "planning", enabled: true }, { id: "coding", enabled: false }];

    assert.deepEqual(disabledAgentsOf(definition, agents), ["coding", "gone"]);
  });

  it("is empty when every agent of the flow is on", () => {
    const agents = [{ id: "planning", enabled: true }, { id: "coding", enabled: true }, { id: "gone", enabled: true }];

    assert.deepEqual(disabledAgentsOf(definition, agents), []);
  });
});
