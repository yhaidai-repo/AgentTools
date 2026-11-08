import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { fromSavedDefinition, toSavedDefinition, type SavedDefinition } from "./FlowDefinition";

const agents = new Map([
  ["planner", { label: "Planner", handles: ["planning", "research"] }],
  ["builder", { label: "Builder", handles: ["implementation"] }],
]);

const saved: SavedDefinition = {
  nodes: [
    { id: "plan", type: "agent", agent: "planner", kind: "planning", title: "{kind} for {flow}", runs: 1, position: { x: 320, y: 80 } },
    { id: "build", type: "agent", agent: "builder", kind: "implementation", title: "Build it", runs: 3, position: { x: 600, y: 80 } },
  ],
  edges: [
    { id: "e2", from: "plan", to: "build", kind: "optional" },
  ],
};

describe("the canvas and the saved definition", () => {
  it("round-trip without losing a node, an edge, a kind or a position", () => {
    const canvas = fromSavedDefinition(saved, agents);

    assert.deepEqual(toSavedDefinition(canvas.nodes, canvas.edges), saved);
  });

  it("keeps the flow's approval mode and a node's own through the canvas, and writes `ask` as nothing", () => {
    const withModes: SavedDefinition = { ...saved, approval: "auto", nodes: [saved.nodes[0], { ...saved.nodes[1], approval: "ask" }] };
    const canvas = fromSavedDefinition(withModes, agents);

    assert.deepEqual(toSavedDefinition(canvas.nodes, canvas.edges, "", "auto"), withModes);
    assert.equal("approval" in toSavedDefinition(canvas.nodes, canvas.edges, "", "ask"), false);
    assert.equal("approval" in toSavedDefinition(fromSavedDefinition(saved, agents).nodes, canvas.edges), false);
  });

  it("gives a node the palette's label and handles, and keeps a saved kind the agent no longer handles", () => {
    const { nodes } = fromSavedDefinition({ ...saved, nodes: [{ ...saved.nodes[0], kind: "review" }, saved.nodes[1]] }, agents);
    const plan = nodes[0];

    assert.equal(plan.data.agentLabel, "Planner");
    assert.deepEqual(plan.data.handles, ["planning", "research", "review"]);
  });

  it("saves a blank title as the default template and at least one run", () => {
    const canvas = fromSavedDefinition(saved, agents);
    const nodes = canvas.nodes.map((node) => ({ ...node, data: { ...node.data, titleTemplate: "  ", runs: 0 } }));
    const [plan] = toSavedDefinition(nodes, canvas.edges).nodes;

    assert.equal(plan.title, "{kind} for {flow}");
    assert.equal(plan.runs, 1);
  });
});
