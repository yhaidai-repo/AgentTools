import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { Area } from "@/models/Area";
import type { SavedDefinition, SavedEdge, SavedNode } from "@/models/FlowDefinition";
import { diagramArcShape, diagramLoopChipPlace, diagramRouteOf, laneYOf, LANE_MARGIN } from "./diagramRoutes";
import { CARD_HEIGHT, CARD_WIDTH, diagramLayoutOf } from "./executionDiagram";
import { LOOP_CHIP_SIZE } from "./loopChipRoom";
import { rectanglesOverlap } from "./rectangles";

// Without a saved position, so the diagram lays the nodes out in columns.
function node(id: string): SavedNode {
  return { id, type: "agent", agent: id, kind: "k", title: id, runs: 1 } as SavedNode;
}

function edge(id: string, from: string, to: string, kind: SavedEdge["kind"]): SavedEdge {
  return { id, from, to, kind };
}

// FX-004 "Delivery": Refinement -> Planning -> {Research, Implementation, Tech-writer}, Implementation <-> Review (a loop), Review -> Autotest.
const delivery: SavedDefinition = {
  nodes: ["refinement", "planning", "research", "implementation", "techwriter", "review", "autotest"].map(node),
  edges: [
    edge("e1", "refinement", "planning", "required"),
    edge("e2", "refinement", "research", "optional"),
    edge("e3", "refinement", "techwriter", "optional"),
    edge("e4", "planning", "research", "optional"),
    edge("e5", "planning", "implementation", "required"),
    edge("e6", "planning", "techwriter", "optional"),
    edge("e7", "research", "techwriter", "optional"),
    edge("e8", "implementation", "review", "required"),
    edge("e9", "review", "implementation", "optional"),
    edge("e10", "review", "autotest", "optional"),
  ],
  loops: [{ closingEdge: "e9", max: 3 }],
};

function areaOf(layout: ReturnType<typeof diagramLayoutOf>, nodeId: string): Area {
  const card = layout.cards.find((each) => each.nodeId === nodeId);

  return { x: card?.x ?? NaN, y: card?.y ?? NaN, width: CARD_WIDTH, height: CARD_HEIGHT };
}

// The straight pieces of a path ("M x,y", "L x,y", "H x" and the like); curves are checked by their ends.
function laneOf(path: string): { y: number; x1: number; x2: number } | null {
  const found = /L (-?[\d.]+),(-?[\d.]+)/.exec(path);
  const start = /(-?[\d.]+),(-?[\d.]+) L/.exec(path);

  return found && start ? { y: Number(found[2]), x1: Number(start[1]), x2: Number(found[1]) } : null;
}

describe("diagramRouteOf", () => {
  it("draws a call into the next column as the canvas's curve, from the right side to the left side", () => {
    const from: Area = { x: 0, y: 0, width: CARD_WIDTH, height: CARD_HEIGHT };
    const to: Area = { x: 236, y: 40, width: CARD_WIDTH, height: CARD_HEIGHT };
    const route = diagramRouteOf(from, to, [from, to]);

    assert.ok(route.path.startsWith(`M${CARD_WIDTH},${CARD_HEIGHT / 2} C`));
    assert.ok(route.path.endsWith(`236,${40 + CARD_HEIGHT / 2}`));
  });

  it("draws a call back as an arc around both cards, not a straight line", () => {
    const left: Area = { x: 0, y: 0, width: CARD_WIDTH, height: CARD_HEIGHT };
    const right: Area = { x: 236, y: 0, width: CARD_WIDTH, height: CARD_HEIGHT };
    const route = diagramRouteOf(right, left, [left, right]);

    assert.ok(route.path.includes(" A "));
    assert.ok(route.bounds.y < 0, "the arc reaches above the cards");
  });

  it("takes a lane past the cards a call over several columns would cut through", () => {
    const layout = diagramLayoutOf(delivery);
    const cards = delivery.nodes.map((each) => areaOf(layout, each.id));
    const planning = areaOf(layout, "planning");
    const route = diagramRouteOf(areaOf(layout, "refinement"), areaOf(layout, "research"), cards);
    const lane = laneOf(route.path);

    assert.ok(lane, route.path);
    assert.ok(lane.y <= planning.y - LANE_MARGIN || lane.y >= planning.y + planning.height + LANE_MARGIN, "the lane passes over or under Planning");
  });
});

describe("laneYOf", () => {
  it("runs between two stacked cards when the gap is on the way, else over or under them", () => {
    const top: Area = { x: 100, y: 0, width: 100, height: 40 };
    const bottom: Area = { x: 100, y: 80, width: 100, height: 40 };

    assert.equal(laneYOf({ x: 0, y: 60 }, { x: 300, y: 60 }, [top, bottom]), 60);
  });
});

describe("diagramLayoutOf for the Delivery flow", () => {
  const layout = diagramLayoutOf(delivery);
  const cards = delivery.nodes.map((each) => areaOf(layout, each.id));
  const connector = (id: string) => layout.connectors.find((each) => each.id === id);

  it("routes every call, keeping solid for required and dashed for optional", () => {
    assert.equal(layout.connectors.length, delivery.edges.length);
    assert.equal(connector("e1")?.kind, "required");
    assert.equal(connector("e2")?.kind, "optional");
    assert.equal(connector("e8")?.kind, "required");
    assert.equal(connector("e9")?.kind, "optional");
  });

  it("draws the loop's closing call as an arc, with its chip, and the forward call of the loop as a curve", () => {
    assert.ok(connector("e9")?.path.includes(" A "));
    assert.ok(!connector("e8")?.path.includes(" A "));
    assert.deepEqual(layout.loops.map((chip) => [chip.edgeId, chip.max]), [["e9", 3]]);
  });

  it("keeps the two calls of the loop, and the calls into Tech-writer, on lines of their own", () => {
    const paths = layout.connectors.map((each) => each.path);

    assert.equal(new Set(paths).size, paths.length);
    assert.notEqual(connector("e8")?.path, connector("e9")?.path);
    assert.notDeepEqual(connector("e6")?.midpoint, connector("e7")?.midpoint);
  });

  it("passes no card that isn't a call's source or target", () => {
    for (const each of layout.connectors) {
      const lane = laneOf(each.path);
      const others = delivery.nodes.filter((other) => other.id !== each.from && other.id !== each.to).map((other) => areaOf(layout, other.id));

      if (lane) {
        const bar = { x: lane.x1, y: lane.y, width: lane.x2 - lane.x1, height: 0.001 };

        assert.ok(others.every((card) => !rectanglesOverlap(bar, card)), `${each.id} cuts through a card`);
      }
    }
  });

  it("puts the loop's chip where no card is, and keeps cards, arcs and chip inside the diagram", () => {
    const chip = layout.loops[0];
    const chipBox: Area = { x: chip.x - LOOP_CHIP_SIZE.width / 2, y: chip.y - LOOP_CHIP_SIZE.height / 2, width: LOOP_CHIP_SIZE.width, height: LOOP_CHIP_SIZE.height };
    const inside = (area: Area) => area.x >= 0 && area.y >= 0 && area.x + area.width <= layout.width && area.y + area.height <= layout.height;

    assert.ok(cards.every((card) => !rectanglesOverlap(chipBox, card)));
    assert.ok([...cards, chipBox, ...layout.connectors.map((each) => each.bounds)].every(inside));
  });

  it("swings the loop's arc to the side where no card is in its way", () => {
    const review = areaOf(layout, "review");
    const implementation = areaOf(layout, "implementation");
    const shape = diagramArcShape(review, implementation, cards);
    const place = diagramLoopChipPlace(review, implementation, cards);

    assert.ok(shape.side === "above" || shape.side === "below");
    assert.ok(Number.isFinite(place.x) && Number.isFinite(place.y));
  });
});

describe("diagramLayoutOf without loops or long calls", () => {
  it("is as large as its cards", () => {
    const chain: SavedDefinition = { nodes: [node("a"), node("b")], edges: [edge("e1", "a", "b", "required")] };
    const layout = diagramLayoutOf(chain);

    assert.equal(layout.height, CARD_HEIGHT);
    assert.deepEqual(layout.loops, []);
  });
});
