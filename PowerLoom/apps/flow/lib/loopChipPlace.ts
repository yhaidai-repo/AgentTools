import type { ArcLine } from "@/models/ArcLine";
import type { ArcShape } from "@/models/ArcShape";
import type { Area } from "@/models/Area";
import type { Point } from "@/models/Point";
import { EDGE_CONTROLS_SIZE, edgeControlsPlace } from "./edgeControls";
import { ARC_CORNER_RADIUS, CANVAS_ARC, arcLineOf, isBackwards } from "./loopArc";
import { CHIP_CARD_MARGIN, LOOP_CHIP_SIZE } from "./loopChipRoom";
import type { Size } from "@/models/Size";
import { grown, overlapArea, rectanglesOverlap } from "./rectangles";
import { NODE_HEIGHT } from "./workspace";

// Where a loop's chip sits: on the path of the call that closes the loop, on a spot no card covers and the call's controls (shown
// when it is selected) don't use. A closing call that runs backwards is drawn as an arc around the cards (lib/loopArc), so its chip
// sits on the arc's outer line, whose controls are outside it. Pure, so the placement is tested without the canvas.

// How far apart the spots tried along an arc's line are.
const SLIDE_STEP = 8;
const SAMPLES = 50;
const CURVATURE = 0.25;

/**
 * The centre of the chip for the call from `source` (the handle on the deciding card's right side) back to `target` (the handle on
 * the first card's left side). A backwards call, as in a row of cards, is an arc: the chip sits on its far line, at the middle or
 * the free spot nearest it. A forward call is a curve: the chip takes the point of it nearest its midpoint that is clear of every
 * card and of the call's controls, else just above (or below) the midpoint. The arc is fitted to `shape` (the canvas's by default).
 */
export function loopChipPlace(source: Point, target: Point, cards: readonly Area[], shape: ArcShape = CANVAS_ARC, size: Size = LOOP_CHIP_SIZE): Point {
  if (isBackwards(source, target)) {
    return arcChipPlace(arcLineOf(source, target, shape), cards, size);
  }

  const obstacles = [...cards.map((card) => grown(card, CHIP_CARD_MARGIN)), edgeControlsArea(source, target)];
  const along = Array.from({ length: SAMPLES + 1 }, (_, step) => step / SAMPLES).sort((a, b) => Math.abs(a - 0.5) - Math.abs(b - 0.5)).map((t) => pointOnCall(source, target, t));
  const middle = pointOnCall(source, target, 0.5);
  const lift = NODE_HEIGHT / 2 + size.height / 2 + CHIP_CARD_MARGIN;
  const candidates = [...along, { x: middle.x, y: middle.y - lift }, { x: middle.x, y: middle.y + lift }];

  return candidates.find((spot) => isClear(spot, obstacles, size)) ?? leastCovered(candidates, obstacles, size);
}

// Another card (a row above, a second loop) may lie on the arc's line, so the chip slides along it, between the corners, to the
// free spot nearest the middle; the arc's controls sit outside the line.
function arcChipPlace(line: ArcLine, cards: readonly Area[], size: Size): Point {
  const obstacles = cards.map((card) => grown(card, CHIP_CARD_MARGIN));
  const spots = spotsAlong(line, size);

  return spots.find((spot) => isClear(spot, obstacles, size)) ?? leastCovered(spots, obstacles, size);
}

/** The spots along the line the chip fits on, the middle first, then outwards. */
function spotsAlong(line: ArcLine, size: Size): Point[] {
  const middle = (line.leftX + line.rightX) / 2;
  const first = line.leftX + ARC_CORNER_RADIUS + size.width / 2;
  const last = line.rightX - ARC_CORNER_RADIUS - size.width / 2;
  const count = Math.max(0, Math.floor((last - first) / SLIDE_STEP));
  const xs = Array.from({ length: count + 1 }, (_, step) => first + step * SLIDE_STEP).sort((a, b) => Math.abs(a - middle) - Math.abs(b - middle));

  return [middle, ...xs].map((x) => ({ x, y: line.farY }));
}

// No spot is free: the one whose chip covers the least of the cards, the earlier (nearer the middle) on a tie.
function leastCovered(spots: readonly Point[], obstacles: readonly Area[], size: Size): Point {
  const covered = (spot: Point) => obstacles.reduce((sum, obstacle) => sum + overlapArea(chipAt(spot, size), obstacle), 0);

  return spots.reduce((best, spot) => (covered(spot) < covered(best) ? spot : best));
}

function isClear(spot: Point, obstacles: readonly Area[], size: Size): boolean {
  return obstacles.every((obstacle) => !rectanglesOverlap(chipAt(spot, size), obstacle));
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

function chipAt(centre: Point, size: Size): Area {
  return { x: centre.x - size.width / 2, y: centre.y - size.height / 2, width: size.width, height: size.height };
}

function edgeControlsArea(source: Point, target: Point): Area {
  const top = edgeControlsPlace(source, target);

  return { x: top.x - EDGE_CONTROLS_SIZE.width / 2, y: top.y, width: EDGE_CONTROLS_SIZE.width, height: EDGE_CONTROLS_SIZE.height };
}
