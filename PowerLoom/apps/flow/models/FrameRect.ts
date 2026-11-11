import type { Area } from "./Area";

/** A pipeline's frame as drawn: its top-left corner on the canvas and its size. */
export interface FrameRect extends Area {
  id: string;
}
