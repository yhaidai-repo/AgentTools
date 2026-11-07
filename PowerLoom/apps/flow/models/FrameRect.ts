import type { Size } from "./Size";

/** A pipeline's frame as drawn: its top-left corner on the canvas and its size. */
export interface FrameRect extends Size {
  id: string;
  x: number;
  y: number;
}
