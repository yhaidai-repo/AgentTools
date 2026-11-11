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

  it("keeps a node's own approval mode through the canvas and writes no flow approval mode (each run chooses its own)", () => {
    const withModes: SavedDefinition = { ...saved, approval: "auto", nodes: [saved.nodes[0], { ...saved.nodes[1], approval: "ask" }] };
    const canvas = fromSavedDefinition(withModes, agents);
    const written = toSavedDefinition(canvas.nodes, canvas.edges);

    assert.deepEqual(written.nodes, withModes.nodes);
    assert.equal("approval" in written, false);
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

// develop → review (required); review → develop (optional, goes another round): a loop, whose maximum passes the canvas edits on the closing call.
const looping: SavedDefinition = {
  nodes: [
    { id: "develop", type: "agent", agent: "planner", kind: "planning", title: "Develop", runs: 1, position: { x: 100, y: 80 } },
    { id: "review", type: "agent", agent: "builder", kind: "implementation", title: "Review", runs: 1, position: { x: 400, y: 80 } },
  ],
  edges: [
    { id: "e1", from: "develop", to: "review", kind: "required" },
    { id: "e2", from: "review", to: "develop", kind: "optional" },
  ],
  loops: [{ closingEdge: "e2", max: 5 }],
};

describe("the canvas and a loop's maximum passes", () => {
  it("carries the maximum on the call that closes the loop and writes it back as loops[].max", () => {
    const canvas = fromSavedDefinition(looping, agents);

    assert.equal(canvas.edges.find((edge) => edge.id === "e2")?.data?.loopMax, 5);
    assert.equal(canvas.edges.find((edge) => edge.id === "e1")?.data?.loopMax, undefined);
    assert.deepEqual(toSavedDefinition(canvas.nodes, canvas.edges), looping);
  });

  it("saves the default of 3 for a loop the canvas just formed, and a changed number as given", () => {
    const canvas = fromSavedDefinition({ ...looping, loops: undefined }, agents);
    const edited = canvas.edges.map((edge) => (edge.id === "e2" ? { ...edge, data: { ...edge.data!, loopMax: 2 } } : edge));

    assert.deepEqual(toSavedDefinition(canvas.nodes, canvas.edges).loops, [{ closingEdge: "e2", max: 3 }]);
    assert.deepEqual(toSavedDefinition(canvas.nodes, edited).loops, [{ closingEdge: "e2", max: 2 }]);
  });

  it("writes no loops for calls that form no valid loop: a cycle of required calls, or no cycle", () => {
    const canvas = fromSavedDefinition({ ...looping, loops: undefined, edges: [looping.edges[0], { id: "e2", from: "review", to: "develop", kind: "required" }] }, agents);

    assert.equal("loops" in toSavedDefinition(canvas.nodes, canvas.edges), false);
    assert.equal("loops" in toSavedDefinition(fromSavedDefinition(saved, agents).nodes, fromSavedDefinition(saved, agents).edges), false);
  });

  it("keeps the maximum when a call's kind is switched", () => {
    const canvas = fromSavedDefinition(looping, agents);
    const merged = canvas.edges.map((edge) => (edge.id === "e2" ? { ...edge, data: { ...edge.data!, kind: "optional" as const } } : edge));

    assert.equal(toSavedDefinition(canvas.nodes, merged).loops?.[0].max, 5);
  });
});
