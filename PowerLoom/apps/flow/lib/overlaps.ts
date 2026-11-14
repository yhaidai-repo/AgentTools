import type { FrameRect } from "@/models/FrameRect";
import type { Point } from "@/models/Point";
import type { Size } from "@/models/Size";
import { overlapDepth } from "./rectangles";
import { HEADER_HEIGHT, PIPELINE_GAP } from "./workspace";

// A pipeline's header sits above its frame, so the space a pipeline takes starts HEADER_HEIGHT above the frame's corner.

/** How far frames may overlap on load and be left alone: frames grew 4 px a side when FRAME_PADDING went from 24 to 28, so two
 *  saved less than 8 px apart now overlap, and moving them would be a move and a save nobody asked for. */
export const LOAD_OVERLAP_TOLERANCE = 8;

// Two frames overlap when they reach into each other further than `tolerance`; 0 counts any shared area.
function overlap(a: FrameRect, b: FrameRect, tolerance: number): boolean {
  return overlapDepth(withHeader(a), withHeader(b)) > tolerance;
}

function withHeader(frame: FrameRect): FrameRect {
  return { ...frame, y: frame.y - HEADER_HEIGHT, height: frame.height + HEADER_HEIGHT };
}

// Moves a frame down until it clears every frame already settled.
function settle(frame: FrameRect, settled: readonly FrameRect[], tolerance = 0): FrameRect {
  let current = frame;
  let blocker: FrameRect | undefined;

  do {
    const candidate = current;

    blocker = settled.find((other) => overlap(candidate, other, tolerance));
    if (blocker) {
      current = { ...current, y: blocker.y + blocker.height + PIPELINE_GAP + HEADER_HEIGHT };
    }
  } while (blocker);

  return current;
}

/**
 * The frames to move so that no two overlap: the ones in `anchored` (a pipeline that just grew) stay where they are, every
 * other frame is settled from the top down and pushed below whatever it overlaps. Only the moved frames are returned, with
 * their new corners. A frame the viewer dragged onto another is not resolved until the next load or growth. On load, pass
 * LOAD_OVERLAP_TOLERANCE as `tolerance`: a slight overlap is left as saved.
 */
export function resolveOverlaps(frames: readonly FrameRect[], anchored: readonly string[] = [], tolerance = 0): Map<string, Point> {
  const settled = frames.filter((frame) => anchored.includes(frame.id));
  const rest = frames.filter((frame) => !anchored.includes(frame.id)).sort((a, b) => a.y - b.y || a.id.localeCompare(b.id));
  const moves = new Map<string, Point>();

  for (const frame of rest) {
    const placed = settle(frame, settled, tolerance);

    if (placed.y !== frame.y) {
      moves.set(frame.id, { x: placed.x, y: placed.y });
    }
    settled.push(placed);
  }

  return moves;
}

/** Where a new frame can go: its own corner when that is clear, else straight below whatever it would cover. */
export function clearSpot(frame: FrameRect, others: readonly FrameRect[]): Point {
  const placed = settle(frame, others);

  return { x: placed.x, y: placed.y };
}

/** The frames that are new or larger than they were: the ones whose growth may have run into another. */
export function grownFrames(before: ReadonlyMap<string, Size>, frames: readonly FrameRect[]): string[] {
  return frames.filter((frame) => {
    const earlier = before.get(frame.id);

    return earlier === undefined || frame.width > earlier.width || frame.height > earlier.height;
  }).map((frame) => frame.id);
}
