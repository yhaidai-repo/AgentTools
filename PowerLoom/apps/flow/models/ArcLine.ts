import type { ArcSide } from "./ArcSide";

/** Where a backwards connection's arc runs: its two legs and the line past the cards, and the side it takes. */
export interface ArcLine {
  side: ArcSide;
  leftX: number;
  rightX: number;
  farY: number;
}
