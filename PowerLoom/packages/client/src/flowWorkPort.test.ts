import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { FlowDefinition } from "@powerloom/core";
import type { PowerLoomClient } from "./createPowerLoomClient";
import { flowWorkPort } from "./flowWorkPort";

const at = { x: 0, y: 0 };

const definition: FlowDefinition = {
  nodes: [
    { id: "plan", type: "agent", agent: "planner", kind: "planning", title: "Plan", position: at },
    { id: "build", type: "agent", agent: "builder", kind: "implement", title: "Build", approval: "auto", position: at },
  ],
  edges: [{ id: "e2", from: "plan", to: "build", kind: "required" }],
  approval: "ask",
};

// A PowerLoom that saves what it is sent, as the API does (it answers with the definition it stored).
function echoing(sent: { body?: any }): PowerLoomClient {
  return {
    PUT: async (_url: string, options: { body: any }) => {
      sent.body = options.body;

      return { data: { id: "FL-1", vault: "work", name: "Flow", version: 1, definition: options.body.definition, createdAt: "2026-11-07T10:00:00Z", updatedAt: "2026-11-07T10:00:00Z" } };
    },
  } as unknown as PowerLoomClient;
}

describe("flowWorkPort.saveFlow", () => {
  it("sends the flow's approval mode and a node's own, and reads them back", async () => {
    const sent: { body?: any } = {};

    const saved = await flowWorkPort(echoing(sent)).saveFlow({ id: null, vault: "work", name: "Flow", definition });

    assert.deepEqual([sent.body.definition.approval, sent.body.definition.nodes[0].approval, sent.body.definition.nodes[1].approval], ["ask", null, "auto"]);
    assert.equal(saved.ok, true);
    assert.deepEqual(saved.ok ? saved.value.definition : null, definition);
  });

  it("sends a loop's maximum with the definition and reads the loops back; a flow without loops sends none", async () => {
    const sent: { body?: any } = {};
    const looping: FlowDefinition = { ...definition, edges: [...definition.edges, { id: "e3", from: "build", to: "plan", kind: "optional" }], loops: [{ closingEdge: "e3", max: 5 }] };
    const saved = await flowWorkPort(echoing(sent)).saveFlow({ id: null, vault: "work", name: "Flow", definition: looping });

    assert.deepEqual(sent.body.definition.loops, [{ closingEdge: "e3", max: 5, nodes: null, entry: null }]);
    assert.deepEqual(saved.ok ? saved.value.definition.loops : null, [{ closingEdge: "e3", max: 5 }]);

    await flowWorkPort(echoing(sent)).saveFlow({ id: null, vault: "work", name: "Flow", definition });

    assert.equal(sent.body.definition.loops, null);
  });

  it("leaves a mode out when the flow sets none, instead of inventing one", async () => {
    const sent: { body?: any } = {};
    const { approval: _flowMode, ...unset } = definition;
    const saved = await flowWorkPort(echoing(sent)).saveFlow({ id: null, vault: "work", name: "Flow", definition: { ...unset, nodes: definition.nodes } });

    assert.equal(sent.body.definition.approval, null);
    assert.equal(saved.ok && "approval" in saved.value.definition, false);
  });
});
