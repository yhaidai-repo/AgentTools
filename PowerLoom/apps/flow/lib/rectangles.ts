import type { Area } from "@/models/Area";

/** Whether two rectangles share any area; rectangles that only touch do not overlap. */
export function rectanglesOverlap(a: Area, b: Area): boolean {
  return a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
}

/** How far two rectangles reach into each other: the smaller of the overlap's width and height; 0 or less when they don't overlap. */
export function overlapDepth(a: Area, b: Area): number {
  const width = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x);
  const height = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y);

  return Math.min(width, height);
}

/** The rectangle grown by `by` on every side. */
export function grown(area: Area, by: number): Area {
  return { x: area.x - by, y: area.y - by, width: area.width + 2 * by, height: area.height + 2 * by };
}

/** The area two rectangles share; 0 when they don't overlap. */
export function overlapArea(a: Area, b: Area): number {
  const width = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x);
  const height = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y);

  return width > 0 && height > 0 ? width * height : 0;
}
