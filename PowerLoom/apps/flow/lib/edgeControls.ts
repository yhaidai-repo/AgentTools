import type { EdgeRoute } from "@/models/EdgeRoute";
import type { Point } from "@/models/Point";
import type { Size } from "@/models/Size";
import { NODE_HEIGHT } from "./workspace";

// Where a selected edge's controls (the remove ×) sit. Pure, so the placement is tested without the canvas.

/** The size the controls' box is planned with: a little over what the × measures, so the plan never comes up short. */
export const EDGE_CONTROLS_SIZE: Size = { width: 24, height: 20 };

/** The space between the controls and the line, or the cards, under them. */
export const EDGE_CONTROLS_GAP = 12;

// The room the controls need beside the cards, over the width of the box, before they may sit on the line.
const EDGE_CONTROLS_MARGIN = 12;

/**
 * The top centre of the controls' box for the edge from `source` (the handle on the source card's right side) to `target`
 * (the handle on the target card's left side). The controls sit just above the edge's midpoint where the gap between the
 * cards holds them; on a short edge they would cover the cards' corners, so they sit above both cards instead.
 */
export function edgeControlsPlace(source: Point, target: Point): Point {
  const x = (source.x + target.x) / 2;

  if (hasRoomBetweenCards(source, target)) {
    return { x, y: (source.y + target.y) / 2 - EDGE_CONTROLS_GAP - EDGE_CONTROLS_SIZE.height };
  }

  return { x, y: Math.min(source.y, target.y) - NODE_HEIGHT / 2 - EDGE_CONTROLS_SIZE.height - EDGE_CONTROLS_GAP };
}

/**
 * Where the controls sit for a drawn `route`: for an arc, just outside its outermost point (above an arc over the cards, below one
 * under them), so they never sit on the line; for a forward connection, where `edgeControlsPlace` puts them.
 */
export function routeControlsPlace(route: EdgeRoute, source: Point, target: Point): Point {
  if (route.side === "above") {
    return { x: route.midpoint.x, y: route.midpoint.y - EDGE_CONTROLS_GAP - EDGE_CONTROLS_SIZE.height };
  }

  if (route.side === "below") {
    return { x: route.midpoint.x, y: route.midpoint.y + EDGE_CONTROLS_GAP };
  }

  return edgeControlsPlace(source, target);
}

/**
 * The bottom centre of an orchestrated call's limits: over the line's middle and above both cards (and above an arc over them),
 * since the panel is wider than the gap between two cards.
 */
export function callSettingsPlace(route: EdgeRoute, source: Point, target: Point): Point {
  const highest = Math.min(source.y - NODE_HEIGHT / 2, target.y - NODE_HEIGHT / 2, route.midpoint.y);

  return { x: route.midpoint.x, y: highest - EDGE_CONTROLS_GAP };
}

function hasRoomBetweenCards(source: Point, target: Point): boolean {
  return target.x - source.x >= EDGE_CONTROLS_SIZE.width + EDGE_CONTROLS_MARGIN;
}
