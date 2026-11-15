import { Position } from "@xyflow/react";
import type { Area } from "@/models/Area";
import type { ArcShape } from "@/models/ArcShape";
import type { ArcSide } from "@/models/ArcSide";
import type { DiagramRoute } from "@/models/DiagramRoute";
import type { EdgeEnds } from "@/models/EdgeEnds";
import type { Point } from "@/models/Point";
import { arcLineOf, arcSide, edgeRoute, isBackwards } from "./loopArc";
import { loopChipPlace } from "./loopChipPlace";
import { CHIP_CARD_MARGIN, LOOP_CHIP_SIZE } from "./loopChipRoom";
import { grown, rectanglesOverlap } from "./rectangles";

// How the connections of an execution's diagram run, with the canvas's own routes (lib/loopArc edgeRoute): a call into the next
// column is the canvas's curve from the source's right side to the target's left side, and a call back (a loop's closing call) is
// its arc around both cards, on the side where the arc and its chip pass no other card. A call that skips columns would cut through
// the cards between, so it takes a lane past them: the canvas's curve into the lane, straight along it over the skipped columns, and
// the canvas's curve out of it into the target. Pure, so the routes are tested without the page.

/** The space a lane keeps from the cards it passes: under half the gap between two stacked cards, so a lane fits between them. */
export const LANE_MARGIN = 6;

/** The route of the call from the card `from` to the card `to`, past the diagram's `cards`. */
export function diagramRouteOf(from: Area, to: Area, cards: readonly Area[]): DiagramRoute {
  const source = rightHandleOf(from);
  const target = leftHandleOf(to);

  if (isBackwards(source, target)) {
    return arcRouteOf(source, target, diagramArcShape(from, to, cards));
  }

  const skipped = cards.filter((card) => card.x >= source.x && card.x + card.width <= target.x);

  if (skipped.length === 0) {
    return curveRouteOf(source, target);
  }

  return laneRouteOf(source, target, skipped);
}

/** The centre of the chip of the loop the call from `from` back to `to` closes: on its arc, clear of the cards (lib/loopChipPlace). */
export function diagramLoopChipPlace(from: Area, to: Area, cards: readonly Area[]): Point {
  return loopChipPlace(rightHandleOf(from), leftHandleOf(to), cards, diagramArcShape(from, to, cards));
}

/**
 * The arc of a call back from `from` to `to`, fitted to the diagram's cards: on the canvas's side (arcSide) when its line and chip
 * pass no card, else on the other side when that one does (a loop in the bottom row swings under it rather than through the gap
 * above it); on the canvas's side when neither does.
 */
export function diagramArcShape(from: Area, to: Area, cards: readonly Area[]): ArcShape {
  const card = { width: from.width, height: from.height };
  const source = rightHandleOf(from);
  const target = leftHandleOf(to);
  const usual = arcSide(source, target);
  const sides: ArcSide[] = [usual, usual === "above" ? "below" : "above"];
  const clear = sides.find((side) => isArcClear(source, target, { card, side }, cards));

  return { card, side: clear ?? usual };
}

/**
 * The height of the lane a call takes past the `skipped` cards: of the heights no skipped card (with LANE_MARGIN) covers (the source's,
 * the target's, the middle of a gap between two cards, just over or under one), the one nearest both ends, the earlier on a tie.
 */
export function laneYOf(source: Point, target: Point, skipped: readonly Area[]): number {
  const blocks = skipped.map((card) => grown(card, LANE_MARGIN)).sort((a, b) => a.y - b.y);
  const candidates = [source.y, target.y, ...gapMiddles(blocks), ...blocks.flatMap((block) => [block.y, block.y + block.height])];
  const free = candidates.filter((y) => isLaneFree(y, blocks));
  const cost = (y: number) => Math.abs(y - source.y) + Math.abs(y - target.y);

  return free.reduce((best, y) => (cost(y) < cost(best) ? y : best), blocks[0].y);
}

function arcRouteOf(source: Point, target: Point, shape: ArcShape): DiagramRoute {
  const route = edgeRoute(endsOf(source, target), shape);
  const line = arcLineOf(source, target, shape);
  const corners = [source, target, { x: line.leftX, y: line.farY }, { x: line.rightX, y: line.farY }];

  return { path: route.path, midpoint: route.midpoint, bounds: spanOf(corners) };
}

function curveRouteOf(source: Point, target: Point): DiagramRoute {
  const route = edgeRoute(endsOf(source, target));

  return { path: route.path, midpoint: route.midpoint, bounds: spanOf([source, target]) };
}

// The lane runs over the skipped columns, from the left side of the first to the right side of the last; the curves into and out
// of it fill the gaps between the columns, where no card is.
function laneRouteOf(source: Point, target: Point, skipped: readonly Area[]): DiagramRoute {
  const y = laneYOf(source, target, skipped);
  const start = { x: Math.min(...skipped.map((card) => card.x)), y };
  const end = { x: Math.max(...skipped.map((card) => card.x + card.width)), y };
  const into = edgeRoute(endsOf(source, start));
  const outOf = edgeRoute(endsOf(end, target));

  return { path: `${into.path} L ${end.x},${end.y} ${continuation(outOf.path)}`, midpoint: { x: (start.x + end.x) / 2, y }, bounds: spanOf([source, target, start, end]) };
}

// The route out of the lane goes on from where the lane ends, so its own "M x,y" is dropped.
function continuation(path: string): string {
  return path.replace(/^M\S+ /, "");
}

function isArcClear(source: Point, target: Point, shape: ArcShape, cards: readonly Area[]): boolean {
  const line = arcLineOf(source, target, shape);
  const reach = LOOP_CHIP_SIZE.height / 2 + CHIP_CARD_MARGIN;
  const band = { x: line.leftX, y: line.farY - reach, width: line.rightX - line.leftX, height: 2 * reach };

  return cards.every((card) => !rectanglesOverlap(band, card));
}

function gapMiddles(blocks: readonly Area[]): number[] {
  return blocks.slice(1).map((block, index) => (blocks[index].y + blocks[index].height + block.y) / 2);
}

// A lane along a card's grown edge touches it but does not pass through it.
function isLaneFree(y: number, blocks: readonly Area[]): boolean {
  return blocks.every((block) => y <= block.y || y >= block.y + block.height);
}

function rightHandleOf(card: Area): Point {
  return { x: card.x + card.width, y: card.y + card.height / 2 };
}

function leftHandleOf(card: Area): Point {
  return { x: card.x, y: card.y + card.height / 2 };
}

function endsOf(source: Point, target: Point): EdgeEnds {
  return { source, target, sourcePosition: Position.Right, targetPosition: Position.Left };
}

function spanOf(points: readonly Point[]): Area {
  const xs = points.map((point) => point.x);
  const ys = points.map((point) => point.y);
  const x = Math.min(...xs);
  const y = Math.min(...ys);

  return { x, y, width: Math.max(...xs) - x, height: Math.max(...ys) - y };
}
