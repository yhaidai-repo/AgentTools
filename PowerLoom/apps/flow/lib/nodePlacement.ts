import type { Point } from "@/models/Point";
import { NODE_HEIGHT, NODE_WIDTH } from "./workspace";

// Where a new agent lands: the spot asked for, else the nearest one on a small grid that no node of its pipeline covers.

const NODE_GAP = 16;
const GRID_STEP = 20;
const MAX_RINGS = 40;

/** The nearest spot to `wanted` (the frame's local coordinates) where a node clears every node in `taken`. */
export function freeSpot(wanted: Point, taken: readonly Point[]): Point {
  const rings = Array.from({ length: MAX_RINGS + 1 }, (_, ring) => ringAround(wanted, ring).filter((point) => !takenAt(point, taken)));
  const free = rings.find((points) => points.length > 0);

  return free ? nearest(wanted, free) : belowAll(wanted, taken);
}

function takenAt(point: Point, taken: readonly Point[]): boolean {
  return taken.some((other) => overlap(point, other));
}

function overlap(a: Point, b: Point): boolean {
  const sideBySide = a.x < b.x + NODE_WIDTH + NODE_GAP && b.x < a.x + NODE_WIDTH + NODE_GAP;
  const stacked = a.y < b.y + NODE_HEIGHT + NODE_GAP && b.y < a.y + NODE_HEIGHT + NODE_GAP;

  return sideBySide && stacked;
}

function ringAround(center: Point, ring: number): Point[] {
  const offsets = Array.from({ length: 2 * ring + 1 }, (_, index) => index - ring);
  const steps = offsets.flatMap((offset) => [{ x: offset, y: -ring }, { x: offset, y: ring }, { x: -ring, y: offset }, { x: ring, y: offset }]);

  return steps.map((step) => ({ x: center.x + step.x * GRID_STEP, y: center.y + step.y * GRID_STEP })).filter((point) => point.x >= 0 && point.y >= 0);
}

function nearest(wanted: Point, points: readonly Point[]): Point {
  return points.reduce((best, point) => (distance(wanted, point) < distance(wanted, best) ? point : best));
}

function distance(a: Point, b: Point): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function belowAll(wanted: Point, taken: readonly Point[]): Point {
  return { x: wanted.x, y: Math.max(0, ...taken.map((point) => point.y)) + NODE_HEIGHT + NODE_GAP };
}
