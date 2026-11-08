import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { SavedDefinition, SavedNode } from "@/models/FlowDefinition";
import { CARD_HEIGHT, CARD_WIDTH, diagramColumnsOf, diagramLayoutOf, fitsGridCell } from "./executionDiagram";

function node(id: string, x = 0): SavedNode {
  return { id, type: "agent", agent: `${id}-agent`, kind: "k", title: id, runs: 1, position: { x, y: 0 } };
}

// Saved right to left and out of run order: the diagram ignores the editor's positions.
const fanOutIn: SavedDefinition = {
  nodes: [node("review", 0), node("build", 300), node("test", 600), node("plan", 900)],
  edges: [
    { id: "e1", from: "plan", to: "build", kind: "required" },
    { id: "e2", from: "plan", to: "test", kind: "optional" },
    { id: "e3", from: "build", to: "review", kind: "required" },
    { id: "e4", from: "test", to: "review", kind: "required" },
  ],
};

describe("diagramColumnsOf", () => {
  it("puts the steps left to right in the order the flow runs them, not where the editor saved them", () => {
    const chain: SavedDefinition = { nodes: [node("c"), node("b"), node("a")], edges: [{ id: "e1", from: "a", to: "b", kind: "required" }, { id: "e2", from: "b", to: "c", kind: "required" }] };

    assert.deepEqual(diagramColumnsOf(chain), [["a"], ["b"], ["c"]]);
  });

  it("stacks the steps that run in parallel in one column, in the run order", () => {
    assert.deepEqual(diagramColumnsOf(fanOutIn), [["plan"], ["build", "test"], ["review"]]);
  });

  it("places a step one column after the latest step that feeds it", () => {
    const skip: SavedDefinition = { ...fanOutIn, edges: [...fanOutIn.edges, { id: "e5", from: "plan", to: "review", kind: "optional" }] };

    assert.deepEqual(diagramColumnsOf(skip), [["plan"], ["build", "test"], ["review"]]);
  });

  it("keeps steps no edge orders in the first column and survives a loop back", () => {
    const loose: SavedDefinition = { nodes: [node("a"), node("b")], edges: [] };
    const loop: SavedDefinition = { nodes: [node("a"), node("b")], edges: [{ id: "e1", from: "a", to: "b", kind: "required" }, { id: "e2", from: "b", to: "a", kind: "optional" }] };

    assert.deepEqual(diagramColumnsOf(loose), [["a", "b"]]);
    assert.deepEqual(diagramColumnsOf(loop), [["a"], ["b"]]);
  });

  it("is empty for a flow without steps", () => {
    assert.deepEqual(diagramColumnsOf({ nodes: [], edges: [] }), []);
  });
});

describe("diagramLayoutOf", () => {
  it("places the columns side by side and centres a short column on the tallest", () => {
    const layout = diagramLayoutOf(fanOutIn);
    const spot = (nodeId: string) => layout.cards.find((card) => card.nodeId === nodeId);
    const build = spot("build");
    const test = spot("test");
    const plan = spot("plan");

    assert.equal(plan?.x, 0);
    assert.equal(build?.x, test?.x);
    assert.ok((build?.x ?? 0) > CARD_WIDTH);
    assert.equal(build?.y, 0);
    assert.ok((test?.y ?? 0) > CARD_HEIGHT);
    assert.equal(layout.height, (test?.y ?? 0) + CARD_HEIGHT);
    assert.equal(plan?.y, (layout.height - CARD_HEIGHT) / 2);
    assert.equal(layout.width, (spot("review")?.x ?? 0) + CARD_WIDTH);
    assert.equal(spot("review")?.agentId, "review-agent");
  });

  it("draws each edge from the middle of its source's right edge to the middle of its target's left edge, keeping its kind", () => {
    const layout = diagramLayoutOf(fanOutIn);
    const plan = layout.cards.find((card) => card.nodeId === "plan");
    const test = layout.cards.find((card) => card.nodeId === "test");
    const e2 = layout.connectors.find((connector) => connector.id === "e2");

    assert.equal(layout.connectors.length, 4);
    assert.deepEqual(e2, { id: "e2", kind: "optional", x1: (plan?.x ?? 0) + CARD_WIDTH, y1: (plan?.y ?? 0) + CARD_HEIGHT / 2, x2: test?.x, y2: (test?.y ?? 0) + CARD_HEIGHT / 2 });
  });

  it("is empty for a flow without steps", () => {
    assert.deepEqual(diagramLayoutOf({ nodes: [], edges: [] }), { width: 0, height: 0, cards: [], connectors: [] });
  });
});

describe("fitsGridCell", () => {
  it("holds a short pipeline in one cell of the cards grid and lets a long one span the row", () => {
    const pair: SavedDefinition = { nodes: [node("a"), node("b")], edges: [{ id: "e1", from: "a", to: "b", kind: "required" }] };

    assert.equal(fitsGridCell(diagramLayoutOf(pair)), true);
    assert.equal(fitsGridCell(diagramLayoutOf(fanOutIn)), false);
  });
});
