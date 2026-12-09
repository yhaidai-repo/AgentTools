import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { SavedDefinition, SavedNode } from "@/models/FlowDefinition";
import { CARD_HEIGHT, CARD_WIDTH, diagramColumnsOf, diagramLayoutOf } from "./executionDiagram";

function node(id: string, x = 0, y = 0): SavedNode {
  return { id, type: "agent", agent: `${id}-agent`, kind: "k", title: id, runs: 1, position: { x, y } };
}

function unpositioned(id: string): SavedNode {
  const { position: _position, ...bare } = node(id);

  return bare as SavedNode;
}

const fanOutIn: SavedDefinition = {
  nodes: [unpositioned("review"), unpositioned("build"), unpositioned("test"), unpositioned("plan")],
  edges: [
    { id: "e1", from: "plan", to: "build", kind: "required" },
    { id: "e2", from: "plan", to: "test", kind: "optional" },
    { id: "e3", from: "build", to: "review", kind: "required" },
    { id: "e4", from: "test", to: "review", kind: "required" },
  ],
};

describe("diagramColumnsOf", () => {
  it("orders the columns by the flow's run order", () => {
    const chain: SavedDefinition = { nodes: [unpositioned("c"), unpositioned("b"), unpositioned("a")], edges: [{ id: "e1", from: "a", to: "b", kind: "required" }, { id: "e2", from: "b", to: "c", kind: "required" }] };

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
    const loose: SavedDefinition = { nodes: [unpositioned("a"), unpositioned("b")], edges: [] };
    const loop: SavedDefinition = { nodes: [unpositioned("a"), unpositioned("b")], edges: [{ id: "e1", from: "a", to: "b", kind: "required" }, { id: "e2", from: "b", to: "a", kind: "optional" }] };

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

  it("routes each edge with the canvas's curve from its source's right side to its target's left side, keeping its kind and the node it feeds", () => {
    const layout = diagramLayoutOf(fanOutIn);
    const plan = layout.cards.find((card) => card.nodeId === "plan");
    const test = layout.cards.find((card) => card.nodeId === "test");
    const e2 = layout.connectors.find((connector) => connector.id === "e2");

    assert.equal(layout.connectors.length, 4);
    assert.equal(e2?.kind, "optional");
    assert.equal(e2?.from, "plan");
    assert.equal(e2?.to, "test");
    assert.ok(e2?.path.startsWith(`M${(plan?.x ?? 0) + CARD_WIDTH},${(plan?.y ?? 0) + CARD_HEIGHT / 2} C`));
    assert.ok(e2?.path.endsWith(`${test?.x},${(test?.y ?? 0) + CARD_HEIGHT / 2}`));
  });

  it("places a node at its saved position, the cards shifted together", () => {
    const layout = diagramLayoutOf({ nodes: [node("a", 500, 300), node("b", 900, 340)], edges: [] });
    const a = layout.cards.find((card) => card.nodeId === "a");
    const b = layout.cards.find((card) => card.nodeId === "b");

    assert.equal(a?.x, 0);
    assert.equal(a?.y, 0);
    assert.equal(b?.x, 400);
    assert.equal(b?.y, 40);
  });

  it("places an orchestrated flow's nodes at their positions, not in one column", () => {
    const orchestrated: SavedDefinition = {
      kind: "orchestrated",
      nodes: [{ ...node("lead", 0, 0), entry: true }, node("build", 300, 0), node("review", 600, 200)],
      edges: [{ id: "e1", from: "lead", to: "build", kind: "required" }, { id: "e2", from: "build", to: "review", kind: "required" }],
    };
    const layout = diagramLayoutOf(orchestrated);
    const spot = (nodeId: string) => layout.cards.find((card) => card.nodeId === nodeId);

    assert.deepEqual([spot("lead")?.x, spot("lead")?.y], [0, 0]);
    assert.deepEqual([spot("build")?.x, spot("build")?.y], [300, 0]);
    assert.deepEqual([spot("review")?.x, spot("review")?.y], [600, 200]);
  });

  it("draws a worker edge from card to card with its own kind", () => {
    const orchestrated: SavedDefinition = {
      kind: "orchestrated",
      nodes: [{ ...node("lead", 0, 0), entry: true }, node("build", 300, 0), node("review", 600, 0)],
      edges: [{ id: "e1", from: "lead", to: "build", kind: "required" }, { id: "e2", from: "build", to: "review", kind: "required" }],
    };
    const layout = diagramLayoutOf(orchestrated);
    const build = layout.cards.find((card) => card.nodeId === "build");
    const review = layout.cards.find((card) => card.nodeId === "review");
    const worker = layout.connectors.find((connector) => connector.id === "e2");

    assert.equal(layout.connectors.find((connector) => connector.id === "e1")?.kind, "optional");
    assert.equal(worker?.kind, "required");
    assert.ok(worker?.path.startsWith(`M${(build?.x ?? 0) + CARD_WIDTH},${(build?.y ?? 0) + CARD_HEIGHT / 2} C`));
    assert.ok(worker?.path.endsWith(`${review?.x},${(review?.y ?? 0) + CARD_HEIGHT / 2}`));
  });

  it("lays a node without a position out in the columns to the right of the positioned cards", () => {
    const mixed: SavedDefinition = { nodes: [node("a", 0, 0), unpositioned("b"), unpositioned("c")], edges: [{ id: "e1", from: "b", to: "c", kind: "required" }] };
    const layout = diagramLayoutOf(mixed);
    const spot = (nodeId: string) => layout.cards.find((card) => card.nodeId === nodeId);

    assert.equal(spot("a")?.x, 0);
    assert.ok((spot("b")?.x ?? 0) >= CARD_WIDTH);
    assert.ok((spot("c")?.x ?? 0) > (spot("b")?.x ?? 0));
  });

  it("is empty for a flow without steps", () => {
    assert.deepEqual(diagramLayoutOf({ nodes: [], edges: [] }), { width: 0, height: 0, cards: [], connectors: [], loops: [] });
  });
});
