import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { Position } from "@xyflow/react";
import type { Point } from "@/models/Point";
import { callSettingsPlace, EDGE_CONTROLS_GAP, EDGE_CONTROLS_SIZE, edgeControlsPlace } from "./edgeControls";
import { edgeRoute } from "./loopArc";
import { NODE_HEIGHT, NODE_WIDTH } from "./workspace";

interface Box {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

const controlsBox = (place: Point): Box => ({ left: place.x - EDGE_CONTROLS_SIZE.width / 2, top: place.y, right: place.x + EDGE_CONTROLS_SIZE.width / 2, bottom: place.y + EDGE_CONTROLS_SIZE.height });
const sourceCard = (source: Point): Box => ({ left: source.x - NODE_WIDTH, top: source.y - NODE_HEIGHT / 2, right: source.x, bottom: source.y + NODE_HEIGHT / 2 });
const targetCard = (target: Point): Box => ({ left: target.x, top: target.y - NODE_HEIGHT / 2, right: target.x + NODE_WIDTH, bottom: target.y + NODE_HEIGHT / 2 });
const intersects = (a: Box, b: Box) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;

function assertClearsBothCards(source: Point, target: Point) {
  const box = controlsBox(edgeControlsPlace(source, target));

  assert.equal(intersects(box, sourceCard(source)), false);
  assert.equal(intersects(box, targetCard(target)), false);
}

describe("callSettingsPlace", () => {
  const placeOf = (source: Point, target: Point) => callSettingsPlace(edgeRoute({ source, target, sourcePosition: Position.Right, targetPosition: Position.Left }), source, target);

  it("ends the limits above both cards, over the line's middle", () => {
    const place = placeOf({ x: 260, y: 144 }, { x: 320, y: 64 });

    assert.equal(place.x, 290);
    assert.equal(place.y, 64 - NODE_HEIGHT / 2 - EDGE_CONTROLS_GAP);
  });

  it("stays above both cards on a backwards connection, whichever side its arc takes", () => {
    for (const target of [{ x: 100, y: 24 }, { x: 100, y: 144 }]) {
      assert.ok(placeOf({ x: 460, y: 64 }, target).y <= Math.min(64, target.y) - NODE_HEIGHT / 2 - EDGE_CONTROLS_GAP);
    }
  });
});

describe("edgeControlsPlace", () => {
  it("puts the controls above both cards on a 30 px edge, centred on its midpoint", () => {
    const source = { x: 260, y: 64 };
    const target = { x: 290, y: 64 };
    const place = edgeControlsPlace(source, target);

    assert.equal(place.x, 275);
    assert.equal(place.y, 64 - NODE_HEIGHT / 2 - EDGE_CONTROLS_SIZE.height - EDGE_CONTROLS_GAP);
    assertClearsBothCards(source, target);
  });

  it("puts the controls above the higher card when the 30 px edge climbs or falls", () => {
    assertClearsBothCards({ x: 260, y: 64 }, { x: 290, y: 144 });
    assertClearsBothCards({ x: 260, y: 144 }, { x: 290, y: 64 });
    assert.equal(edgeControlsPlace({ x: 260, y: 144 }, { x: 290, y: 64 }).y, 64 - NODE_HEIGHT / 2 - EDGE_CONTROLS_SIZE.height - EDGE_CONTROLS_GAP);
  });

  it("keeps the controls just above the midpoint on a 300 px edge, between the cards", () => {
    const source = { x: 260, y: 64 };
    const target = { x: 560, y: 64 };
    const place = edgeControlsPlace(source, target);

    assert.equal(place.x, 410);
    assert.equal(place.y, 64 - EDGE_CONTROLS_GAP - EDGE_CONTROLS_SIZE.height);
    assertClearsBothCards(source, target);
  });

  it("keeps the controls between the cards on a 300 px edge that climbs or falls", () => {
    assertClearsBothCards({ x: 260, y: 64 }, { x: 560, y: 264 });
    assertClearsBothCards({ x: 260, y: 264 }, { x: 560, y: 64 });
  });

  it("puts the controls above both cards when the target lies behind the source", () => {
    assertClearsBothCards({ x: 460, y: 64 }, { x: 100, y: 64 });
  });
});
