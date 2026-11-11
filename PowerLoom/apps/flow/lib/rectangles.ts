import type { Area } from "@/models/Area";

/** Whether two rectangles share any area; rectangles that only touch do not overlap. */
export function rectanglesOverlap(a: Area, b: Area): boolean {
  return a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
}
