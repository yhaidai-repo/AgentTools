import type { LoopChipNote } from "./LoopChipNote";

/** The chip in a loop on the canvas: where it sits (flow coordinates, on the call that closes the loop) and the call whose `loopMax` it edits, unless it is read-only (`note`). */
export interface LoopChip {
  /** The canvas id of the call that closes the loop. */
  edgeId: string;
  pipelineId: string;
  max: number;
  x: number;
  y: number;
  /** The loop's cards in order, as the cards say themselves ("Developer (develop)"), for the chip's label. */
  cards: string[];
  /** Set for a read-only chip (a Coordinator flow's loop, a loop that breaks a rule): it says this instead of holding the maximum. */
  note: LoopChipNote | null;
  /** The search dimmed this chip's pipeline. */
  dimmed: boolean;
}
