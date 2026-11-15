import type { ArcSide } from "./ArcSide";
import type { Size } from "./Size";

/** What an arc is fitted to: the size of the cards it passes (the canvas's or an execution diagram's), and the side it takes when the caller chose one. */
export interface ArcShape {
  card: Size;
  side?: ArcSide;
}
