import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { Area } from "@/models/Area";
import type { Point } from "@/models/Point";
import { Position } from "@xyflow/react";
import { LOOP_CHIP_SIZE, loopChipPlace } from "./loopChipPlace";
import { rectanglesOverlap } from "./rectangles";
import { NODE_HEIGHT, NODE_WIDTH } from "./workspace";
import { EDGE_CONTROLS_SIZE, routeControlsPlace } from "./edgeControls";
import { edgeRoute } from "./loopArc";

const ROW_STEP = NODE_WIDTH + 60;

function card(at: Point): Area {
  return { x: at.x, y: at.y, width: NODE_WIDTH, height: NODE_HEIGHT };
}

// N cards in a row, the loop running left to right and the call back from the last into the first.
function row(count: number): Area[] {
  return Array.from({ length: count }, (_, index) => card({ x: 100 + index * ROW_STEP, y: 100 }));
}

// N cards on a circle, first at the top, the loop running round it.
function ring(count: number): Area[] {
  return Array.from({ length: count }, (_, index) => {
    const angle = -Math.PI / 2 + (index * 2 * Math.PI) / count;

    return card({ x: 600 + 300 * Math.cos(angle) - NODE_WIDTH / 2, y: 400 + 300 * Math.sin(angle) - NODE_HEIGHT / 2 });
  });
}

function closingCall(cards: readonly Area[]): { source: Point; target: Point } {
  const decider = cards[cards.length - 1];
  const entry = cards[0];

  return { source: { x: decider.x + NODE_WIDTH, y: decider.y + NODE_HEIGHT / 2 }, target: { x: entry.x, y: entry.y + NODE_HEIGHT / 2 } };
}

// The closing call as the canvas draws it: a curve, or an arc around the cards when it runs backwards.
function drawnCall(source: Point, target: Point) {
  return edgeRoute({ source, target, sourcePosition: Position.Right, targetPosition: Position.Left });
}

function chipArea(centre: Point): Area {
  return { x: centre.x - LOOP_CHIP_SIZE.width / 2, y: centre.y - LOOP_CHIP_SIZE.height / 2, width: LOOP_CHIP_SIZE.width, height: LOOP_CHIP_SIZE.height };
}

describe("loopChipPlace", () => {
  for (const [layout, make] of [["a row", row], ["a ring", ring]] as const) {
    for (const count of [2, 3, 4]) {
      it(`puts the chip of a ${count}-card loop in ${layout} where no card is, clear of the call's controls`, () => {
        const cards = make(count);
        const { source, target } = closingCall(cards);
        const spot = loopChipPlace(source, target, cards);
        const controls = routeControlsPlace(drawnCall(source, target), source, target);

        assert.equal(cards.some((each) => rectanglesOverlap(chipArea(spot), each)), false, "covers a card");
        assert.equal(rectanglesOverlap(chipArea(spot), { x: controls.x - EDGE_CONTROLS_SIZE.width / 2, y: controls.y, width: EDGE_CONTROLS_SIZE.width, height: EDGE_CONTROLS_SIZE.height }), false, "covers the controls");
      });
    }
  }

  it("puts the chip at the middle of the call as it is drawn when nothing is in the way, as in a ring", () => {
    for (const count of [2, 3, 4]) {
      const cards = ring(count);
      const { source, target } = closingCall(cards);
      const middle = drawnCall(source, target).midpoint;
      const spot = loopChipPlace(source, target, cards);

      assert.ok(Math.hypot(spot.x - middle.x, spot.y - middle.y) < 0.001, `${count} cards`);
    }
  });

  it("puts the chip of a row's loop on the arc the call runs along, outside the cards", () => {
    const cards = row(2);
    const { source, target } = closingCall(cards);
    const arc = drawnCall(source, target);
    const spot = loopChipPlace(source, target, cards);

    assert.deepEqual(spot, arc.midpoint);
    assert.ok(spot.y < cards[0].y, "above the row");
  });

  it("never sits at the middle of the cards: in an odd row that is a card's centre", () => {
    const cards = row(3);
    const { source, target } = closingCall(cards);
    const spot = loopChipPlace(source, target, cards);

    assert.notDeepEqual(spot, { x: cards[1].x + NODE_WIDTH / 2, y: cards[1].y + NODE_HEIGHT / 2 });
    assert.equal(cards.some((each) => rectanglesOverlap(chipArea(spot), each)), false);
  });

  it("follows the cards when they move", () => {
    const cards = ring(3);
    const { source, target } = closingCall(cards);
    const before = loopChipPlace(source, target, cards);
    const shifted = loopChipPlace({ x: source.x + 50, y: source.y + 20 }, { x: target.x + 50, y: target.y + 20 }, cards.map((each) => ({ ...each, x: each.x + 50, y: each.y + 20 })));

    assert.ok(Math.abs(shifted.x - before.x - 50) < 0.001 && Math.abs(shifted.y - before.y - 20) < 0.001);
  });
});
