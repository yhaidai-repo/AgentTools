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

// Stage 3b: the entry (the Coordinator) last on the canvas, a live and a task edge with their own call limits and approvals, and an
// edge that leaves all three to their defaults (5 calls, a live session, the flow's approval).
const orchestrated: FlowDefinition = {
  kind: "orchestrated",
  nodes: [
    { id: "build", type: "agent", agent: "builder", kind: "implement", title: "Build", position: at },
    { id: "review", type: "agent", agent: "reviewer", kind: "review", title: "Review", position: at },
    { id: "coordinate", type: "agent", agent: "coordinator", kind: "coordination", title: "Coordinate", entry: true, position: at },
  ],
  edges: [
    { id: "e1", from: "coordinate", to: "build", kind: "optional", maxCalls: 1, mode: "live", approval: "ask" },
    { id: "e2", from: "coordinate", to: "review", kind: "optional", maxCalls: 7, mode: "task", approval: "auto" },
    { id: "e3", from: "coordinate", to: "review", kind: "optional" },
  ],
  approval: "auto",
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

  it("sends an orchestrated flow's kind, its entry and each edge's limits, and reads them back as they were", async () => {
    const sent: { body?: any } = {};
    const saved = await flowWorkPort(echoing(sent)).saveFlow({ id: null, vault: "work", name: "Flow", definition: orchestrated });

    assert.equal(sent.body.definition.kind, "orchestrated");
    assert.deepEqual(sent.body.definition.nodes.map((node: { entry: unknown }) => node.entry), [null, null, true]);
    assert.deepEqual(sent.body.definition.edges.map((edge: { id: string; maxCalls: unknown; mode: unknown; approval: unknown }) => [edge.id, edge.maxCalls, edge.mode, edge.approval]), [["e1", 1, "live", "ask"], ["e2", 7, "task", "auto"], ["e3", null, null, null]]);
    assert.deepEqual(saved.ok ? saved.value.definition : null, orchestrated);
  });

  it("sends no kind, entry or edge limits for a flow that sets none, and reads none back", async () => {
    const sent: { body?: any } = {};
    const saved = await flowWorkPort(echoing(sent)).saveFlow({ id: null, vault: "work", name: "Flow", definition });

    assert.equal(sent.body.definition.kind, null);
    assert.deepEqual(sent.body.definition.nodes.map((node: { entry: unknown }) => node.entry), [null, null]);
    assert.deepEqual(sent.body.definition.edges.map((edge: { maxCalls: unknown; mode: unknown; approval: unknown }) => [edge.maxCalls, edge.mode, edge.approval]), [[null, null, null]]);
    assert.equal(saved.ok && "kind" in saved.value.definition, false);
    assert.deepEqual(saved.ok ? saved.value.definition : null, definition);
  });
});
