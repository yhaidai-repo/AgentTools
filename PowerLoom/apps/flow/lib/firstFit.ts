import type { CanvasNode } from "@/models/CanvasNode";
import { barBottomPx, fitPadding } from "./fitPadding";
import { isPipeline } from "./workspace";

/** The least zoom of the first view: smaller, the cards are unreadable, and the viewer can zoom out from there. */
export const FIRST_FIT_MIN_ZOOM = 0.6;

export interface FitGroup {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

/**
 * The groups the first view fits: from the top-left one, as many as still show at FIRST_FIT_MIN_ZOOM or more in the room under the
 * bar, so a vault with many flows opens on its first flows instead of all of them at a tiny zoom. `room` is the canvas
 * minus the padding the fit keeps (see fitPadding).
 */
export function firstFitGroupIds(groups: readonly FitGroup[], room: { width: number; height: number }, minZoom = FIRST_FIT_MIN_ZOOM): string[] {
  const ordered = [...groups].sort((a, b) => a.y - b.y || a.x - b.x);
  const taken: FitGroup[] = [];

  for (const group of ordered) {
    if (taken.length > 0 && zoomToShow([...taken, group], room) < minZoom) {
      break;
    }

    taken.push(group);
  }

  return taken.map((group) => group.id);
}

function zoomToShow(groups: readonly FitGroup[], room: { width: number; height: number }): number {
  const left = Math.min(...groups.map((group) => group.x));
  const top = Math.min(...groups.map((group) => group.y));
  const right = Math.max(...groups.map((group) => group.x + group.width));
  const bottom = Math.max(...groups.map((group) => group.y + group.height));

  return Math.min(room.width / (right - left), room.height / (bottom - top));
}

const FIRST_FIT_SHARE = 0.15;
const FOCUS_FIT_SHARE = 0.2;
const ROOM_UNDER_BAR_PX = 16;

/** The options of the workspace's first fitView: the focused flow, or the top-left flows that show at a readable zoom; always under the top bar. */
export function firstFitOptions(nodes: readonly CanvasNode[], focusFlowId: string | null) {
  const top = barBottomPx();

  if (focusFlowId) {
    return { padding: fitPadding(FOCUS_FIT_SHARE, top), maxZoom: 1, minZoom: FIRST_FIT_MIN_ZOOM, nodes: [{ id: focusFlowId }] };
  }

  const room = { width: window.innerWidth * (1 - 2 * FIRST_FIT_SHARE), height: window.innerHeight * (1 - FIRST_FIT_SHARE) - top - ROOM_UNDER_BAR_PX };
  const groups = nodes.filter(isPipeline).map((node) => ({ id: node.id, x: node.position.x, y: node.position.y, width: node.width ?? 0, height: node.height ?? 0 }));
  const ids = firstFitGroupIds(groups, room);

  return { padding: fitPadding(FIRST_FIT_SHARE, top), maxZoom: 1, minZoom: FIRST_FIT_MIN_ZOOM, nodes: ids.length > 0 ? ids.map((id) => ({ id })) : undefined };
}
