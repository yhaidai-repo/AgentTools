import type { Point } from "./Point";

// One GIF frame drawn on a screenshot: where the cursor is (viewport pixels), the click pulse's progress (0–1) and how
// long the frame shows.
export interface PlannedFrame {
  cursor: Point | null;
  pulse: number | null;
  delayMs: number;
}
