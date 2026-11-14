import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { Position, getBezierPath } from "@xyflow/react";
import type { EdgeEnds } from "@/models/EdgeEnds";
import type { Point } from "@/models/Point";
import { EDGE_CONTROLS_GAP, EDGE_CONTROLS_SIZE, routeControlsPlace } from "./edgeControls";
import { ARC_CLEARANCE, ARC_CORNER_RADIUS, arcSide, edgeRoute, isBackwards } from "./loopArc";
import { NODE_HEIGHT, NODE_WIDTH } from "./workspace";

interface Box {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

const endsOf = (source: Point, target: Point): EdgeEnds => ({ source, target, sourcePosition: Position.Right, targetPosition: Position.Left });
const sourceCard = (source: Point): Box => ({ left: source.x - NODE_WIDTH, top: source.y - NODE_HEIGHT / 2, right: source.x, bottom: source.y + NODE_HEIGHT / 2 });
const targetCard = (target: Point): Box => ({ left: target.x, top: target.y - NODE_HEIGHT / 2, right: target.x + NODE_WIDTH, bottom: target.y + NODE_HEIGHT / 2 });
const intersects = (a: Box, b: Box) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
const boxBetween = (from: Point, to: Point): Box => ({ left: Math.min(from.x, to.x), top: Math.min(from.y, to.y), right: Math.max(from.x, to.x), bottom: Math.max(from.y, to.y) });

// The box each piece of the arc path lies in: a line is its own thin box, a quarter circle lies in the box of its two ends.
function pathBoxes(path: string): Box[] {
  const tokens = path.split(" ");
  const boxes: Box[] = [];
  let at: Point = { x: 0, y: 0 };

  for (let index = 0; index < tokens.length; ) {
    const command = tokens[index];

    if (command === "M") {
      at = pointOf(tokens[index + 1]);
      index += 2;
    } else if (command === "A") {
      const end = pointOf(tokens[index + 6]);

      boxes.push(boxBetween(at, end));
      at = end;
      index += 7;
    } else {
      const value = Number(tokens[index + 1]);
      const end = command === "H" ? { x: value, y: at.y } : { x: at.x, y: value };

      boxes.push(boxBetween(at, end));
      at = end;
      index += 2;
    }
  }

  return boxes;
}

const pointOf = (text: string): Point => {
  const [x, y] = text.split(",").map(Number);

  return { x, y };
};

function assertPathClearsBothCards(source: Point, target: Point) {
  const route = edgeRoute(endsOf(source, target));
  const cards = [sourceCard(source), targetCard(target)];

  for (const box of pathBoxes(route.path)) {
    assert.equal(cards.some((card) => intersects(box, card)), false, `${route.path} crosses a card`);
  }
}

const stacked = { aSource: { x: 300, y: 64 }, aTarget: { x: 100, y: 64 }, bSource: { x: 300, y: 144 }, bTarget: { x: 100, y: 144 } };

describe("isBackwards", () => {
  it("is false for a target ahead of the source, and for one a few pixels ahead", () => {
    assert.equal(isBackwards({ x: 260, y: 64 }, { x: 560, y: 64 }), false);
    assert.equal(isBackwards({ x: 260, y: 64 }, { x: 290, y: 64 }), false);
  });

  it("is true for a target level with or behind the source", () => {
    assert.equal(isBackwards({ x: 260, y: 64 }, { x: 260, y: 144 }), true);
    assert.equal(isBackwards({ x: 460, y: 64 }, { x: 100, y: 64 }), true);
  });
});

describe("edgeRoute for a forward connection", () => {
  it("keeps React Flow's bezier and its midpoint", () => {
    const source = { x: 260, y: 64 };
    const target = { x: 560, y: 144 };
    const route = edgeRoute(endsOf(source, target));
    const [path, x, y] = getBezierPath({ sourceX: source.x, sourceY: source.y, targetX: target.x, targetY: target.y, sourcePosition: Position.Right, targetPosition: Position.Left });

    assert.equal(route.path, path);
    assert.deepEqual(route.midpoint, { x, y });
    assert.equal(route.side, null);
  });
});

describe("edgeRoute for a backwards connection", () => {
  it("leaves the source going right and enters the target from the left", () => {
    const source = { x: 300, y: 64 };
    const target = { x: 100, y: 144 };
    const tokens = edgeRoute(endsOf(source, target)).path.split(" ");

    assert.deepEqual(tokens.slice(0, 4), ["M", "300,64", "H", String(300 + ARC_CLEARANCE - ARC_CORNER_RADIUS)]);
    assert.ok(pointOf(tokens[tokens.length - 3]).x < target.x);
    assert.deepEqual(tokens.slice(-2), ["H", "100"]);
  });

  it("stays outside both cards for stacked, level, offset and far-behind cards, above and below", () => {
    assertPathClearsBothCards(stacked.aSource, stacked.bTarget);
    assertPathClearsBothCards(stacked.bSource, stacked.aTarget);
    assertPathClearsBothCards({ x: 460, y: 64 }, { x: 100, y: 64 });
    assertPathClearsBothCards({ x: 300, y: 64 }, { x: 180, y: 144 });
    assertPathClearsBothCards({ x: 300, y: 144 }, { x: 180, y: 64 });
    assertPathClearsBothCards({ x: 300, y: 64 }, { x: 100, y: 400 });
    assertPathClearsBothCards({ x: 300, y: 400 }, { x: 100, y: 64 });
  });

  it("keeps the fixed clearance from the cards", () => {
    const above = edgeRoute(endsOf(stacked.bSource, stacked.aTarget));
    const below = edgeRoute(endsOf(stacked.aSource, stacked.bTarget));

    assert.equal(above.midpoint.y, 64 - NODE_HEIGHT / 2 - ARC_CLEARANCE);
    assert.equal(below.midpoint.y, 144 + NODE_HEIGHT / 2 + ARC_CLEARANCE);
  });

  it("passes above when the target is higher or level, below when it is lower", () => {
    assert.equal(arcSide({ x: 300, y: 144 }, { x: 100, y: 64 }), "above");
    assert.equal(arcSide({ x: 300, y: 64 }, { x: 100, y: 64 }), "above");
    assert.equal(arcSide({ x: 300, y: 64 }, { x: 100, y: 144 }), "below");
  });

  it("takes opposite sides for the two connections of a stacked two-step loop", () => {
    const down = edgeRoute(endsOf(stacked.aSource, stacked.bTarget));
    const up = edgeRoute(endsOf(stacked.bSource, stacked.aTarget));

    assert.equal(down.side, "below");
    assert.equal(up.side, "above");
    assert.ok(up.midpoint.y < 64 && down.midpoint.y > 144);
  });
});

describe("routeControlsPlace", () => {
  it("keeps the forward placement for a forward connection", () => {
    const source = { x: 260, y: 64 };
    const target = { x: 560, y: 64 };
    const place = routeControlsPlace(edgeRoute(endsOf(source, target)), source, target);

    assert.equal(place.x, 410);
    assert.equal(place.y, 64 - EDGE_CONTROLS_GAP - EDGE_CONTROLS_SIZE.height);
  });

  it("puts the controls just outside the outermost point of an arc", () => {
    const over = edgeRoute(endsOf(stacked.bSource, stacked.aTarget));
    const under = edgeRoute(endsOf(stacked.aSource, stacked.bTarget));
    const above = routeControlsPlace(over, stacked.bSource, stacked.aTarget);
    const below = routeControlsPlace(under, stacked.aSource, stacked.bTarget);

    assert.deepEqual(above, { x: over.midpoint.x, y: over.midpoint.y - EDGE_CONTROLS_GAP - EDGE_CONTROLS_SIZE.height });
    assert.deepEqual(below, { x: under.midpoint.x, y: under.midpoint.y + EDGE_CONTROLS_GAP });
  });
});
