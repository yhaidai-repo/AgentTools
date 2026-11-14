import { Position } from "@xyflow/react";
import type { Area } from "@/models/Area";
import type { Point } from "@/models/Point";
import type { Size } from "@/models/Size";
import { EDGE_CONTROLS_SIZE, edgeControlsPlace } from "./edgeControls";
import { edgeRoute, isBackwards } from "./loopArc";
import { rectanglesOverlap } from "./rectangles";
import { NODE_HEIGHT } from "./workspace";

// Where a loop's chip sits: on the path of the call that closes the loop, on a spot no card covers and the call's controls (shown
// when it is selected) don't use. A closing call that runs backwards is drawn as an arc around the cards (lib/loopArc), so its chip
// sits on the arc's outer line, whose controls are outside it. Pure, so the placement is tested without the canvas.

/** The room the chip takes (its box, a little over what it measures). */
export const LOOP_CHIP_SIZE: Size = { width: 64, height: 22 };

const CARD_MARGIN = 4;
const SAMPLES = 50;
const CURVATURE = 0.25;

/**
 * The centre of the chip for the call from `source` (the handle on the deciding card's right side) back to `target` (the handle on
 * the first card's left side): the point of the call's curve nearest its midpoint that is clear of every card and of the call's
 * controls. In a row of cards the curve runs through them, so the free points are the ones past the ends and in the gaps; where none
 * is wide enough the chip goes just above the row (else below it), at the curve's midpoint, which is still on the call's line.
 */
export function loopChipPlace(source: Point, target: Point, cards: readonly Area[]): Point {
  if (isBackwards(source, target)) {
    return edgeRoute({ source, target, sourcePosition: Position.Right, targetPosition: Position.Left }).midpoint;
  }

  const obstacles = [...cards.map((card) => grown(card, CARD_MARGIN)), edgeControlsArea(source, target)];
  const along = Array.from({ length: SAMPLES + 1 }, (_, step) => step / SAMPLES).sort((a, b) => Math.abs(a - 0.5) - Math.abs(b - 0.5)).map((t) => pointOnCall(source, target, t));
  const middle = pointOnCall(source, target, 0.5);
  const lift = NODE_HEIGHT / 2 + LOOP_CHIP_SIZE.height / 2 + CARD_MARGIN;
  const candidates = [...along, { x: middle.x, y: middle.y - lift }, { x: middle.x, y: middle.y + lift }];

  return candidates.find((spot) => obstacles.every((obstacle) => !rectanglesOverlap(chipAt(spot), obstacle))) ?? middle;
}

/** The point at `t` (0 at the source, 1 at the target) of the curve React Flow draws for a call from a right-side handle to a left-side one. */
function pointOnCall(source: Point, target: Point, t: number): Point {
  const offset = controlOffset(target.x - source.x);
  const first = { x: source.x + offset, y: source.y };
  const second = { x: target.x - offset, y: target.y };

  return { x: cubic(source.x, first.x, second.x, target.x, t), y: cubic(source.y, first.y, second.y, target.y, t) };
}

// React Flow's getBezierPath: a handle to the right of its target pushes the control point out half the distance; one to the left, by the square root.
function controlOffset(distance: number): number {
  return distance >= 0 ? 0.5 * distance : CURVATURE * 25 * Math.sqrt(-distance);
}

function cubic(p0: number, p1: number, p2: number, p3: number, t: number): number {
  const u = 1 - t;

  return u * u * u * p0 + 3 * u * u * t * p1 + 3 * u * t * t * p2 + t * t * t * p3;
}

function chipAt(centre: Point): Area {
  return { x: centre.x - LOOP_CHIP_SIZE.width / 2, y: centre.y - LOOP_CHIP_SIZE.height / 2, width: LOOP_CHIP_SIZE.width, height: LOOP_CHIP_SIZE.height };
}

function edgeControlsArea(source: Point, target: Point): Area {
  const top = edgeControlsPlace(source, target);

  return { x: top.x - EDGE_CONTROLS_SIZE.width / 2, y: top.y, width: EDGE_CONTROLS_SIZE.width, height: EDGE_CONTROLS_SIZE.height };
}

function grown(area: Area, by: number): Area {
  return { x: area.x - by, y: area.y - by, width: area.width + 2 * by, height: area.height + 2 * by };
}
