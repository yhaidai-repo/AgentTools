import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { FlowDefinition } from "@powerloom/core/src/models/FlowDefinition";
import { firstAgentKind } from "./firstAgent";

const at = { x: 0, y: 0 };

describe("firstAgentKind", () => {
  it("is the kind of the node nothing leads into, whatever the canvas order", () => {
    const definition: FlowDefinition = {
      nodes: [
        { id: "build", type: "agent", agent: "builder", kind: "implementation", title: "Build", runs: 1, position: at },
        { id: "plan", type: "agent", agent: "planner", kind: "planning", title: "Plan", runs: 1, position: at },
      ],
      edges: [{ id: "e1", from: "plan", to: "build", kind: "required" }],
    };

    assert.equal(firstAgentKind(definition), "planning");
  });

  it("is null for a flow without agents", () => {
    assert.equal(firstAgentKind({ nodes: [], edges: [] }), null);
  });
});
