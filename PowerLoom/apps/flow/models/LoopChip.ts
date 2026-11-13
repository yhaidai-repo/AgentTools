/** The chip in a loop on the canvas: where it sits (flow coordinates, on the call that closes the loop) and the call whose `loopMax` it edits. */
export interface LoopChip {
  /** The canvas id of the call that closes the loop. */
  edgeId: string;
  pipelineId: string;
  max: number;
  x: number;
  y: number;
  /** The loop's cards in order, as the cards say themselves ("Developer (develop)"), for the chip's label. */
  cards: string[];
  /** The search dimmed this chip's pipeline. */
  dimmed: boolean;
}
