import { getBezierPath } from "@xyflow/react";
import type { ArcSide } from "@/models/ArcSide";
import type { EdgeEnds } from "@/models/EdgeEnds";
import type { EdgeRoute } from "@/models/EdgeRoute";
import type { Point } from "@/models/Point";
import { FRAME_PADDING, NODE_HEIGHT, NODE_WIDTH } from "./workspace";

// How a connection is drawn. A forward one is React Flow's bezier. A backwards one (its target's handle at or behind its source's)
// would be an S-curve through the middle, and the two connections of a loop between stacked cards would cross into an X, so it
// swings around the outside of both cards instead and the two read as a ring. Pure, so the shape is tested without the canvas.

/** How far the target's handle may lie ahead of the source's before the connection still counts as backwards. */
export const BACKWARDS_MARGIN = 8;

/** The space an arc keeps between its line and the cards it passes: less than the frame's padding, so the arc stays inside its
 *  pipeline's frame. */
export const ARC_CLEARANCE = FRAME_PADDING - 8;

// At most half the clearance, so a corner fits between a card and the arc's leg.
const CORNER_RADIUS = 8;

/** The path of the connection from the source's handle to the target's, and its middle; `side` is set when the path is an arc. */
export function edgeRoute(ends: EdgeEnds): EdgeRoute {
  if (isBackwards(ends.source, ends.target)) {
    return arcRoute(ends.source, ends.target);
  }

  return bezierRoute(ends);
}

export function isBackwards(source: Point, target: Point): boolean {
  return target.x <= source.x + BACKWARDS_MARGIN;
}

/** Above when the target is higher than or level with the source (y grows downwards), else below, so a loop's two arcs take opposite sides. */
export function arcSide(source: Point, target: Point): ArcSide {
  return target.y <= source.y ? "above" : "below";
}

function bezierRoute({ source, target, sourcePosition, targetPosition }: EdgeEnds): EdgeRoute {
  const [path, x, y] = getBezierPath({ sourceX: source.x, sourceY: source.y, targetX: target.x, targetY: target.y, sourcePosition, targetPosition });

  return { path, midpoint: { x, y }, side: null };
}

function arcRoute(source: Point, target: Point): EdgeRoute {
  const side = arcSide(source, target);
  const frame: ArcFrame = {
    side,
    rightX: Math.max(source.x, target.x + NODE_WIDTH) + ARC_CLEARANCE,
    leftX: Math.min(source.x - NODE_WIDTH, target.x) - ARC_CLEARANCE,
    farY: outerY(source, target, side)
  };

  return { path: arcPath(source, target, frame), midpoint: { x: (frame.leftX + frame.rightX) / 2, y: frame.farY }, side };
}

/** The line the arc runs along past the cards: clear of the top of the higher card, or of the bottom of the lower one. */
function outerY(source: Point, target: Point, side: ArcSide): number {
  if (side === "above") {
    return Math.min(source.y, target.y) - NODE_HEIGHT / 2 - ARC_CLEARANCE;
  }

  return Math.max(source.y, target.y) + NODE_HEIGHT / 2 + ARC_CLEARANCE;
}

interface ArcFrame {
  side: ArcSide;
  rightX: number;
  leftX: number;
  farY: number;
}

// Leaves the source going right, runs out to the right leg, up (above) or down (below) it, back along the far line, then down or up
// the left leg and into the target going right. Every corner is a quarter circle, and all turn the same way: left (counter-clockwise
// on screen) for an arc above the cards, right (clockwise) for one below.
function arcPath(source: Point, target: Point, frame: ArcFrame): string {
  const { rightX, leftX, farY } = frame;
  const r = CORNER_RADIUS;
  const outward = frame.side === "above" ? -1 : 1;
  const sweep = frame.side === "above" ? 0 : 1;
  const corner = (x: number, y: number) => `A ${r},${r} 0 0 ${sweep} ${x},${y}`;

  return [
    `M ${source.x},${source.y}`,
    `H ${rightX - r}`,
    corner(rightX, source.y + outward * r),
    `V ${farY - outward * r}`,
    corner(rightX - r, farY),
    `H ${leftX + r}`,
    corner(leftX, farY - outward * r),
    `V ${target.y + outward * r}`,
    corner(leftX + r, target.y),
    `H ${target.x}`
  ].join(" ");
}
